package com.trackit.api.imports

import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional
import java.sql.Timestamp
import java.time.Clock

@Component
class ImportCleanup(private val jdbc:JdbcTemplate,private val clock:Clock) {
    @Scheduled(fixedDelay=3600000,initialDelay=3600000)
    @Transactional
    fun purgeExpired() { jdbc.update("delete from trackit.asset_import_batches where status='PREVIEW' and expires_at<=?",Timestamp.from(clock.instant())) }
}
