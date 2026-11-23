package com.trackit.api.auth

import com.trackit.api.exception.ApiFailure
import com.trackit.api.exception.unauthorized
import com.trackit.api.identity.*
import com.trackit.api.mail.EmailProperties
import com.trackit.api.mail.EmailQueue
import com.trackit.api.security.SecurityEvents
import com.trackit.api.traceability.AuditEntityType
import com.trackit.api.traceability.AuditLog
import com.trackit.api.traceability.AuditLogRepository
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.security.MessageDigest
import java.security.SecureRandom
import java.sql.Timestamp
import java.time.Clock
import java.util.Base64
import java.util.HexFormat
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class CompletePasswordResetInput(@field:Pattern(regexp="[A-Za-z0-9_-]{43}") val token:String,
    @field:NotBlank @field:Size(min=8,max=72) val newPassword:String)

@Component
class RecoveryTokenCipher(properties: AuthProperties) {
    private val random=SecureRandom()
    private val key=run {
        val mac=Mac.getInstance("HmacSHA256");mac.init(SecretKeySpec(Base64.getDecoder().decode(properties.secretBase64),"HmacSHA256"))
        SecretKeySpec(mac.doFinal("trackit-password-recovery-v1".toByteArray()),"AES")
    }
    fun encrypt(raw:String):String {
        val iv=ByteArray(12).also(random::nextBytes);val cipher=Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE,key,GCMParameterSpec(128,iv))
        return Base64.getEncoder().encodeToString(iv+cipher.doFinal(raw.toByteArray()))
    }
    fun decrypt(encoded:String):String {
        val data=Base64.getDecoder().decode(encoded);val cipher=Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE,key,GCMParameterSpec(128,data.copyOfRange(0,12)))
        return String(cipher.doFinal(data.copyOfRange(12,data.size)))
    }
    fun hash(raw:String):String=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.toByteArray()))
}

@Component
class RecoveryEmailLinks(private val jdbc:JdbcTemplate,private val cipher:RecoveryTokenCipher,private val settings:EmailProperties) {
    fun link(id:UUID):String {
        val encrypted=jdbc.query("select token_ciphertext from trackit.password_resets where id=? and consumed_at is null and expires_at>now()",{r,_->r.getString(1)},id).firstOrNull() ?: throw IllegalStateException("La recuperación ya no está disponible.")
        return "${settings.webOrigin}/restablecer-contrasena#token=${cipher.decrypt(encrypted)}"
    }
}

