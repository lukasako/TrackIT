package com.trackit.api

import com.trackit.api.mail.*
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.eclipse.angus.mail.smtp.SMTPSendFailedException
import java.nio.file.Path
import java.nio.file.Files
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.ServerSocket
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class SmtpEmailGatewayTest {
    @TempDir lateinit var directory:Path
    @Test fun `SMTP enforces STARTTLS certificate verification timeouts and no debug`() {
        val secret=directory.resolve("password");Files.writeString(secret,"test-only-password")
        val settings=EmailProperties().apply { host="smtp.example.invalid";username="test";passwordFile=secret.toString() }
        val sender=SmtpEmailGateway.createSender(settings)
        assertThat(sender.javaMailProperties.getProperty("mail.smtp.starttls.required")).isEqualTo("true")
        assertThat(sender.javaMailProperties.getProperty("mail.smtp.ssl.checkserveridentity")).isEqualTo("true")
        assertThat(sender.javaMailProperties.getProperty("mail.debug")).isEqualTo("false")
        assertThat(sender.javaMailProperties.getProperty("mail.smtp.timeout")).isEqualTo("10000")
    }
    @Test fun `definite rejections retry but ambiguous timeouts never do`() {
        assertThat(SmtpEmailGateway.classify(SMTPSendFailedException("DATA",451,"temporary",null,null,null,null)).result).isEqualTo(EmailResult.RETRY)
        assertThat(SmtpEmailGateway.classify(SMTPSendFailedException("DATA",550,"recipient",null,null,null,null)).result).isEqualTo(EmailResult.FAILED)
        assertThat(SmtpEmailGateway.classify(ConnectException("private" )).code).isEqualTo("SMTP_UNREACHABLE")
        assertThat(SmtpEmailGateway.classify(SocketTimeoutException("private" )).result).isEqualTo(EmailResult.UNKNOWN)
    }
    @Test fun `server without STARTTLS never receives authentication or message data`() {
        val secret=directory.resolve("password");Files.writeString(secret,"test-only-password")
        ServerSocket(0,1,java.net.InetAddress.getLoopbackAddress()).use { server ->
            server.soTimeout=5000
            val executor=Executors.newSingleThreadExecutor()
            try {
                val commands=executor.submit<List<String>> {
                    server.accept().use { connection ->
                        connection.soTimeout=5000
                        val input=connection.getInputStream().bufferedReader()
                        val output=connection.getOutputStream().bufferedWriter()
                        val received=mutableListOf<String>()
                        output.write("220 local test\r\n");output.flush()
                        while(true) {
                            val line=input.readLine() ?: break
                            received.add(line)
                            if(line.startsWith("EHLO")) output.write("250 local test\r\n")
                            else if(line=="QUIT") { output.write("221 bye\r\n");output.flush();break }
                            else output.write("500 unsupported\r\n")
                            output.flush()
                        }
                        received
                    }
                }
                val settings=EmailProperties().apply {
                    enabled=true;host=server.inetAddress.hostAddress;port=server.localPort
                    username="test-user";passwordFile=secret.toString();from="sender@example.invalid";webOrigin="https://trackit.uno"
                }
                val result=SmtpEmailGateway(settings).send(EmailClaim(java.util.UUID.randomUUID(),java.util.UUID.randomUUID(),java.util.UUID.randomUUID(),"recipient@example.invalid",1))
                assertThat(result.result).isNotEqualTo(EmailResult.SENT)
                val received=commands.get(10,TimeUnit.SECONDS)
                assertThat(received).anyMatch { it.startsWith("EHLO") }
                assertThat(received).noneMatch { it.startsWith("AUTH") || it.startsWith("MAIL") || it=="DATA" || it.contains("test-only-password") }
            } finally { executor.shutdownNow() }
        }
    }
}
