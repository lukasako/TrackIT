package com.trackit.api.lifecycle

import com.trackit.api.identity.User
import jakarta.persistence.*
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

enum class LifecycleType { ONBOARDING, OFFBOARDING }
enum class LifecycleStatus { IN_PROGRESS, COMPLETED, CANCELLED }

@Entity
@Table(name = "employee_lifecycles")
class EmployeeLifecycle(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "user_id", nullable = false) val user: User,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) val type: LifecycleType,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) var status: LifecycleStatus = LifecycleStatus.IN_PROGRESS,
    @Column(name = "start_date", nullable = false) var startDate: LocalDate,
    @Column(name = "target_date", nullable = false) var targetDate: LocalDate,
    @Column(columnDefinition = "text") var notes: String? = null,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "created_by_user_id", nullable = false) val createdBy: User,
    @Column(name = "created_at", nullable = false) val createdAt: Instant,
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = createdAt,
    @Column(name = "completed_at") var completedAt: Instant? = null
)