@Service
class PasswordRecoveryService(private val users:UserRepository,private val roles:UserRoleRepository,private val jdbc:JdbcTemplate,
    private val passwords:PasswordEncoder,private val auth:AuthService,private val lock:IdentityWriteLock,private val settings:EmailProperties,
    private val queue:EmailQueue,private val cipher:RecoveryTokenCipher,private val sessions:AuthSessionRepository,
    private val events:SecurityEvents,private val history:AuditLogRepository,private val clock:Clock) {
    private val random=SecureRandom()
    @Transactional
    fun request(actorId:UUID,id:UUID,currentPassword:String) {
        lock.acquire()
        val actor=users.findLockedById(actorId) ?: throw unauthorized()
        val actorRole=roles.findByUser_Id(actorId)?.role?.name
        if(actor.status!=UserStatus.ACTIVE || actorRole !in setOf(RoleName.ADMIN,RoleName.IT_SUPPORT)) throw ApiFailure(403,"FORBIDDEN","No tenés permisos para restablecer contraseñas.")
        if(actorId==id) throw ApiFailure(409,"USE_PERSONAL_PASSWORD_CHANGE","Cambiá tu contraseña desde Configuración indicando la contraseña actual.")
        if(currentPassword.toByteArray().size>72 || !passwords.matches(currentPassword,actor.passwordHash)) { events.record("PASSWORD_RESET_REAUTH_FAILED",actorId);throw ApiFailure(403,"REAUTHENTICATION_FAILED","La contraseña actual no es válida.") }
        val user=users.findLockedById(id) ?: throw ApiFailure(404,"NOT_FOUND","Usuario no encontrado.")
        val role=roles.findByUser_Id(id)?.role?.name ?: throw unauthorized()
        if(role==RoleName.ADMIN || (actorRole==RoleName.IT_SUPPORT && role==RoleName.IT_SUPPORT)) throw ApiFailure(403,"FORBIDDEN","No tenés permisos sobre esta cuenta.")
        if(user.status!=UserStatus.ACTIVE) throw ApiFailure(409,"INACTIVE_RECIPIENT","La recuperación requiere una cuenta activa.")
        if(!settings.enabled || settings.stopAt?.let { !clock.instant().isBefore(it) }==true) throw ApiFailure(503,"RECOVERY_MAIL_UNAVAILABLE","Habilitá el correo transaccional para enviar un enlace de recuperación seguro.")
        val now=clock.instant();val stamp=Timestamp.from(now)
        val recent=jdbc.queryForObject("select count(*) from trackit.password_resets where user_id=? and created_at>?",Long::class.java,id,Timestamp.from(now.minusSeconds(900)))!!
        if(recent>0) throw ApiFailure(429,"RESET_RECENTLY_REQUESTED","Ya se solicitó una recuperación recientemente. Esperá quince minutos.")
        jdbc.update("update trackit.password_resets set consumed_at=?,token_ciphertext=null where user_id=? and consumed_at is null",stamp,id)
        val raw=Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32).also(random::nextBytes));val resetId=UUID.randomUUID()
        jdbc.update("insert into trackit.password_resets(id,user_id,requested_by_user_id,requested_role,recipient_email,token_hash,token_ciphertext,created_at,expires_at) values (?,?,?,?,?,?,?,?,?)",resetId,id,actorId,role.name,user.email,cipher.hash(raw),cipher.encrypt(raw),stamp,Timestamp.from(now.plusSeconds(1800)))
        queue.enqueueReset(resetId)
        events.record("PASSWORD_RESET_REQUESTED",actorId)
        history.save(AuditLog(actor=actor,entityType=AuditEntityType.USER,entityId=id,action="USER_PASSWORD_RESET_REQUESTED",result="SUCCESS",description="Enlace de recuperación de un solo uso solicitado."))
    }
    @Transactional
    fun complete(input:CompletePasswordResetInput) {
        lock.acquire()
        val reference=jdbc.query("select user_id from trackit.password_resets where token_hash=?",{r,_->r.getObject(1,UUID::class.java)},cipher.hash(input.token)).firstOrNull()
            ?: invalid()
        val user=users.findLockedById(reference) ?: invalid()
        val row=jdbc.query("select * from trackit.password_resets where token_hash=? for update",{r,_-> Reset(r.getObject("id",UUID::class.java),r.getString("recipient_email"),r.getString("requested_role"),r.getTimestamp("expires_at").toInstant(),r.getTimestamp("consumed_at")!=null)},cipher.hash(input.token)).firstOrNull() ?: invalid()
        if(row.used || !row.expires.isAfter(clock.instant()) || user.status!=UserStatus.ACTIVE || user.email!=row.email || roles.findByUser_Id(user.id)?.role?.name?.name!=row.role) invalid()
        auth.validatePassword(input.newPassword)
        val now=clock.instant()
        users.updatePasswordHash(user.id,requireNotNull(passwords.encode(input.newPassword)),now)
        sessions.revokeAll(user.id,now)
        jdbc.update("update trackit.password_resets set consumed_at=?,token_ciphertext=null where user_id=? and consumed_at is null",Timestamp.from(now),user.id)
        history.save(AuditLog(actor=user,entityType=AuditEntityType.USER,entityId=user.id,action="USER_PASSWORD_RESET",result="SUCCESS",description="Contraseña elegida por el titular mediante recuperación de un solo uso. Sesiones revocadas."))
        events.record("PASSWORD_RESET_COMPLETED",user.id)
    }
    private fun invalid():Nothing { events.record("PASSWORD_RESET_INVALID");throw ApiFailure(400,"INVALID_RECOVERY_TOKEN","El enlace no es válido o venció. Solicitá uno nuevo.") }
    private class Reset(val id:UUID,val email:String,val role:String,val expires:java.time.Instant,val used:Boolean)
}
