package com.trackit.api.requests

import com.trackit.api.identity.User
import jakarta.persistence.*
import java.time.Instant
import java.util.UUID

enum class RequestType { SUPPORT, ASSET_CHANGE, NEW_ASSET, ACCESS_REQUEST }
enum class RequestStatus { SUBMITTED, PENDING_APPROVAL, APPROVED, REJECTED, IN_PROGRESS, WAITING_USER, RESOLVED, CLOSED, CANCELLED }

@Entity
@Table(name = "requests")
class ItRequest(
    @Id val id: UUID = UUID.randomUUID(),
    @Column(nullable = false, length = 160) val title: String,
    @Column(nullable = false, columnDefinition = "text") val description: String,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) val type: RequestType,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) var status: RequestStatus,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "requested_by_user_id", nullable = false) val requestedBy: User,
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "approved_by_user_id") var approvedBy: User? = null,
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "assigned_to_user_id") var assignedTo: User? = null,
    @Column(name = "approval_date") var approvalDate: Instant? = null,
    @Column(name = "resolved_at") var resolvedAt: Instant? = null,
    @Column(name = "created_at", nullable = false) val createdAt: Instant,
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = createdAt
)
