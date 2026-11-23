package com.trackit.api.security

import com.trackit.api.exception.ApiFailure
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.Timestamp
import java.time.Clock
import java.util.UUID

class RateBudget(val key: String, val limit: Int, val seconds: Long)

@Service
class RateLimitStore(private val jdbc: JdbcTemplate, private val events: SecurityEvents, private val clock: Clock) {
    @Transactional
    fun take(budgets: List<RateBudget>): Boolean {
        val now = clock.instant()
        jdbc.execute("set local lock_timeout = '3s'")
        val ordered=budgets.sortedBy { events.fingerprint(it.key) }
        val rows=ordered.map {
            val start=Math.floorDiv(now.epochSecond,it.seconds)*it.seconds
            val hash=events.fingerprint(it.key)
            jdbc.update("insert into trackit.security_rate_limits(key_hash,window_start,attempts,expires_at) values (?,?,0,?) on conflict(key_hash,window_start) do nothing",hash,start,Timestamp.from(java.time.Instant.ofEpochSecond(start+it.seconds)))
            val count=jdbc.queryForObject("select attempts from trackit.security_rate_limits where key_hash=? and window_start=? for update",Int::class.java,hash,start)!!
            Triple(hash,start,count<it.limit)
        }
        if(rows.any { !it.third }) return false
        rows.forEach { jdbc.update("update trackit.security_rate_limits set attempts=attempts+1 where key_hash=? and window_start=?",it.first,it.second) }
        return true
    }
}

@Component
class RateLimits(private val store: RateLimitStore, private val events: SecurityEvents, private val jdbc: JdbcTemplate) {
    fun check(budgets: List<RateBudget>, actor: UUID? = null) {
        val allowed=try { store.take(budgets) } catch(failure:Exception) {
            events.record("RATE_LIMIT_UNAVAILABLE",actor)
            throw ApiFailure(503,"SECURITY_UNAVAILABLE","El control de seguridad no está disponible. Intentá más tarde.")
        }
        if (!allowed) {
            events.record("RATE_LIMIT_DENIED", actor)
            throw ApiFailure(429, "RATE_LIMITED", "Demasiadas operaciones. Esperá unos minutos antes de volver a intentar.")
        }
    }
    fun login(email: String, address: String) {
        check(listOf(RateBudget("login-ip:$address",100,300)))
        check(listOf(RateBudget("login-pair:$address:$email",5,300),RateBudget("login-account:$email",20,300)))
    }
    fun refresh(token: String, address: String) {
        check(listOf(RateBudget("refresh-ip:$address",240,300)))
        val budgets = mutableListOf<RateBudget>()
        if (token.matches(Regex("[A-Za-z0-9_-]{43}"))) {
            val hash = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(token.toByteArray()))
            jdbc.query("select s.user_id from trackit.auth_refresh_tokens t join trackit.auth_sessions s on s.id=t.session_id where t.token_hash=?", { r, _ -> r.getObject(1, UUID::class.java) }, hash).firstOrNull()?.let { budgets.add(RateBudget("refresh-account:$it", 60, 300)) }
        }
        if(budgets.isNotEmpty()) check(budgets)
    }
    fun business(actor: UUID, method: String, path: String) {
        val budgets = mutableListOf(RateBudget("api:$actor", 600, 60))
        if (method == "POST" && path in setOf("/api/v1/requests", "/api/v1/me/requests")) budgets.add(RateBudget("request-create:$actor", 30, 3600))
        if (method == "POST" && path.matches(Regex("/api/v1/(me/)?requests/[^/]+/comments"))) budgets.addAll(listOf(RateBudget("comments-minute:$actor", 10, 60), RateBudget("comments-hour:$actor", 60, 3600)))
        if (method == "POST" && path == "/api/v1/asset-imports/preview") budgets.add(RateBudget("imports:$actor", 5, 900))
        if (method == "PUT" && path.startsWith("/api/v1/me/devices/")) budgets.add(RateBudget("devices:$actor", 30, 900))
        if (method == "GET" && path.contains("/reports/") && path.endsWith("/export")) budgets.add(RateBudget("exports:$actor", 20, 900))
        if (method == "PUT" && path.matches(Regex("/api/v1/users/[^/]+/password"))) budgets.add(RateBudget("password-reset:$actor", 10, 3600))
        check(budgets, actor)
    }
}
