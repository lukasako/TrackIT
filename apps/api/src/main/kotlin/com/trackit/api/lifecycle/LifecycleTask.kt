package com.trackit.api.lifecycle

import com.trackit.api.identity.User
import jakarta.persistence.*
import java.time.Instant
import java.util.UUID

@Entity
@Table(name = "lifecycle_tasks")
class LifecycleTask(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "lifecycle_id", nullable = false) val lifecycle: EmployeeLifecycle,
    @Column(nullable = false, length = 40) val code: String,
    @Column(nullable = false, length = 160) val title: String,
    @Column(columnDefinition = "text") val description: String? = null,
    @Column(nullable = false) val required: Boolean,
    @Column(nullable = false) var completed: Boolean = false,
    @Column(nullable = false) val position: Int,
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "completed_by_user_id") var completedBy: User? = null,
    @Column(name = "completed_at") var completedAt: Instant? = null
)
