package com.trackit.api.identity

import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component

@Component
class IdentityWriteLock(private val jdbc: JdbcTemplate) {
    fun acquire() {
        jdbc.execute("set local lock_timeout = '3s'")
        jdbc.execute("select pg_advisory_xact_lock(7469262)")
    }
}
