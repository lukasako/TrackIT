package com.trackit.api.lifecycle

import com.trackit.api.assignments.AssetAssignment
import jakarta.persistence.*
import java.util.UUID

@Entity
@Table(name = "lifecycle_assignments")
class LifecycleAssignment(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "lifecycle_id", nullable = false) val lifecycle: EmployeeLifecycle,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "assignment_id", nullable = false) val assignment: AssetAssignment
)
