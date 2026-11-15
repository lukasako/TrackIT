package com.trackit.api.requests

import com.trackit.api.identity.UserStatus
import com.trackit.api.inventory.Asset
import com.trackit.api.inventory.AssetCategory
import jakarta.validation.Valid
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Max
import com.trackit.api.inventory.InventoryAccess
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

class CreateRequestInput(
    val type: RequestType,
    @field:NotBlank @field:Size(max = 160) val title: String,
    @field:NotBlank @field:Size(max = 5000) val description: String,
    @field:Size(max = 50) val assetIds: List<UUID?> = emptyList(),
    val priority: RequestPriority = RequestPriority.MEDIUM,
    @field:Valid @field:Size(max = 50) val requestedItems: List<RequestItemInput?> = emptyList()
)
class RequestItemInput(val categoryId: UUID, @field:NotBlank @field:Size(max = 1000) val description: String,
    @field:Min(1) @field:Max(20) val quantity: Int)

class RequestCategoryResponse(category: AssetCategory) {
    val id: UUID = category.id
    val name: String = category.name
}

class RequestItemResponse(item: RequestItem) {
    val id: UUID = item.id
    val categoryId: UUID = item.category.id
    val category: String = item.category.name
    val description: String = item.description
    val quantity: Int = item.quantity
    val position: Int = item.position
}

class RequestApprovalInput(@field:NotBlank @field:Size(max = 1000) val reason: String)

class RequestDecisionInput(@field:NotNull val approved: Boolean?, @field:Size(max = 1000) val reason: String? = null)
class RequestStateInput(val status: RequestStatus)
class RequestAssigneeInput(val assignedToId: UUID)
class RequestCommentInput(@field:NotBlank @field:Size(max = 1000) val body: String)

open class RequestSummaryResponse(request: ItRequest, actor: InventoryAccess.Actor, access: RequestAccess) {
    val code: String = request.code
    val priority: RequestPriority = request.priority
    val approvalManagerId: UUID? = request.approvalManager?.id
    val rejectionReason: String? = request.rejectionReason
    val id: UUID = request.id
    val type: RequestType = request.type
    val title: String = request.title
    val description: String = request.description
    val status: RequestStatus = request.status
    val requesterId: UUID = request.requestedBy.id
    val requesterName: String = "${request.requestedBy.firstName} ${request.requestedBy.lastName}"
    val managerId: UUID? = request.requestedBy.manager?.id
    val approvedByUserId: UUID? = request.approvedBy?.id
    val assignedToId: UUID? = request.assignedTo?.id
    val approvalRequired: Boolean = request.requiresApproval()
    val approvalRequestedById: UUID? = request.approvalRequestedBy?.id
    val approvalDate: Instant? = request.approvalDate
    val createdAt: Instant = request.createdAt
    val updatedAt: Instant = request.updatedAt
    val resolvedAt: Instant? = request.resolvedAt
    val allowedActions: List<String> = buildList {
        if (access.canDecide(actor, request)) {
            if (request.requestedBy.status == UserStatus.ACTIVE) add("APPROVE")
            add("REJECT")
        }
        if (request.requestedBy.id == actor.user.id && request.status in RequestFlow.cancellable) add("CANCEL")
        if (request.status !in RequestFlow.terminal) add("COMMENT")
        if (access.canRequestApproval(actor, request)) add("REQUEST_APPROVAL")
        if (access.operator(actor)) {
            if (request.status in RequestFlow.assignable) add("ASSIGN")
            RequestFlow.workTransitions[request.status].orEmpty().forEach { target ->
                add(when (target) {
                    RequestStatus.IN_PROGRESS -> if (request.status == RequestStatus.RESOLVED) "REOPEN" else "START"
                    RequestStatus.WAITING_USER -> "WAIT_FOR_USER"
                    RequestStatus.RESOLVED -> "RESOLVE"
                    RequestStatus.CLOSED -> "CLOSE"
                    else -> target.name
                })
            }
        }
    }
}

class RequestAssetResponse(asset: Asset) {
    val id: UUID = asset.id
    val code: String = asset.assetTag
    val name: String = asset.name
    val model: String = asset.model
}

class RequestDetailResponse(request: ItRequest, actor: InventoryAccess.Actor, access: RequestAccess,
    assets: List<RequestAsset>, items: List<RequestItem>, val commentCount: Long) : RequestSummaryResponse(request, actor, access) {
    val requestedItems: List<RequestItemResponse> = items.map(::RequestItemResponse)
    val assets: List<RequestAssetResponse> = assets.map { RequestAssetResponse(it.asset) }
}

class RequestCommentResponse(comment: RequestComment) {
    val id: UUID = comment.id
    val authorId: UUID = comment.author.id
    val authorName: String = "${comment.author.firstName} ${comment.author.lastName}"
    val body: String = comment.message
    val createdAt: Instant = comment.createdAt
}
