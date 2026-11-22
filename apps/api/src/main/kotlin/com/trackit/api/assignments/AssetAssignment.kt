package com.trackit.api.assignments

import com.trackit.api.identity.User
import com.trackit.api.inventory.Asset
import com.trackit.api.inventory.AssetCondition
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.FetchType
import jakarta.persistence.Id
import jakarta.persistence.JoinColumn
import jakarta.persistence.ManyToOne
import jakarta.persistence.Table
import java.time.Instant
import java.util.UUID

enum class AssignmentClosureReason { ASSET_INACTIVE, ASSET_LOST }

@Entity
@Table(name = "asset_assignments")
class AssetAssignment(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "asset_id", nullable = false) val asset: Asset,
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false) val user: User,
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "assigned_by_user_id", nullable = false) val assignedBy: User,
    @Column(name = "assigned_at", nullable = false) val assignedAt: Instant = Instant.now(),
    @Enumerated(EnumType.STRING)
    @Column(name = "assigned_condition", nullable = false, length = 32) val assignedCondition: AssetCondition,
    @Column(name = "returned_at") var returnedAt: Instant? = null,
    @Enumerated(EnumType.STRING)
    @Column(name = "returned_condition", length = 32) var returnedCondition: AssetCondition? = null,
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "returned_by_user_id") var returnedBy: User? = null,
    @Enumerated(EnumType.STRING)
    @Column(name = "closure_reason", length = 32) var closureReason: AssignmentClosureReason? = null,
    @Column(name = "return_comments", columnDefinition = "text") var returnComments: String? = null,
    @Column(columnDefinition = "text") val comments: String? = null,
    @Column(name = "created_at", nullable = false) val createdAt: Instant = assignedAt
) {
    val status: AssignmentStatus get() = if (returnedAt == null) AssignmentStatus.ACTIVE else if (closureReason == null) AssignmentStatus.RETURNED else AssignmentStatus.CLOSED
}
