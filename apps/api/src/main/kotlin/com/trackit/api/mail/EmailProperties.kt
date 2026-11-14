package com.trackit.api.mail

import jakarta.annotation.PostConstruct
import jakarta.mail.internet.InternetAddress
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.stereotype.Component
import java.net.URI
import java.time.Instant

@Component
@ConfigurationProperties("trackit.mail")
class EmailProperties {
    var enabled=false
    var host="smtp.envialosimple.email"
    var port=587
    var username=""
    var passwordFile=""
    var from=""
    var webOrigin=""
    var monthlyLimit=1000
    var hourlyLimit=100
    var stopAt:Instant?=null
    @PostConstruct fun validate() {
        require(monthlyLimit in 1..1000000 && hourlyLimit in 1..1000000) { "Los límites de correo deben ser positivos y acotados." }
        if(!enabled) return
        require(host.matches(Regex("[A-Za-z0-9.-]+")) && port in 1..65535) { "Configurar host y puerto SMTP válidos." }
        require(username.isNotBlank() && username.none { it.isISOControl() } && passwordFile.isNotBlank()) { "Configurar usuario y archivo de contraseña SMTP." }
        require(runCatching { InternetAddress(from,true).also { it.validate() }.address==from && from.contains('@') && from.none { it.isWhitespace() || it.isISOControl() } }.getOrDefault(false)) { "Configurar un remitente SMTP válido." }
        require(runCatching { URI(webOrigin).let { it.scheme=="https" && !it.host.isNullOrBlank() && it.rawUserInfo==null && it.rawQuery==null && it.rawFragment==null && it.path.isNullOrEmpty() && it.port in setOf(-1,443) } }.getOrDefault(false)) { "Configurar el origen HTTPS de la web sin rutas ni credenciales." }
    }
}
