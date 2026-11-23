package com.trackit.api.mail

import com.trackit.api.identity.IdentityWriteLock
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.sql.Timestamp
import java.time.Clock
import java.time.ZoneOffset
import java.util.UUID

data class EmailClaim(val id:UUID,val leaseId:UUID,val notificationId:UUID?,val recipient:String,val attempts:Int,val passwordResetId:UUID?=null)
enum class EmailResult { SENT, RETRY, FAILED, UNKNOWN }
data class EmailOutcome(val result:EmailResult,val code:String?=null)

@Service
class EmailQueue(private val jdbc:JdbcTemplate,private val lock:IdentityWriteLock,private val clock:Clock,private val settings:EmailProperties,private val events:com.trackit.api.security.SecurityEvents) {
    @Transactional(propagation=Propagation.MANDATORY)
    fun enqueue(notificationId:UUID) {
        if(!settings.enabled || settings.stopAt?.let { !clock.instant().isBefore(it) }==true) return
        if(jdbc.queryForObject("select pg_try_advisory_xact_lock(7469263)",Boolean::class.java)!=true) { events.record("EMAIL_QUEUE_BUSY");return }
        val pending=jdbc.queryForObject("select count(*) from trackit.email_deliveries where status in ('PENDING','SENDING')",Long::class.java)!!
        if(pending>=2000) { events.record("EMAIL_QUEUE_SATURATED");return }
        jdbc.update("insert into trackit.email_deliveries(id,notification_id,recipient_email,status,next_attempt_at,created_at) select gen_random_uuid(),n.id,u.email,'PENDING',?,? from trackit.notifications n join trackit.users u on u.id=n.user_id where n.id=? and u.status='ACTIVE' on conflict(notification_id) do nothing",Timestamp.from(clock.instant()),Timestamp.from(clock.instant()),notificationId)
    }
    @Transactional(propagation=Propagation.MANDATORY)
    fun enqueueReset(resetId:UUID) {
        jdbc.execute("set local lock_timeout = '3s'")
        jdbc.execute("select pg_advisory_xact_lock(7469263)")
        val pending=jdbc.queryForObject("select count(*) from trackit.email_deliveries where password_reset_id is not null and status in ('PENDING','SENDING')",Long::class.java)!!
        if(pending>=100 || jdbc.queryForObject("select count(*) from trackit.email_deliveries where status in ('PENDING','SENDING')",Long::class.java)!!>=2000) throw com.trackit.api.exception.ApiFailure(503,"RECOVERY_QUEUE_FULL","La cola de recuperación está ocupada. Intentá más tarde.")
        jdbc.update("insert into trackit.email_deliveries(id,password_reset_id,recipient_email,status,next_attempt_at,created_at) select gen_random_uuid(),id,recipient_email,'PENDING',?,? from trackit.password_resets where id=?",Timestamp.from(clock.instant()),Timestamp.from(clock.instant()),resetId)
    }
    @Transactional
    fun claim():EmailClaim? {
        if(!settings.enabled || settings.stopAt?.let { !clock.instant().isBefore(it) }==true) return null
        lock.acquire()
        val now=clock.instant();val stamp=Timestamp.from(now)
        jdbc.update("update trackit.email_deliveries set status='UNKNOWN',lease_id=null,locked_until=null,last_error='DELIVERY_INTERRUPTED' where status='SENDING' and locked_until<=?",stamp)
        repeat(100) {
            val id=jdbc.query("select id from trackit.email_deliveries where status='PENDING' and attempts<8 and next_attempt_at<=? order by (password_reset_id is not null) desc,next_attempt_at,id limit 1 for update skip locked",{r,_ -> r.getObject(1,UUID::class.java)},stamp).firstOrNull() ?: return null
            if(!eligible(id)) { cancel(id);return@repeat }
            val utc=now.atOffset(ZoneOffset.UTC)
            val buckets=linkedMapOf("MONTH:${utc.year}-${utc.monthValue}" to settings.monthlyLimit,"HOUR:${utc.year}-${utc.monthValue}-${utc.dayOfMonth}-${utc.hour}" to settings.hourlyLimit)
            settings.stopAt?.let { buckets["TRIAL:${it.epochSecond}"]=settings.monthlyLimit }
            for((bucket,limit) in buckets) {
                val used=jdbc.query("select attempts from trackit.email_budgets where bucket=?",{r,_ -> r.getInt(1)},bucket).firstOrNull() ?: 0
                if(used>=limit) return null
            }
            buckets.keys.forEach { jdbc.update("insert into trackit.email_budgets(bucket,attempts) values (?,1) on conflict(bucket) do update set attempts=email_budgets.attempts+1",it) }
            val lease=UUID.randomUUID()
            jdbc.update("update trackit.email_deliveries set status='SENDING',attempts=attempts+1,lease_id=?,locked_until=? where id=?",lease,Timestamp.from(now.plusSeconds(600)),id)
            return jdbc.query("select * from trackit.email_deliveries where id=?",{r,_ -> EmailClaim(id,lease,r.getObject("notification_id",UUID::class.java),r.getString("recipient_email"),r.getInt("attempts"),r.getObject("password_reset_id",UUID::class.java))},id).single()
        }
        return null
    }
    @Transactional(readOnly=true)
    fun eligible(id:UUID):Boolean=jdbc.queryForObject("""select exists(select 1 from trackit.email_deliveries e left join trackit.notifications n on n.id=e.notification_id left join trackit.password_resets p on p.id=e.password_reset_id join trackit.users u on u.id=coalesce(n.user_id,p.user_id) where e.id=? and u.status='ACTIVE' and u.email=e.recipient_email and ((n.id is not null and e.created_at>=?) or (p.id is not null and p.consumed_at is null and p.expires_at>? and exists(select 1 from trackit.user_roles ur join trackit.roles r on r.id=ur.role_id where ur.user_id=u.id and r.name=p.requested_role))))""",Boolean::class.java,id,Timestamp.from(clock.instant().minusSeconds(86400)),Timestamp.from(clock.instant()))==true
    @Transactional
    fun finish(claim:EmailClaim,outcome:EmailOutcome) {
        lock.acquire()
        val status=when(outcome.result) { EmailResult.SENT -> "SENT";EmailResult.RETRY -> if(claim.attempts<8) "PENDING" else "FAILED";EmailResult.FAILED -> "FAILED";EmailResult.UNKNOWN -> "UNKNOWN" }
        val delay=minOf(3600L,60L*(1L shl minOf(claim.attempts-1,6)))
        val code=outcome.code?.takeIf { it.matches(Regex("[A-Z0-9_]{1,64}")) } ?: if(outcome.code!=null) "PROVIDER_ERROR" else null
        jdbc.update("update trackit.email_deliveries set status=?,next_attempt_at=?,lease_id=null,locked_until=null,last_error=?,sent_at=? where id=? and status='SENDING' and lease_id=?",status,Timestamp.from(clock.instant().plusSeconds(delay)),code,if(status=="SENT") Timestamp.from(clock.instant()) else null,claim.id,claim.leaseId)
    }
    private fun cancel(id:UUID) { jdbc.update("update trackit.email_deliveries set status='CANCELLED',last_error='RECIPIENT_CHANGED',lease_id=null,locked_until=null where id=?",id) }
}
