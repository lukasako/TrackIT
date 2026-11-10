package com.trackit.api.auth

import org.springframework.boot.context.properties.ConfigurationProperties
import java.net.URI
import java.time.Duration

@ConfigurationProperties("trackit.auth")
class AuthProperties(
    val secretBase64: String,
    val issuer: String = "trackit-api",
    val audience: String = "trackit-clients",
    val accessTtl: Duration = Duration.ofMinutes(15),
    val refreshTtl: Duration = Duration.ofDays(7),
    val allowedOrigins: List<String> = emptyList(),
    val cookieSecure: Boolean = true
) {
    init {
        require(issuer.isNotBlank() && audience.isNotBlank()) { "Configurar emisor y audiencia JWT." }
        require(accessTtl >= Duration.ofSeconds(30) && accessTtl <= Duration.ofHours(1)) { "TTL de acceso fuera de rango." }
        require(refreshTtl > accessTtl && refreshTtl <= Duration.ofDays(30)) { "TTL de renovación fuera de rango." }
        require(allowedOrigins.all { origin ->
            val uri = runCatching { URI(origin) }.getOrNull()
            uri != null && uri.scheme in listOf("http", "https") && uri.host != null && uri.userInfo == null &&
                uri.rawQuery == null && uri.rawFragment == null && uri.rawPath.isNullOrEmpty()
        }) { "Configurar orígenes CORS explícitos, sin rutas ni comodines." }
    }
}
