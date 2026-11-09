package com.trackit.api.identity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.util.UUID

enum class RoleName {
    ADMIN,
    IT_SUPPORT,
    HR,
    MANAGER,
    EMPLOYEE
}

@Entity
@Table(name = "roles")
class Role(
    @Id
    val id: UUID,
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, unique = true, length = 32)
    val name: RoleName,
    @Column(length = 255)
    val description: String?
)
