package com.trackit.api.lifecycle

import com.trackit.api.assignments.AssetAssignment
import com.trackit.api.assignments.AssetAssignmentRepository
import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.RoleName
import com.trackit.api.identity.UserRoleRepository
import com.trackit.api.inventory.*
import com.trackit.api.locations.LocationRepository
import com.trackit.api.shipments.ShipmentReservationGuard
import com.trackit.api.traceability.AuditEntityType
import org.springframework.stereotype.Service
import java.time.Clock
import java.util.UUID

@Service
class OffboardingRecoveryService(private val links: LifecycleAssignmentRepository, private val assignments: AssetAssignmentRepository,
    private val assets: AssetRepository, private val locations: LocationRepository, private val roles: UserRoleRepository,
    private val reservations: ShipmentReservationGuard, private val trace: InventoryTrace, private val clock: Clock) {
    private fun candidates(lifecycle: EmployeeLifecycle): List<AssetAssignment> =
        (links.findByLifecycle_Id(lifecycle.id).map { it.assignment } + assignments.findByUser_IdAndReturnedAtIsNull(lifecycle.user.id) +
            assignments.findByUser_IdAndReturnedAtGreaterThanEqual(lifecycle.user.id, lifecycle.createdAt) +
            links.unsettledClosures(lifecycle.user.id, LifecycleStatus.COMPLETED)).distinctBy { it.id }

    fun pending(lifecycle: EmployeeLifecycle): List<AssetAssignment> {
        val recorded = links.findByLifecycle_Id(lifecycle.id).associateBy { it.assignment.id }
        return candidates(lifecycle).filter { assignment ->
            assignment.returnedAt == null || (assignment.closureReason != null && when (recorded[assignment.id]?.recoveryOutcome) {
                RecoveryOutcome.RECEIVED -> false
                RecoveryOutcome.LOSS_ACCEPTED -> assignment.asset.status != AssetStatus.LOST
                null -> true
            })
        }
    }

    fun sync(lifecycle: EmployeeLifecycle) {
        candidates(lifecycle).forEach {
            if (links.findByLifecycle_IdAndAssignment_Id(lifecycle.id, it.id) == null) links.saveAndFlush(LifecycleAssignment(lifecycle = lifecycle, assignment = it))
        }
    }

    fun resolve(actor: InventoryAccess.Actor, lifecycle: EmployeeLifecycle, assignmentId: UUID, input: LifecycleResolutionInput) {
        if (input.confirmed != true) throw ApiFailure(400, "CONFIRMATION_REQUIRED", "Confirmá expresamente la recepción o la pérdida documentada.")
        if (actor.user.id == lifecycle.user.id) throw ApiFailure(403, "FORBIDDEN", "Otra persona autorizada debe confirmar la recepción o pérdida de tus equipos.")
        val targetRole = roles.findByUser_Id(lifecycle.user.id)?.role?.name
        if (actor.role != RoleName.ADMIN && targetRole in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)) throw ApiFailure(403, "FORBIDDEN", "Un administrador debe confirmar los equipos de esta cuenta.")
        val assignment = candidates(lifecycle).firstOrNull { it.id == assignmentId }
            ?: throw ApiFailure(404, "NOT_FOUND", "Asignación no encontrada en el egreso.")
        val asset = assets.findLockedById(assignment.asset.id) ?: throw ApiFailure(404, "NOT_FOUND", "Activo no encontrado.")
        if (assignment.returnedAt == null || assignment.closureReason == null) throw ApiFailure(409, "INVALID_RECOVERY_ASSIGNMENT", "Las asignaciones vigentes se devuelven mediante Registrar devolución.")
        reservations.requireFree(asset.id)
        if (assignments.findByAsset_IdAndReturnedAtIsNull(asset.id) != null) throw ApiFailure(409, "ACTIVE_ASSIGNMENT_EXISTS", "El activo tiene una asignación vigente; actualizá su situación antes de confirmar.")
        val existing = links.findByLifecycle_IdAndAssignment_Id(lifecycle.id, assignmentId)
        if (existing?.recoveryOutcome == RecoveryOutcome.RECEIVED || existing?.recoveryOutcome == input.outcome) throw ApiFailure(409, "ASSET_ALREADY_RESOLVED", "La confirmación ya está registrada. Actualizá el proceso.")
        val reason = inventoryRequired(input.reason)
        val now = maxOf(clock.instant(), lifecycle.createdAt, requireNotNull(assignment.returnedAt))
        val previousCondition = asset.condition
        val previousLocation = asset.location.id
        val link = existing ?: links.saveAndFlush(LifecycleAssignment(lifecycle = lifecycle, assignment = assignment))
        val previous = link.recoveryOutcome
        if (input.outcome == RecoveryOutcome.LOSS_ACCEPTED) {
            if (asset.status != AssetStatus.LOST) throw ApiFailure(409, "ASSET_NOT_LOST", "Marcá el activo como perdido antes de documentar su pérdida.")
            if (input.receivedCondition != null || input.locationId != null) throw ApiFailure(400, "INVALID_LOSS_RECEIPT", "Una pérdida no registra condición ni ubicación de recepción.")
        } else {
            val condition = input.receivedCondition ?: throw ApiFailure(400, "RECEIVED_CONDITION_REQUIRED", "Indicá la condición física recibida.")
            val location = if (input.locationId == null) asset.location else locations.findById(input.locationId).orElseThrow { ApiFailure(400, "INVALID_LOCATION", "La ubicación de recepción no existe.") }
            if (location.status != "ACTIVE") throw ApiFailure(400, "INVALID_LOCATION", "Seleccioná una ubicación de recepción activa.")
            link.receivedCondition = condition
            link.receivedLocation = location
            asset.condition = condition
            asset.location = location
            asset.updatedAt = maxOf(now, asset.updatedAt)
        }
        link.recoveryOutcome = input.outcome
        link.recoveryReason = reason
        link.resolvedBy = actor.user
        link.resolvedAt = now
        links.saveAndFlush(link)
        val action = if (input.outcome == RecoveryOutcome.LOSS_ACCEPTED) "LIFECYCLE_ASSET_LOSS_ACCEPTED" else "LIFECYCLE_ASSET_RECEIVED"
        val details = mapOf("assignmentId" to assignment.id, "assetId" to asset.id, "assetCode" to asset.assetTag, "outcome" to input.outcome,
            "reason" to reason, "condition" to link.receivedCondition, "locationId" to link.receivedLocation?.id)
        trace.record(actor, AuditEntityType.EMPLOYEE_LIFECYCLE, lifecycle.id, action, mapOf("outcome" to previous), details)
        trace.record(actor, AuditEntityType.ASSET, asset.id, if (input.outcome == RecoveryOutcome.LOSS_ACCEPTED) "ASSET_LOSS_ACCEPTED_IN_OFFBOARDING" else "ASSET_RECEIVED_IN_OFFBOARDING",
            mapOf("condition" to previousCondition, "locationId" to previousLocation), details + mapOf("lifecycleId" to lifecycle.id))
    }
}
