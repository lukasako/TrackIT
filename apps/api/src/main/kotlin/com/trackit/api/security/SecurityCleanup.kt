package com.trackit.api.security

import org.springframework.context.annotation.Profile
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import java.sql.Timestamp
import java.time.Clock

@Component
@Profile("!bootstrap & !migrate")
class SecurityCleanup(private val jdbc: JdbcTemplate, private val clock: Clock) {
    @Scheduled(fixedDelayString = "\${trackit.security.cleanup-ms:3600000}")
    fun purge() {
        val cutoff = Timestamp.from(clock.instant().minusSeconds(86400))
        jdbc.update("delete from trackit.security_rate_limits where expires_at<?", cutoff)
        jdbc.update("delete from trackit.auth_refresh_tokens where expires_at<?", cutoff)
        jdbc.update("update trackit.password_resets set token_ciphertext=null where expires_at<?", Timestamp.from(clock.instant()))
    }
}
