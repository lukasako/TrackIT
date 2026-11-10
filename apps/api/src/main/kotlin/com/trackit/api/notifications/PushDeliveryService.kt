package com.trackit.api.notifications

import com.trackit.api.identity.IdentityWriteLock
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.Timestamp
import java.time.Clock
import java.time.Instant
import java.util.UUID

data class PushClaim(val id:UUID,val leaseId:UUID,val notificationId:UUID,val deviceId:UUID,val revision:UUID,
    val ciphertext:String,val attempts:Int)
enum class PushResult { SENT, RETRY, INVALID_TOKEN, PERMANENT_FAILURE }
data class PushOutcome(val result:PushResult,val code:String?=null)

@Service
class PushDeliveryService(private val jdbc:JdbcTemplate,private val lock:IdentityWriteLock,private val clock:Clock) {
    @Transactional
    fun claim():PushClaim? {
        lock.acquire()
        val now=Timestamp.from(clock.instant())
        jdbc.update("update trackit.push_deliveries set status='FAILED',lease_id=null,locked_until=null,last_error='RETRY_EXHAUSTED' where status='SENDING' and locked_until<=? and attempts>=8",now)
        repeat(100) {
            val row=jdbc.query("select * from trackit.push_deliveries where attempts<8 and ((status='PENDING' and next_attempt_at<=?) or (status='SENDING' and locked_until<=?)) order by next_attempt_at,id limit 1 for update skip locked",{r,_ -> Triple(r.uuid("id"),r.uuid("device_id"),r.uuid("device_revision"))},now,now).firstOrNull() ?: return null
            if(!eligible(row.first)) {
                cancel(row.first);return@repeat
            }
            val lease=UUID.randomUUID()
            jdbc.update("update trackit.push_deliveries set status='SENDING',attempts=attempts+1,lease_id=?,locked_until=? where id=?",lease,Timestamp.from(clock.instant().plusSeconds(600)),row.first)
            return jdbc.query("select p.*,d.token_ciphertext from trackit.push_deliveries p join trackit.device_tokens d on d.id=p.device_id where p.id=?",{r,_ -> PushClaim(r.uuid("id"),r.uuid("lease_id"),r.uuid("notification_id"),r.uuid("device_id"),r.uuid("device_revision"),r.getString("token_ciphertext"),r.getInt("attempts"))},row.first).single()
        }
        return null
    }
    @Transactional(readOnly=true)
    fun eligible(id:UUID):Boolean = jdbc.queryForObject("""select exists(select 1 from trackit.push_deliveries p join trackit.notifications n on n.id=p.notification_id join trackit.device_tokens d on d.id=p.device_id join trackit.auth_sessions s on s.id=d.session_id join trackit.users u on u.id=d.user_id where p.id=? and d.enabled and p.device_revision=d.revision and n.user_id=d.user_id and s.user_id=d.user_id and s.client_type='MOBILE' and s.revoked_at is null and s.expires_at>? and u.status='ACTIVE' and n.created_at>=?)""",Boolean::class.java,id,Timestamp.from(clock.instant()),Timestamp.from(clock.instant().minusSeconds(604800)))==true
    @Transactional
    fun finish(claim:PushClaim,outcome:PushOutcome) {
        lock.acquire()
        val current=jdbc.queryForObject("select count(*) from trackit.push_deliveries where id=? and status='SENDING' and lease_id=?",Long::class.java,claim.id,claim.leaseId)
        if(current!=1L) return
        if(!eligible(claim.id)) { cancel(claim.id);return }
        val status=when(outcome.result) { PushResult.SENT -> "SENT"; PushResult.RETRY -> if(claim.attempts<8) "PENDING" else "FAILED"; PushResult.INVALID_TOKEN,PushResult.PERMANENT_FAILURE -> "FAILED" }
        val now=clock.instant()
        val delay=minOf(3600L,60L*(1L shl minOf(claim.attempts-1,6)))
        jdbc.update("update trackit.push_deliveries set status=?,next_attempt_at=?,lease_id=null,locked_until=null,last_error=?,sent_at=? where id=? and lease_id=?",status,Timestamp.from(now.plusSeconds(delay)),outcome.code,if(status=="SENT") Timestamp.from(now) else null,claim.id,claim.leaseId)
        if(outcome.result==PushResult.INVALID_TOKEN) {
            jdbc.update("update trackit.device_tokens set enabled=false,updated_at=greatest(updated_at,?) where id=? and revision=?",Timestamp.from(now),claim.deviceId,claim.revision)
            jdbc.update("update trackit.push_deliveries set status='CANCELLED',lease_id=null,locked_until=null,last_error='INVALID_TOKEN' where device_id=? and status in ('PENDING','SENDING')",claim.deviceId)
        }
    }
    private fun cancel(id:UUID) { jdbc.update("update trackit.push_deliveries set status='CANCELLED',lease_id=null,locked_until=null,last_error='BINDING_EXPIRED' where id=?",id) }
}
