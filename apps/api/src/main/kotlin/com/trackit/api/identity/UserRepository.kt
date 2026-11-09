package com.trackit.api.identity

import jakarta.persistence.LockModeType
import java.util.UUID
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param

interface UserRepository : JpaRepository<User, UUID> {
    fun findByEmail(email: String): User?

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.email = :email")
    fun findLockedByEmail(@Param("email") email: String): User?

    @org.springframework.data.jpa.repository.Modifying
    @Query("update User u set u.passwordHash = :hash, u.updatedAt = :now where u.id = :id")
    fun updatePasswordHash(@Param("id") id: UUID, @Param("hash") hash: String, @Param("now") now: java.time.Instant): Int

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    fun findLockedById(@Param("id") id: UUID): User?
}
