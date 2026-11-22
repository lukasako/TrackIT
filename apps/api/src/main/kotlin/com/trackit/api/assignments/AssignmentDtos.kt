package com.trackit.api.assignments

import com.trackit.api.identity.User
import com.trackit.api.inventory.Asset
import com.trackit.api.inventory.AssetCondition
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

enum class AssignmentStatus { ACTIVE, RETURNED, CLOSED }

class CreateAssignmentInput(val assetId: UUID, val userId: UUID, @field:Size(max = 1000) val notes: String? = null)

class BatchAssignmentInput(
    @field:NotEmpty @field:Size(max = 50) val assetIds: List<UUID?>,
    val userId: UUID,
    @field:Size(max = 1000) val notes: String? = null
)

class ReturnAssignmentInput(
    val returnedCondition: AssetCondition,
    @field:Size(max = 1000) val returnNotes: String? = null,
    val locationId: UUID? = null
)

class ReassignAssetInput(
    val userId: UUID,
    val returnedCondition: AssetCondition,
    @field:Size(max = 1000) val returnNotes: String? = null,
    @field:Size(max = 1000) val notes: String? = null,
    val locationId: UUID? = null
)

class AssignmentAssetResponse(asset: Asset) {
    val id: UUID = asset.id
    val code: String = asset.assetTag
    val name: String = asset.name
    val model: String = asset.model
}

class AssignmentRecipientResponse(user: User) {
    val id: UUID = user.id
    val fullName: String = "${user.firstName} ${user.lastName}"
    val email: String = user.email
    val department: String? = user.department
}

class AssignmentResponse(assignment: AssetAssignment) {
    val id: UUID = assignment.id
    val assetId: UUID = assignment.asset.id
    val userId: UUID = assignment.user.id
    val asset: AssignmentAssetResponse = AssignmentAssetResponse(assignment.asset)
    val recipient: AssignmentRecipientResponse = AssignmentRecipientResponse(assignment.user)
    val assignedByUserId: UUID = assignment.assignedBy.id
    val assignedByName: String = "${assignment.assignedBy.firstName} ${assignment.assignedBy.lastName}"
    val assignedAt: Instant = assignment.assignedAt
    val assignedCondition: AssetCondition = assignment.assignedCondition
    val closureReason: AssignmentClosureReason? = assignment.closureReason
    val returnedAt: Instant? = assignment.returnedAt
    val returnedCondition: AssetCondition? = assignment.returnedCondition
    val returnedByUserId: UUID? = assignment.returnedBy?.id
    val returnedByName: String? = assignment.returnedBy?.let { "${it.firstName} ${it.lastName}" }
    val notes: String? = assignment.comments
    val returnNotes: String? = assignment.returnComments
    val status: AssignmentStatus = assignment.status
    val createdAt: Instant = assignment.createdAt
}

class CreatedAssignmentsResponse(val items: List<AssignmentResponse>)
class ReassignmentResponse(val returned: AssignmentResponse, val assigned: AssignmentResponse)
