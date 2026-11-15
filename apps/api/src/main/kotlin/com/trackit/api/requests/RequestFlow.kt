package com.trackit.api.requests

internal object RequestFlow {
    val assetTypes = setOf(RequestType.ASSET_CHANGE, RequestType.NEW_ASSET)
    val optionalApprovalTypes = setOf(RequestType.SUPPORT, RequestType.ACCESS_REQUEST)
    val approvalRequestStatuses = setOf(RequestStatus.SUBMITTED, RequestStatus.IN_PROGRESS, RequestStatus.WAITING_USER)
    val terminal = setOf(RequestStatus.REJECTED, RequestStatus.CANCELLED, RequestStatus.CLOSED)
    val cancellable = setOf(RequestStatus.SUBMITTED, RequestStatus.PENDING_APPROVAL, RequestStatus.APPROVED)
    val assignable = setOf(RequestStatus.SUBMITTED, RequestStatus.APPROVED, RequestStatus.IN_PROGRESS, RequestStatus.WAITING_USER)
    val workTransitions = mapOf(
        RequestStatus.SUBMITTED to setOf(RequestStatus.IN_PROGRESS),
        RequestStatus.APPROVED to setOf(RequestStatus.IN_PROGRESS),
        RequestStatus.IN_PROGRESS to setOf(RequestStatus.WAITING_USER, RequestStatus.RESOLVED),
        RequestStatus.WAITING_USER to setOf(RequestStatus.IN_PROGRESS, RequestStatus.RESOLVED),
        RequestStatus.RESOLVED to setOf(RequestStatus.IN_PROGRESS, RequestStatus.CLOSED)
    )
}
