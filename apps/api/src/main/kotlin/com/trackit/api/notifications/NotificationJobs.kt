package com.trackit.api.notifications

import com.google.auth.oauth2.GoogleCredentials
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingException
import com.google.firebase.messaging.Message
import com.google.firebase.messaging.MessagingErrorCode
import com.google.firebase.messaging.Notification
import jakarta.annotation.PreDestroy
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import java.util.UUID

interface PushSender { fun send(token:String,notificationId:UUID):PushOutcome }

@Component
class FirebasePushSender(@Value("\${trackit.push.enabled:false}") enabled:Boolean,
    @Value("\${trackit.push.project-id:}") projectId:String):PushSender {
    private val app:FirebaseApp?=if(enabled) {
        require(projectId.isNotBlank()) { "Configurar FCM_PROJECT_ID para habilitar push." }
        FirebaseApp.initializeApp(FirebaseOptions.builder().setCredentials(GoogleCredentials.getApplicationDefault())
            .setProjectId(projectId).setConnectTimeout(10000).setReadTimeout(20000).setWriteTimeout(10000).build(),"trackit-${UUID.randomUUID()}")
    } else null
    override fun send(token:String,notificationId:UUID):PushOutcome {
        val app=app ?: return PushOutcome(PushResult.RETRY,"PROVIDER_DISABLED")
        return try {
            FirebaseMessaging.getInstance(app).send(Message.builder().setToken(token)
                .setNotification(Notification.builder().setTitle("Track IT").setBody("Tenés una nueva notificación.").build())
                .putData("notificationId",notificationId.toString()).build())
            PushOutcome(PushResult.SENT)
        } catch(e:FirebaseMessagingException) {
            when(e.messagingErrorCode) {
                MessagingErrorCode.UNREGISTERED -> PushOutcome(PushResult.INVALID_TOKEN,"UNREGISTERED")
                MessagingErrorCode.INVALID_ARGUMENT,MessagingErrorCode.SENDER_ID_MISMATCH,MessagingErrorCode.THIRD_PARTY_AUTH_ERROR -> PushOutcome(PushResult.PERMANENT_FAILURE,"PROVIDER_REJECTED")
                else -> PushOutcome(PushResult.RETRY,"PROVIDER_UNAVAILABLE")
            }
        } catch(e:Exception) { PushOutcome(PushResult.RETRY,"TRANSPORT_UNAVAILABLE") }
    }
    @PreDestroy fun close() { app?.delete() }
}

@Configuration
@EnableScheduling
class NotificationScheduling

@Component
class NotificationJobs(private val alerts:AlertService,private val queue:PushDeliveryService,private val cipher:PushTokenCipher,
    private val sender:PushSender,@Value("\${trackit.alerts.enabled:true}") private val alertsEnabled:Boolean,
    @Value("\${trackit.push.enabled:false}") private val pushEnabled:Boolean) {
    private val logger=LoggerFactory.getLogger(javaClass)
    @Scheduled(fixedDelayString="\${trackit.alerts.interval-ms:60000}",initialDelayString="\${trackit.alerts.initial-delay-ms:30000}")
    fun evaluateAlerts() { if(alertsEnabled) try { alerts.evaluate() } catch(e:Exception) { logger.warn("No se pudo completar la evaluación de alertas.") } }
    @Scheduled(fixedDelayString="\${trackit.push.interval-ms:30000}",initialDelayString="\${trackit.push.initial-delay-ms:30000}")
    fun deliverPush() {
        if(!pushEnabled) return
        repeat(20) {
            val claim=queue.claim() ?: return
            if(!queue.eligible(claim.id)) { queue.finish(claim,PushOutcome(PushResult.RETRY,"BINDING_EXPIRED"));return@repeat }
            val token=try { cipher.decrypt(claim.ciphertext) } catch(e:Exception) {
                queue.finish(claim,PushOutcome(PushResult.PERMANENT_FAILURE,"TOKEN_PROTECTION_ERROR"));return@repeat
            }
            val result=try { sender.send(token,claim.notificationId) } catch(e:Exception) { PushOutcome(PushResult.RETRY,"TRANSPORT_UNAVAILABLE") }
            queue.finish(claim,result)
        }
    }
}
