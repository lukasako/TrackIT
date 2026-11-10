package com.trackit.api.identity

import java.util.UUID
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.EntityGraph
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param

interface UserRoleRepository : JpaRepository<UserRole, UUID> {
    fun findByUser_Id(userId: UUID): UserRole?

    @EntityGraph(attributePaths = ["role"])
    fun findByUser_IdIn(userIds: Collection<UUID>): List<UserRole>

    @Query("select count(ur) from UserRole ur where ur.user.status = :status and ur.role.name = :role and ur.user.id <> :id")
    fun countOtherUsersWithRole(@Param("id") id: UUID, @Param("status") status: UserStatus, @Param("role") role: RoleName): Long
}
