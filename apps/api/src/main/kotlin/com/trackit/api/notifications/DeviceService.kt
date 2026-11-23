package com.trackit.api.notifications

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.IdentityWriteLock
import com.trackit.api.inventory.InventoryAccess
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Clock
import java.time.Instant
import java.util.Base64
import java.util.HexFormat
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

enum class DevicePlatform { ANDROID, IOS }
data class DeviceResponse(val id:UUID,val installationId:UUID,val platform:String,val enabled:Boolean,val createdAt:Instant,val updatedAt:Instant)

@Component
class PushTokenCipher(@Value("\${trackit.push.token-key-base64:}") encoded:String, @Value("\${trackit.push.enabled:false}") enabled:Boolean=false) {
    private val key=encoded.takeIf { it.isNotBlank() }?.let {
        val bytes=runCatching { Base64.getDecoder().decode(it) }.getOrNull()
        require(bytes?.size==32) { "PUSH_TOKEN_KEY_BASE64 debe contener 32 bytes en Base64." }
        SecretKeySpec(bytes,"AES")
    }
    init { require(!enabled || key!=null) { "Configurar PUSH_TOKEN_KEY_BASE64 para habilitar push." } }
    private val random=SecureRandom()
    fun encrypt(raw:String):String {
        val key=key ?: throw ApiFailure(503,"PUSH_NOT_CONFIGURED","El registro de dispositivos requiere configurar su clave de protección.")
        val nonce=ByteArray(12).also(random::nextBytes)
        val cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key,GCMParameterSpec(128,nonce))
        return Base64.getEncoder().encodeToString(nonce+cipher.doFinal(raw.toByteArray(StandardCharsets.UTF_8)))
    }
    fun decrypt(encoded:String):String {
        val bytes=Base64.getDecoder().decode(encoded)
        val cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,requireNotNull(key),GCMParameterSpec(128,bytes.copyOfRange(0,12)))
        return String(cipher.doFinal(bytes.copyOfRange(12,bytes.size)),StandardCharsets.UTF_8)
    }
    fun hash(raw:String):String=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.toByteArray(StandardCharsets.UTF_8)))
}

@Service
@Transactional(readOnly=true)
class DeviceService(private val jdbc:JdbcTemplate,private val access:InventoryAccess,private val lock:IdentityWriteLock,
    private val cipher:PushTokenCipher,private val clock:Clock) {
    fun list(userId:UUID,sessionId:UUID):List<DeviceResponse> {
        mobile(userId,sessionId)
        return jdbc.query("select * from trackit.device_tokens where user_id=? and session_id=? order by created_at,id",{r,_ -> DeviceResponse(r.uuid("id"),r.uuid("installation_id"),r.getString("platform"),r.getBoolean("enabled"),r.instant("created_at"),r.instant("updated_at"))},userId,sessionId)
    }
    @Transactional
    fun register(userId:UUID,sessionId:UUID,installationId:UUID,platform:DevicePlatform,raw:String):DeviceResponse {
        lock.acquire();access.actor(userId,true);mobile(userId,sessionId)
        if(raw.length !in 20..4096 || raw.any { it.isWhitespace() || it.isISOControl() } || raw.startsWith("Expo") || raw.any { it !in '!'..'~' }) throw ApiFailure(400,"INVALID_DEVICE_TOKEN","Indicá un token nativo de FCM válido.")
        val encrypted=cipher.encrypt(raw);val hash=cipher.hash(raw)
        val prior=jdbc.query("select d.id,d.installation_id,d.user_id,d.session_id,d.token_hash,d.platform,d.enabled and s.revoked_at is null and s.expires_at>now() and u.status='ACTIVE' live from trackit.device_tokens d join trackit.auth_sessions s on s.id=d.session_id join trackit.users u on u.id=d.user_id where d.installation_id=? or d.token_hash=? for update of d",{r,_ -> Binding(r.uuid("id"),r.uuid("installation_id"),r.uuid("user_id"),r.uuid("session_id"),r.getString("token_hash"),r.getString("platform"),r.getBoolean("live"))},installationId,hash)
        if(prior.any { it.live && (it.userId!=userId || it.installationId!=installationId) }) throw ApiFailure(409,"DEVICE_ALREADY_BOUND","El dispositivo o token ya tiene una asociación activa.")
        if(prior.size>1) throw ApiFailure(409,"DEVICE_TOKEN_CONFLICT","Desvinculá la asociación anterior antes de registrar ese token.")
        val old=prior.firstOrNull()
        if ((old==null || old.userId!=userId || !old.live) && jdbc.queryForObject("select count(*) from trackit.device_tokens d join trackit.auth_sessions s on s.id=d.session_id where d.user_id=? and d.enabled and s.revoked_at is null and s.expires_at>now()",Long::class.java,userId)!!>=5) throw ApiFailure(429,"DEVICE_LIMIT_REACHED","Desactivá un dispositivo antes de registrar otro.")
        val id=old?.id ?: UUID.randomUUID()
        if(old!=null && old.live && old.userId==userId && old.sessionId==sessionId && old.installationId==installationId && old.hash==hash && old.platform==platform.name) {
            jdbc.update("update trackit.device_tokens set updated_at=greatest(updated_at,?) where id=?",java.sql.Timestamp.from(clock.instant()),id)
            return list(userId,sessionId).first { it.id==id }
        }
        if(old!=null) jdbc.update("update trackit.push_deliveries set status='CANCELLED',lease_id=null,locked_until=null,last_error='DEVICE_UPDATED' where device_id=? and status in ('PENDING','SENDING')",id)
        val now=java.sql.Timestamp.from(clock.instant())
        if(old==null) jdbc.update("insert into trackit.device_tokens(id,installation_id,user_id,session_id,platform,token_ciphertext,token_hash,revision,created_at,updated_at) values (?,?,?,?,?,?,?,?,?,?)",id,installationId,userId,sessionId,platform.name,encrypted,hash,UUID.randomUUID(),now,now)
        else jdbc.update("update trackit.device_tokens set installation_id=?,user_id=?,session_id=?,platform=?,token_ciphertext=?,token_hash=?,revision=?,enabled=true,updated_at=greatest(created_at,?) where id=?",installationId,userId,sessionId,platform.name,encrypted,hash,UUID.randomUUID(),now,id)
        return list(userId,sessionId).first { it.id==id }
    }
    @Transactional
    fun disable(userId:UUID,sessionId:UUID,id:UUID) {
        lock.acquire();access.actor(userId,true);mobile(userId,sessionId)
        if(jdbc.update("update trackit.device_tokens set enabled=false,updated_at=greatest(created_at,?) where id=? and user_id=? and session_id=?",java.sql.Timestamp.from(clock.instant()),id,userId,sessionId)==0) throw ApiFailure(404,"NOT_FOUND","Dispositivo no encontrado.")
        jdbc.update("update trackit.push_deliveries set status='CANCELLED',lease_id=null,locked_until=null,last_error='DEVICE_DISABLED' where device_id=? and status in ('PENDING','SENDING')",id)
    }
    private fun mobile(userId:UUID,sessionId:UUID) {
        access.actor(userId)
        if(jdbc.queryForObject("select exists(select 1 from trackit.auth_sessions where id=? and user_id=? and client_type='MOBILE' and revoked_at is null and expires_at>now())",Boolean::class.java,sessionId,userId)!=true) throw ApiFailure(403,"MOBILE_SESSION_REQUIRED","Esta operación requiere una sesión mobile vigente.")
    }
    private data class Binding(val id:UUID,val installationId:UUID,val userId:UUID,val sessionId:UUID,val hash:String,val platform:String,val live:Boolean)
}
