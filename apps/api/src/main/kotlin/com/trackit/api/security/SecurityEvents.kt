package com.trackit.api.security

import com.trackit.api.auth.AuthProperties
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.util.Base64
import java.util.HexFormat
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

@Component
class SecurityEvents(properties: AuthProperties) {
    private val key = SecretKeySpec(Base64.getDecoder().decode(properties.secretBase64), "HmacSHA256")
    private val logger = LoggerFactory.getLogger("trackit.security")
    fun fingerprint(value: String): String {
        val mac = Mac.getInstance("HmacSHA256"); mac.init(key)
        return HexFormat.of().formatHex(mac.doFinal(("security-events:" + value).toByteArray()))
    }
    private val counts=mutableMapOf<String,Pair<Long,Int>>()
    @Synchronized
    fun record(event: String, actorId: UUID? = null, subject: String? = null) {
        require(event.matches(Regex("[A-Z_]{1,64}")))
        logger.warn("security_event={} actor={} subject={} reference={}", event, actorId ?: "anonymous", subject?.let(::fingerprint) ?: "none", UUID.randomUUID())
        if(event in setOf("LOGIN_FAILED","RATE_LIMIT_DENIED","AUTHORIZATION_DENIED","REFRESH_REUSE_DETECTED","PASSWORD_RESET_INVALID")) {
            val window=System.currentTimeMillis()/300000
            val old=counts[event];val count=if(old?.first==window) old.second+1 else 1
            counts[event]=window to count
            if(count==10 || count%100==0) logger.error("security_alert={} count={} window_seconds=300",event,count)
        }
    }
}
