package com.trackit.api.auth

import com.trackit.api.exception.ApiFailure
import org.springframework.stereotype.Component
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.HexFormat

@Component
class LoginThrottle(private val clock: Clock) {
    private class Window(var start: Instant, var attempts: Int)
    private val windows = LinkedHashMap<String, Window>()
    private val duration = Duration.ofMinutes(5)

    @Synchronized
    fun check(email: String, address: String) {
        val now = clock.instant()
        windows.entries.removeIf { !it.value.start.plus(duration).isAfter(now) }
        for ((key, limit) in listOf("ip:$address" to 100, "pair:$address:$email" to 5)) {
            val hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(key.toByteArray(StandardCharsets.UTF_8)))
            val window = windows.getOrPut(hash) { Window(now, 0) }
            if (window.attempts >= limit) throw ApiFailure(429, "LOGIN_RATE_LIMITED", "Demasiados intentos. Intentá nuevamente más tarde.")
            window.attempts++
        }
        while (windows.size > 10000) windows.remove(windows.keys.first())
    }
}
