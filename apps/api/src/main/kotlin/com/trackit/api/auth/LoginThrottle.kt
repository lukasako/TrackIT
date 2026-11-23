package com.trackit.api.auth

import com.trackit.api.security.RateLimits
import org.springframework.stereotype.Component

@Component
class LoginThrottle(private val limits: RateLimits) {
    fun check(email: String, address: String) = limits.login(email, address)
}
