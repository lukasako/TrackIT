package com.trackit.api.auth

import com.trackit.api.exception.ApiFailure
import com.trackit.api.exception.unauthorized
import com.trackit.api.identity.User
import com.trackit.api.identity.UserRepository
import com.trackit.api.identity.UserRoleRepository
import com.trackit.api.identity.UserStatus
import com.trackit.api.traceability.AuditEntityType
import com.trackit.api.traceability.AuditLog
import com.trackit.api.traceability.AuditLogRepository
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.security.oauth2.jose.jws.MacAlgorithm
import org.springframework.security.oauth2.jwt.JwsHeader
import org.springframework.security.oauth2.jwt.JwtClaimsSet
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.jwt.JwtEncoderParameters
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Clock
import java.time.Duration
import java.time.temporal.ChronoUnit
import java.util.Base64
import java.util.HexFormat
import java.util.Locale
import java.util.UUID

@Service
class AuthService(
    private val users: UserRepository,
    private val userRoles: UserRoleRepository,
    private val sessions: AuthSessionRepository,
    private val refreshTokens: AuthRefreshTokenRepository,
    private val events: AuditLogRepository,
    private val passwords: PasswordEncoder,
    private val encoder: JwtEncoder,
    private val properties: AuthProperties,
    private val clock: Clock, private val securityEvents: com.trackit.api.security.SecurityEvents
) {
    private val random = SecureRandom()
    private val dummyHash = requireNotNull(passwords.encode(UUID.randomUUID().toString()))

    @Transactional
    fun login(input: LoginInput): IssuedTokens {
        val user = users.findLockedByEmail(input.email.trim().lowercase(Locale.ROOT))
        val hash = user?.passwordHash ?: dummyHash
        val matches = input.password.toByteArray(StandardCharsets.UTF_8).size <= 72 && passwords.matches(input.password, hash)
        if (!matches || user == null || user.status != UserStatus.ACTIVE || userRoles.findByUser_Id(user.id) == null) {
            securityEvents.record("LOGIN_FAILED", subject = input.email.trim().lowercase(Locale.ROOT)); throw unauthorized()
        }
        if (sessions.findByUser_IdAndRevokedAtIsNullOrderByCreatedAtDesc(user.id).count { it.expiresAt.isAfter(clock.instant()) } >= 20) throw ApiFailure(429, "SESSION_LIMIT_REACHED", "Cerrá una sesión existente antes de volver a ingresar.")
        securityEvents.record("LOGIN_SUCCEEDED", user.id)
        val now = clock.instant()
        val session = sessions.save(AuthSession(user = user, clientType = input.clientType,
            createdAt = now, expiresAt = now.plus(properties.refreshTtl)))
        return issue(session)
    }

    @Transactional
    fun refresh(rawToken: String, clientType: ClientType): IssuedTokens? {
        val hash = tokenHash(rawToken) ?: return null
        val reference = refreshTokens.findReference(hash) ?: return null
        val user = users.findLockedById(reference.userId) ?: return null
        val session = sessions.findLockedById(reference.sessionId) ?: return null
        val token = refreshTokens.findByTokenHash(hash) ?: return null
        val now = clock.instant()
        if (session.clientType != clientType) return null
        if (session.revokedAt != null) return null
        if (token.usedAt != null) securityEvents.record("REFRESH_REUSE_DETECTED", user.id)
        if (token.usedAt != null || !session.expiresAt.isAfter(now) || !token.expiresAt.isAfter(now) ||
            user.status != UserStatus.ACTIVE || userRoles.findByUser_Id(user.id) == null) {
            session.revokedAt = now
            return null
        }
        token.usedAt = now
        return issue(session)
    }

    @Transactional
    fun logout(rawToken: String, clientType: ClientType) {
        val hash = tokenHash(rawToken) ?: return
        val reference = refreshTokens.findReference(hash) ?: return
        users.findLockedById(reference.userId) ?: return
        val session = sessions.findLockedById(reference.sessionId) ?: return
        if (session.clientType == clientType && session.revokedAt == null) session.revokedAt = clock.instant()
    }

    @Transactional(readOnly = true)
    fun profile(userId: UUID): ProfileResponse {
        val user = users.findById(userId).orElse(null) ?: throw unauthorized()
        val role = userRoles.findByUser_Id(userId)?.role?.name ?: throw unauthorized()
        if (user.status != UserStatus.ACTIVE) throw unauthorized()
        return ProfileResponse(user, role)
    }

    @Transactional(readOnly = true)
    fun listSessions(userId: UUID): List<SessionResponse> = sessions.findByUser_IdAndRevokedAtIsNullOrderByCreatedAtDesc(userId)
        .filter { it.expiresAt.isAfter(clock.instant()) }
        .map { SessionResponse(it.id, it.clientType, it.createdAt, it.expiresAt) }

    @Transactional
    fun revokeSession(userId: UUID, sessionId: UUID) {
        users.findLockedById(userId) ?: throw unauthorized()
        val session = sessions.findLockedById(sessionId)
        if (session == null || session.user.id != userId) throw ApiFailure(404, "NOT_FOUND", "Sesión no encontrada.")
        if (session.revokedAt == null) session.revokedAt = clock.instant()
    }

    @Transactional
    fun changePassword(userId: UUID, input: PasswordInput) {
        val user = users.findLockedById(userId) ?: throw unauthorized()
        if (input.currentPassword.toByteArray(StandardCharsets.UTF_8).size > 72 ||
            !passwords.matches(input.currentPassword, user.passwordHash)) throw unauthorized()
        validatePassword(input.newPassword)
        users.updatePasswordHash(user.id, requireNotNull(passwords.encode(input.newPassword)), clock.instant())
        sessions.revokeAll(user.id, clock.instant())
        events.save(AuditLog(actor = user, entityType = AuditEntityType.USER, entityId = user.id,
            action = "USER_PASSWORD_CHANGED", result = "SUCCESS", description = "Contraseña actualizada."))
    }

    fun validatePassword(password: String) {
        if (password.length < 8 || password.toByteArray(StandardCharsets.UTF_8).size > 72 ||
            !password.any { it.isUpperCase() } || !password.any { it.isLowerCase() } || !password.any { it.isDigit() } ||
            !password.any { !it.isLetterOrDigit() && !it.isWhitespace() } || password.any { it.isISOControl() }) {
            throw ApiFailure(400, "PASSWORD_POLICY", "La contraseña debe tener al menos 8 caracteres, mayúsculas, minúsculas, números y símbolos; máximo 72 bytes.")
        }
    }

    private fun issue(session: AuthSession): IssuedTokens {
        val now = clock.instant().truncatedTo(ChronoUnit.SECONDS)
        val expires = minOf(now.plus(properties.accessTtl), session.expiresAt.truncatedTo(ChronoUnit.SECONDS))
        if (!expires.isAfter(now)) throw unauthorized()
        val claims = JwtClaimsSet.builder().issuer(properties.issuer).audience(listOf(properties.audience))
            .subject(session.user.id.toString()).id(UUID.randomUUID().toString())
            .issuedAt(now).expiresAt(expires).claim("sid", session.id.toString()).build()
        val access = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).tokenValue
        val raw = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32).also(random::nextBytes))
        refreshTokens.save(AuthRefreshToken(session = session, tokenHash = requireNotNull(tokenHash(raw)),
            createdAt = clock.instant(), expiresAt = session.expiresAt))
        val user = profile(session.user.id)
        return IssuedTokens(TokenResponse(access, Duration.between(now, expires).seconds, user,
            if (session.clientType == ClientType.MOBILE) raw else null), raw, session.clientType, session.expiresAt)
    }

    private fun tokenHash(raw: String): String? {
        if (!raw.matches(Regex("[A-Za-z0-9_-]{43}"))) return null
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.toByteArray(StandardCharsets.UTF_8)))
    }
}
