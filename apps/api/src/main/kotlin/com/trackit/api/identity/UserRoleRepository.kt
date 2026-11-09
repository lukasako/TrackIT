package com.trackit.api.identity

import java.util.UUID
import org.springframework.data.jpa.repository.JpaRepository

interface UserRoleRepository : JpaRepository<UserRole, UUID> {
    fun findByUser_Id(userId: UUID): UserRole?
}
