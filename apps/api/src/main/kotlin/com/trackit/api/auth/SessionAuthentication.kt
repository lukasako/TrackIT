package com.trackit.api.auth

import com.trackit.api.identity.RoleName
import com.trackit.api.identity.UserRoleRepository
import com.trackit.api.identity.UserStatus
import org.springframework.core.convert.converter.Converter
import org.springframework.security.authentication.AbstractAuthenticationToken
import org.springframework.security.core.authority.SimpleGrantedAuthority
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

@Component
class SessionAuthentication(
    private val sessions: AuthSessionRepository,
    private val userRoles: UserRoleRepository,
    private val clock: Clock
) : Converter<Jwt, AbstractAuthenticationToken> {
    @Transactional(readOnly = true)
    override fun convert(jwt: Jwt): AbstractAuthenticationToken {
        val userId = runCatching { UUID.fromString(jwt.subject) }.getOrNull() ?: invalid()
        val sessionId = runCatching { UUID.fromString(jwt.getClaimAsString("sid")) }.getOrNull() ?: invalid()
        val session = sessions.findById(sessionId).orElse(null) ?: invalid()
        if (session.user.id != userId || session.revokedAt != null || !session.expiresAt.isAfter(clock.instant()) ||
            session.user.status != UserStatus.ACTIVE) invalid()
        val role: RoleName = userRoles.findByUser_Id(userId)?.role?.name ?: invalid()
        return JwtAuthenticationToken(jwt, listOf(SimpleGrantedAuthority("ROLE_${role.name}")), userId.toString())
    }

    private fun invalid(): Nothing = throw InvalidBearerTokenException("Sesión inválida.")
}
