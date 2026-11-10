package com.trackit.api.identity

import com.fasterxml.jackson.annotation.JsonIgnore
import com.trackit.api.locations.Location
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

enum class UserStatus { ACTIVE, INACTIVE }

@Entity
@Table(name = "users")
class User(
    @Id val id: UUID = UUID.randomUUID(),
    @Column(name = "first_name", nullable = false, length = 100) var firstName: String,
    @Column(name = "last_name", nullable = false, length = 100) var lastName: String,
    @Column(nullable = false, unique = true, length = 160) var email: String,
    @get:JsonIgnore
    @Column(name = "password_hash", nullable = false, length = 255) val passwordHash: String,
    @Column(length = 40) var phone: String? = null,
    @Column(name = "employee_id", length = 80) var employeeId: String? = null,
    @Column(length = 80) var department: String? = null,
    @Column(length = 100) var position: String? = null,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) var status: UserStatus = UserStatus.ACTIVE,
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "manager_id") var manager: User? = null,
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "location_id") var location: Location? = null,
    @Column(name = "created_at", nullable = false) val createdAt: Instant = Instant.now(),
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = createdAt
)
