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

data class EmailClaim(val id:UUID,val leaseId:UUID,val notificationId:UUID,val recipient:String,val attempts:Int)
enum class EmailResult { SENT, RETRY, FAILED, UNKNOWN }
data class EmailOutcome(val result:EmailResult,val code:String?=null)

@Service
class EmailQueue(private val jdbc:JdbcTemplate,private val lock:IdentityWriteLock,private val clock:Clock,private val settings:EmailProperties) {
    @Transactional(propagation=Propagation.MANDATORY)
    fun enqueue(notificationId:UUID) {
        if(!settings.enabled || settings.stopAt?.let { !clock.instant().isBefore(it) }==true) return
        jdbc.update("insert into trackit.email_deliveries(id,notification_id,recipient_email,status,next_attempt_at,created_at) select gen_random_uuid(),n.id,u.email,'PENDING',?,? from trackit.notifications n join trackit.users u on u.id=n.user_id where n.id=? and u.status='ACTIVE' on conflict(notification_id) do nothing",Timestamp.from(clock.instant()),Timestamp.from(clock.instant()),notificationId)
    }
    @Transactional
    fun claim():EmailClaim? {
        if(!settings.enabled || settings.stopAt?.let { !clock.instant().isBefore(it) }==true) return null
        lock.acquire()
        val now=clock.instant();val stamp=Timestamp.from(now)
        jdbc.update("update trackit.email_deliveries set status='UNKNOWN',lease_id=null,locked_until=null,last_error='DELIVERY_INTERRUPTED' where status='SENDING' and locked_until<=?",stamp)
        repeat(100) {
            val id=jdbc.query("select id from trackit.email_deliveries where status='PENDING' and attempts<8 and next_attempt_at<=? order by next_attempt_at,id limit 1 for update skip locked",{r,_ -> r.getObject(1,UUID::class.java)},stamp).firstOrNull() ?: return null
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
            return jdbc.query("select * from trackit.email_deliveries where id=?",{r,_ -> EmailClaim(id,lease,r.getObject("notification_id",UUID::class.java),r.getString("recipient_email"),r.getInt("attempts"))},id).single()
        }
        return null
    }
    @Transactional(readOnly=true)
    fun eligible(id:UUID):Boolean=jdbc.queryForObject("select exists(select 1 from trackit.email_deliveries e join trackit.notifications n on n.id=e.notification_id join trackit.users u on u.id=n.user_id where e.id=? and u.status='ACTIVE' and u.email=e.recipient_email and e.created_at>=?)",Boolean::class.java,id,Timestamp.from(clock.instant().minusSeconds(86400)))==true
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
