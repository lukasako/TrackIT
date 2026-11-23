package com.trackit.api

import com.trackit.api.auth.AuthProperties
import com.trackit.api.exception.ApiFailure
import com.trackit.api.security.RateBudget
import com.trackit.api.security.RateLimits
import com.trackit.api.security.RateLimitStore
import com.trackit.api.security.SecurityEvents
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.catchThrowable
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mockito
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.jdbc.core.JdbcTemplate
import java.util.Base64

@ExtendWith(OutputCaptureExtension::class)
class SecurityFailureTest {
    @Test
    fun `unavailable rate storage denies the operation without exposing database details`(output: CapturedOutput) {
        val store = Mockito.mock(RateLimitStore::class.java)
        val events = events()
        val budget = listOf(RateBudget("synthetic-budget", 1, 60))
        Mockito.`when`(store.take(budget)).thenThrow(IllegalStateException("sensitive-database-fixture"))
        val limits = RateLimits(store, events, Mockito.mock(JdbcTemplate::class.java))
        val failure = catchThrowable { limits.check(budget) } as ApiFailure
        assertThat(failure.status).isEqualTo(503)
        assertThat(output.all).contains("RATE_LIMIT_UNAVAILABLE").doesNotContain("sensitive-database-fixture")
    }

    @Test
    fun `security events redact subjects and raise a threshold alert`(output: CapturedOutput) {
        val events = events()
        repeat(10) { events.record("LOGIN_FAILED", subject = "private-fixture@example.invalid") }
        assertThat(output.all).contains("security_alert=LOGIN_FAILED", "count=10")
            .doesNotContain("private-fixture@example.invalid")
        assertThat(events.fingerprint("private-fixture@example.invalid")).hasSize(64)
    }

    private fun events() = SecurityEvents(AuthProperties(Base64.getEncoder().encodeToString(ByteArray(32) { 1 })))
}
