package com.trackit.api.auth

import jakarta.persistence.LockModeType
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import java.time.Instant
import java.util.UUID

interface AuthSessionRepository : JpaRepository<AuthSession, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from AuthSession s where s.id = :id")
    fun findLockedById(@Param("id") id: UUID): AuthSession?

    fun findByUser_IdAndRevokedAtIsNullOrderByCreatedAtDesc(userId: UUID): List<AuthSession>

    @Modifying
    @Query("update AuthSession s set s.revokedAt = :now where s.user.id = :userId and s.revokedAt is null")
    fun revokeAll(@Param("userId") userId: UUID, @Param("now") now: Instant): Int
}

interface RefreshReference {
    val sessionId: UUID
    val userId: UUID
}

interface AuthRefreshTokenRepository : JpaRepository<AuthRefreshToken, UUID> {
    fun findByTokenHash(tokenHash: String): AuthRefreshToken?

    @Query("select t.session.id as sessionId, t.session.user.id as userId from AuthRefreshToken t where t.tokenHash = :hash")
    fun findReference(@Param("hash") hash: String): RefreshReference?
}
