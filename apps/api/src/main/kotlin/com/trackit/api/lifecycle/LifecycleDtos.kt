package com.trackit.api.lifecycle

import com.trackit.api.assignments.AssetAssignment
import com.trackit.api.assignments.AssignmentStatus
import com.trackit.api.inventory.AssetCondition
import com.trackit.api.inventory.AssetStatus
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class LifecycleRequirementInput(val categoryId: UUID, @field:Min(1) @field:Max(100) val quantity: Int,
    @field:Size(max = 1000) val description: String? = null)

class CreateLifecycleInput(val userId: UUID, val type: LifecycleType, val startDate: LocalDate, val targetDate: LocalDate,
    @field:Size(max = 1000) val notes: String? = null,
    @field:Valid @field:Size(max = 50) val requirements: List<LifecycleRequirementInput?> = emptyList())

class UpdateLifecycleInput(val startDate: LocalDate, val targetDate: LocalDate, @field:Size(max = 1000) val notes: String? = null)
class LifecycleRequirementsInput(@field:Valid @field:Size(max = 50) val items: List<LifecycleRequirementInput?>)
class LifecycleResolutionInput(val outcome: RecoveryOutcome, @field:jakarta.validation.constraints.NotBlank @field:Size(max = 1000) val reason: String,
    @field:NotNull val confirmed: Boolean?, val receivedCondition: AssetCondition? = null, val locationId: UUID? = null)

class LifecycleTaskInput(@field:NotNull val completed: Boolean?)

class LifecycleTaskResponse(task: LifecycleTask) {
    val id: UUID = task.id
    val code: String = task.code
    val title: String = task.title
    val description: String? = task.description
    val required: Boolean = task.required
    val completed: Boolean = task.completed
    val completedAt: Instant? = task.completedAt
    val completedByUserId: UUID? = task.completedBy?.id
    val position: Int = task.position
}

open class LifecycleSummaryResponse(lifecycle: EmployeeLifecycle, tasks: List<LifecycleTask>) {
    val id: UUID = lifecycle.id
    val userId: UUID = lifecycle.user.id
    val userFullName: String = "${lifecycle.user.firstName} ${lifecycle.user.lastName}"
    val type: LifecycleType = lifecycle.type
    val status: LifecycleStatus = lifecycle.status
    val startDate: LocalDate = lifecycle.startDate
    val targetDate: LocalDate = lifecycle.targetDate
    val notes: String? = lifecycle.notes
    val createdByUserId: UUID = lifecycle.createdBy.id
    val createdAt: Instant = lifecycle.createdAt
    val updatedAt: Instant = lifecycle.updatedAt
    val completedAt: Instant? = lifecycle.completedAt
    val tasks: List<LifecycleTaskResponse> = tasks.sortedWith(compareBy({ it.position }, { it.id })).map(::LifecycleTaskResponse)
}

class LifecycleRequirementResponse(requirement: LifecycleAssetRequirement, fulfilled: Long) {
    val id: UUID = requirement.id
    val categoryId: UUID = requirement.category.id
    val category: String = requirement.category.name
    val quantity: Int = requirement.quantity
    val description: String? = requirement.description
    val fulfilledQuantity: Long = fulfilled
    val remainingQuantity: Long = maxOf(0, quantity - fulfilled)
}

class LifecycleDetailResponse(lifecycle: EmployeeLifecycle, tasks: List<LifecycleTask>, requirements: List<LifecycleAssetRequirement>,
    fulfilled: Map<UUID, Long>, val pendingAssignmentCount: Long, val linkedAssignmentCount: Long, val documentedLossCount: Long = 0) : LifecycleSummaryResponse(lifecycle, tasks) {
    val requirements: List<LifecycleRequirementResponse> = requirements.sortedBy { it.category.id }.map { LifecycleRequirementResponse(it, fulfilled[it.category.id] ?: 0) }
}

class LifecycleAssignmentResponse(assignment: AssetAssignment, val linkId: UUID? = null, link: LifecycleAssignment? = null) {
    val recoveryOutcome = link?.recoveryOutcome
    val recoveryReason = link?.recoveryReason
    val resolvedAt = link?.resolvedAt
    val resolvedByUserId = link?.resolvedBy?.id
    val resolvedByName = link?.resolvedBy?.let { "${it.firstName} ${it.lastName}" }
    val receivedCondition = link?.receivedCondition
    val receivedLocationName = link?.receivedLocation?.name
    val assignmentId: UUID = assignment.id
    val assetId: UUID = assignment.asset.id
    val code: String = assignment.asset.assetTag
    val name: String = assignment.asset.name
    val model: String = assignment.asset.model
    val status: AssignmentStatus = assignment.status
    val assetStatus: AssetStatus = assignment.asset.status
    val condition: AssetCondition = assignment.asset.condition
    val assignedAt: Instant = assignment.assignedAt
    val returnedAt: Instant? = assignment.returnedAt
}
