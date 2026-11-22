package com.trackit.api.assignments

import com.trackit.api.notifications.NotificationEvents
import com.trackit.api.shipments.ShipmentReservationGuard
import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.IdentityWriteLock
import com.trackit.api.identity.PageResponse
import com.trackit.api.identity.User
import com.trackit.api.identity.UserRepository
import com.trackit.api.identity.UserStatus
import com.trackit.api.inventory.Asset
import com.trackit.api.inventory.AssetRepository
import com.trackit.api.inventory.AssetStatus
import com.trackit.api.inventory.InventoryAccess
import com.trackit.api.inventory.InventoryTrace
import com.trackit.api.inventory.inventoryPage
import com.trackit.api.inventory.inventorySearch
import com.trackit.api.inventory.inventoryText
import com.trackit.api.locations.LocationRepository
import com.trackit.api.traceability.AuditEntityType
import jakarta.persistence.criteria.JoinType
import jakarta.persistence.criteria.Predicate
import org.springframework.data.jpa.domain.Specification
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

@Service
@Transactional(readOnly = true)
class AssignmentService(private val assignments: AssetAssignmentRepository, private val assets: AssetRepository,
    private val users: UserRepository, private val locations: LocationRepository, private val access: InventoryAccess,
    private val identityLock: IdentityWriteLock, private val reservations: ShipmentReservationGuard, private val notifications: NotificationEvents, private val trace: InventoryTrace, private val clock: Clock) {
    fun list(actorId: UUID, q: String?, status: AssignmentStatus?, assetId: UUID?, userId: UUID?,
        page: Int, size: Int, sort: String, direction: String): PageResponse<AssignmentResponse> {
        access.manager(actorId)
        val result = assignments.findAll(spec(q, status, assetId, userId), inventoryPage(page, size, sort, direction,
            mapOf("assignedAt" to "assignedAt", "returnedAt" to "returnedAt", "createdAt" to "createdAt")))
        return PageResponse(result.content.map(::AssignmentResponse), result.number, result.size, result.totalElements, result.totalPages)
    }

    fun detail(actorId: UUID, id: UUID): AssignmentResponse {
        access.manager(actorId)
        return AssignmentResponse(assignments.findById(id).orElseThrow { notFound() })
    }

    fun history(actorId: UUID, assetId: UUID, page: Int, size: Int): PageResponse<AssignmentResponse> {
        access.manager(actorId)
        if (!assets.existsById(assetId)) throw ApiFailure(404, "NOT_FOUND", "Activo no encontrado.")
        return list(actorId, null, null, assetId, null, page, size, "assignedAt", "asc")
    }

    @Transactional
    fun create(actorId: UUID, input: CreateAssignmentInput): AssignmentResponse {
        val actor = operator(actorId)
        val recipient = recipient(input.userId)
        val asset = asset(input.assetId)
        return AssignmentResponse(open(actor, asset, recipient, inventoryText(input.notes, true), now()))
    }

    @Transactional
    fun batch(actorId: UUID, input: BatchAssignmentInput): CreatedAssignmentsResponse {
        val actor = operator(actorId)
        if (input.assetIds.isEmpty() || input.assetIds.size > 50 || input.assetIds.distinct().size != input.assetIds.size) {
            throw ApiFailure(400, "INVALID_BATCH", "Indicá entre 1 y 50 activos diferentes.")
        }
        val ids = input.assetIds.map { it ?: throw ApiFailure(400, "INVALID_BATCH", "Todos los activos deben tener un identificador válido.") }
        val recipient = recipient(input.userId)
        val locked = ids.sorted().associateWith(::asset)
        val notes = inventoryText(input.notes, true)
        val now = now()
        val result = ids.map { AssignmentResponse(open(actor, requireNotNull(locked[it]), recipient, notes, now)) }
        return CreatedAssignmentsResponse(result)
    }

    @Transactional
    fun returnAsset(actorId: UUID, id: UUID, input: ReturnAssignmentInput): AssignmentResponse {
        val actor = operator(actorId)
        val (asset, assignment) = current(id)
        close(actor, asset, assignment, input, now())
        return AssignmentResponse(assignment)
    }

    @Transactional
    fun reassign(actorId: UUID, id: UUID, input: ReassignAssetInput): ReassignmentResponse {
        val actor = operator(actorId)
        val recipient = recipient(input.userId)
        val (asset, previous) = current(id)
        if (previous.user.id == recipient.id) throw ApiFailure(409, "SAME_RECIPIENT", "El activo ya está asignado a esa persona.")
        ensureAvailableState(asset)
        val now = now()
        val notes = inventoryText(input.notes, true)
        close(actor, asset, previous, ReturnAssignmentInput(input.returnedCondition, input.returnNotes, input.locationId), now)
        val next = open(actor, asset, recipient, notes, now)
        return ReassignmentResponse(AssignmentResponse(previous), AssignmentResponse(next))
    }

    private fun operator(id: UUID): InventoryAccess.Actor {
        identityLock.acquire()
        return access.manager(id, true)
    }

    private fun recipient(id: UUID): User {
        val user = users.findLockedById(id) ?: throw ApiFailure(400, "INVALID_RECIPIENT", "La persona destinataria no existe.")
        if (user.status != UserStatus.ACTIVE) throw ApiFailure(409, "INACTIVE_RECIPIENT", "Seleccioná una persona activa para recibir el activo.")
        return user
    }

    private fun asset(id: UUID): Asset = assets.findLockedById(id)
        ?: throw ApiFailure(404, "NOT_FOUND", "Activo no encontrado.")

    private fun current(id: UUID): Pair<Asset, AssetAssignment> {
        val assetId = assignments.findAssetId(id) ?: throw notFound()
        val asset = asset(assetId)
        reservations.requireFree(asset.id)
        val assignment = assignments.findLockedById(id) ?: throw notFound()
        if (assignment.returnedAt != null) throw ApiFailure(409, "ASSIGNMENT_CLOSED", "La asignación ya finalizó; consultá el registro actualizado.")
        return asset to assignment
    }

    private fun ensureAvailableState(asset: Asset) {
        if (asset.status != AssetStatus.ACTIVE) throw ApiFailure(409, "ASSET_UNAVAILABLE", "El estado operativo del activo no permite una nueva asignación.")
    }

    private fun open(actor: InventoryAccess.Actor, asset: Asset, recipient: User, notes: String?, now: Instant): AssetAssignment {
        ensureAvailableState(asset)
        reservations.requireFree(asset.id)
        if (assignments.findByAsset_IdAndReturnedAtIsNull(asset.id) != null) {
            throw ApiFailure(409, "ACTIVE_ASSIGNMENT_EXISTS", "El activo ya tiene una asignación activa. Registrá primero su devolución.")
        }
        if (now < asset.createdAt || assignments.latestReturn(asset.id)?.let { now < it } == true) {
            throw ApiFailure(409, "ASSIGNMENT_TIMELINE_CONFLICT", "La fecha del servidor es anterior al último movimiento del activo.")
        }
        val assignment = assignments.saveAndFlush(AssetAssignment(asset = asset, user = recipient, assignedBy = actor.user,
            assignedAt = now, assignedCondition = asset.condition, comments = notes, createdAt = now))
        asset.updatedAt = maxOf(now, asset.updatedAt)
        trace.record(actor, AuditEntityType.ASSET, asset.id, "ASSET_ASSIGNED", null,
            mapOf("assignmentId" to assignment.id, "userId" to recipient.id, "condition" to assignment.assignedCondition))
        notifications.asset(actor.user.id,recipient.id,asset.id,asset.assetTag,false)
        return assignment
    }

    private fun close(actor: InventoryAccess.Actor, asset: Asset, assignment: AssetAssignment, input: ReturnAssignmentInput, now: Instant) {
        if (now < assignment.assignedAt) throw ApiFailure(409, "ASSIGNMENT_TIMELINE_CONFLICT", "La fecha del servidor es anterior a la asignación.")
        val destination = if (input.locationId == null) asset.location else locations.findById(input.locationId)
            .orElseThrow { ApiFailure(400, "INVALID_LOCATION", "La ubicación de recepción no existe.") }
        if (input.locationId != null && destination.status != "ACTIVE") throw ApiFailure(400, "INVALID_LOCATION", "La ubicación de recepción no está activa.")
        val previousLocation = asset.location.id
        val previousCondition = asset.condition
        assignment.returnedAt = now
        assignment.returnedCondition = input.returnedCondition
        assignment.returnedBy = actor.user
        assignment.returnComments = inventoryText(input.returnNotes, true)
        asset.condition = input.returnedCondition
        asset.location = destination
        asset.updatedAt = maxOf(now, asset.updatedAt)
        assignments.saveAndFlush(assignment)
        trace.record(actor, AuditEntityType.ASSET, asset.id, "ASSET_RETURNED",
            mapOf("assignmentId" to assignment.id, "userId" to assignment.user.id, "condition" to previousCondition, "locationId" to previousLocation),
            mapOf("assignmentId" to assignment.id, "condition" to input.returnedCondition, "locationId" to destination.id))
        notifications.asset(actor.user.id,assignment.user.id,asset.id,asset.assetTag,true)
    }

    private fun spec(q: String?, status: AssignmentStatus?, assetId: UUID?, userId: UUID?): Specification<AssetAssignment> {
        val term = inventorySearch(q)
        return Specification { root, _, cb ->
            val predicates = mutableListOf<Predicate>()
            if (status == AssignmentStatus.ACTIVE) predicates.add(cb.isNull(root.get<Instant>("returnedAt")))
            if (status == AssignmentStatus.RETURNED) {
                predicates.add(cb.isNotNull(root.get<Instant>("returnedAt")))
                predicates.add(cb.isNull(root.get<AssignmentClosureReason>("closureReason")))
            }
            if (status == AssignmentStatus.CLOSED) predicates.add(cb.isNotNull(root.get<AssignmentClosureReason>("closureReason")))
            if (assetId != null) predicates.add(cb.equal(root.get<Asset>("asset").get<UUID>("id"), assetId))
            if (userId != null) predicates.add(cb.equal(root.get<User>("user").get<UUID>("id"), userId))
            if (term != null) {
                val asset = root.join<AssetAssignment, Asset>("asset", JoinType.INNER)
                val user = root.join<AssetAssignment, User>("user", JoinType.INNER)
                val actor = root.join<AssetAssignment, User>("assignedBy", JoinType.INNER)
                val fullName = cb.concat(cb.concat(user.get<String>("firstName"), " "), user.get<String>("lastName"))
                val actorName = cb.concat(cb.concat(actor.get<String>("firstName"), " "), actor.get<String>("lastName"))
                val expressions = listOf("assetTag", "name", "model").map { asset.get<String>(it) } +
                    listOf(user.get<String>("email"), fullName, actorName, root.get<String>("comments"), root.get<String>("returnComments"))
                predicates.add(cb.or(*expressions.map { cb.like(cb.lower(it), term, '\\') }.toTypedArray()))
            }
            cb.and(*predicates.toTypedArray())
        }
    }

    private fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)
    private fun notFound() = ApiFailure(404, "NOT_FOUND", "Asignación no encontrada.")
}
