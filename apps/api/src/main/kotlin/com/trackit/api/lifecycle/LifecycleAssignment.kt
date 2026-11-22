package com.trackit.api.lifecycle

import com.trackit.api.assignments.AssetAssignment
import jakarta.persistence.*
import java.util.UUID
import java.time.Instant
import com.trackit.api.identity.User
import com.trackit.api.inventory.AssetCondition
import com.trackit.api.locations.Location

enum class RecoveryOutcome { RECEIVED, LOSS_ACCEPTED }

@Entity
@Table(name = "lifecycle_assignments")
class LifecycleAssignment(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "lifecycle_id", nullable = false) val lifecycle: EmployeeLifecycle,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "assignment_id", nullable = false) val assignment: AssetAssignment,
    @Enumerated(EnumType.STRING) @Column(name = "recovery_outcome", length = 32) var recoveryOutcome: RecoveryOutcome? = null,
    @Column(name = "recovery_reason", length = 1000) var recoveryReason: String? = null,
    @Column(name = "resolved_at") var resolvedAt: Instant? = null,
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "resolved_by_user_id") var resolvedBy: User? = null,
    @Enumerated(EnumType.STRING) @Column(name = "received_condition", length = 32) var receivedCondition: AssetCondition? = null,
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "received_location_id") var receivedLocation: Location? = null
)
