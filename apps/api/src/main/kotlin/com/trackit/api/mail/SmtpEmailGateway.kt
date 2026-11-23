package com.trackit.api.mail

import jakarta.mail.MessagingException
import org.eclipse.angus.mail.smtp.SMTPAddressFailedException
import org.eclipse.angus.mail.smtp.SMTPSendFailedException
import org.springframework.mail.MailAuthenticationException
import org.springframework.mail.MailParseException
import org.springframework.mail.MailPreparationException
import org.springframework.mail.MailSendException
import org.springframework.mail.javamail.JavaMailSenderImpl
import org.springframework.mail.javamail.MimeMessageHelper
import org.springframework.stereotype.Component
import java.net.ConnectException
import java.net.UnknownHostException
import java.nio.file.Files
import java.nio.file.Path

interface EmailGateway { fun send(claim:EmailClaim):EmailOutcome }

@Component
class SmtpEmailGateway(private val settings:EmailProperties,private val recoveryLinks:com.trackit.api.auth.RecoveryEmailLinks?=null):EmailGateway {
    private val sender:JavaMailSenderImpl?=if(settings.enabled) createSender(settings) else null
    override fun send(claim:EmailClaim):EmailOutcome {
        val sender=sender ?: return EmailOutcome(EmailResult.FAILED,"PROVIDER_DISABLED")
        return try {
            val message=sender.createMimeMessage()
            MimeMessageHelper(message,false,"UTF-8").apply {
                setFrom(settings.from,"Track IT");setTo(claim.recipient);setSubject("Tenés novedades en Track IT")
                if(claim.passwordResetId!=null) {
                    setSubject("Restablecé tu contraseña de Track IT")
                    setText("Se solicitó restablecer tu contraseña de Track IT. Elegí una nueva mediante este enlace de un solo uso, válido durante 30 minutos:\n\n${requireNotNull(recoveryLinks).link(claim.passwordResetId)}\n\nSi no esperabas esta solicitud, contactá a tu administrador. No compartas el enlace.",false)
                } else setText("Hay una actualización disponible en tu cuenta de Track IT.\n\nIngresá para consultar tus notificaciones:\n${settings.webOrigin}/notificaciones\n\nEl acceso requiere iniciar sesión.",false)
            }
            message.setHeader("Message-ID","<trackit-${claim.id}@${settings.from.substringAfter('@')}>")
            sender.send(message)
            EmailOutcome(EmailResult.SENT)
        } catch(failure:Exception) { classify(failure) }
    }
    companion object {
        internal fun createSender(settings:EmailProperties):JavaMailSenderImpl {
            val password=try { Files.readString(Path.of(settings.passwordFile)) } catch(e:Exception) { throw IllegalStateException("No se pudo leer el archivo de contraseña SMTP.") }
            require(password.isNotEmpty() && password.length<=8192 && password.none { it=='\n' || it=='\r' || it=='\u0000' }) { "El archivo de contraseña SMTP no tiene un formato válido." }
            return JavaMailSenderImpl().apply {
                host=settings.host;port=settings.port;username=settings.username;this.password=password;defaultEncoding="UTF-8"
                javaMailProperties.setProperty("mail.smtp.auth","true")
                javaMailProperties.setProperty("mail.smtp.starttls.enable","true")
                javaMailProperties.setProperty("mail.smtp.starttls.required","true")
                javaMailProperties.setProperty("mail.smtp.ssl.checkserveridentity","true")
                javaMailProperties.setProperty("mail.smtp.connectiontimeout","5000")
                javaMailProperties.setProperty("mail.smtp.timeout","10000")
                javaMailProperties.setProperty("mail.smtp.writetimeout","10000")
                javaMailProperties.setProperty("mail.debug","false")
            }
        }
        internal fun classify(failure:Exception):EmailOutcome {
            val pending=ArrayDeque<Throwable>();val visited=java.util.Collections.newSetFromMap(java.util.IdentityHashMap<Throwable,Boolean>());pending.add(failure)
            while(pending.isNotEmpty() && visited.size<32) {
                val error=pending.removeFirst();if(!visited.add(error)) continue
                val code=when(error) { is SMTPSendFailedException -> error.returnCode;is SMTPAddressFailedException -> error.returnCode;else -> null }
                if(code!=null) return EmailOutcome(if(code in 400..499) EmailResult.RETRY else EmailResult.FAILED,"SMTP_$code")
                if(error is MailAuthenticationException || error is MailParseException || error is MailPreparationException) return EmailOutcome(EmailResult.FAILED,"SMTP_CONFIGURATION")
                if(error is ConnectException || error is UnknownHostException) return EmailOutcome(EmailResult.RETRY,"SMTP_UNREACHABLE")
                error.cause?.let(pending::add)
                if(error is MessagingException) error.nextException?.let(pending::add)
                if(error is MailSendException) error.failedMessages.values.forEach(pending::add)
            }
            return EmailOutcome(EmailResult.UNKNOWN,"SMTP_OUTCOME_UNKNOWN")
        }
    }
}
