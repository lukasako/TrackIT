package com.trackit.api.mail

import org.slf4j.LoggerFactory
import org.springframework.context.annotation.Profile
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

@Component
@Profile("!bootstrap & !migrate")
class EmailWorker(private val queue:EmailQueue,private val gateway:EmailGateway,private val settings:EmailProperties) {
    private val logger=LoggerFactory.getLogger(javaClass)
    @Scheduled(fixedDelayString="\${trackit.mail.interval-ms:30000}",initialDelayString="\${trackit.mail.initial-delay-ms:30000}")
    fun deliver() {
        if(!settings.enabled) return
        try {
            repeat(20) {
                val claim=queue.claim() ?: return
                if(!queue.eligible(claim.id)) { queue.finish(claim,EmailOutcome(EmailResult.FAILED,"RECIPIENT_CHANGED"));return@repeat }
                val result=try { gateway.send(claim) } catch(e:Exception) { EmailOutcome(EmailResult.UNKNOWN,"SMTP_OUTCOME_UNKNOWN") }
                queue.finish(claim,result)
            }
        } catch(e:Exception) { logger.warn("No se pudo completar el procesamiento de correo transaccional.") }
    }
}
