package com.trackit.api.auth

import com.nimbusds.jose.jwk.source.ImmutableSecret
import com.nimbusds.jose.proc.SecurityContext
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.jose.jws.MacAlgorithm
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.jwt.JwtIssuerValidator
import org.springframework.security.oauth2.jwt.JwtTimestampValidator
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder
import java.time.Clock
import java.time.Duration
import java.util.Base64
import javax.crypto.spec.SecretKeySpec

@Configuration
@EnableMethodSecurity
@EnableConfigurationProperties(AuthProperties::class)
class JwtConfiguration {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean
    fun passwordEncoder(): PasswordEncoder = BCryptPasswordEncoder(12)

    @Bean
    fun jwtKey(properties: AuthProperties): SecretKeySpec {
        val bytes = runCatching { Base64.getDecoder().decode(properties.secretBase64) }.getOrNull()
        require(bytes != null && bytes.size >= 32) { "JWT_SECRET_BASE64 debe contener al menos 32 bytes aleatorios codificados en Base64." }
        return SecretKeySpec(bytes, "HmacSHA256")
    }

    @Bean
    fun jwtEncoder(key: SecretKeySpec): JwtEncoder = NimbusJwtEncoder(ImmutableSecret<SecurityContext>(key))

    @Bean
    fun jwtDecoder(key: SecretKeySpec, properties: AuthProperties, clock: Clock): JwtDecoder {
        val decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build()
        val timestamps = JwtTimestampValidator(Duration.ZERO)
        timestamps.setClock(clock)
        val requiredClaims = OAuth2TokenValidator<Jwt> { jwt ->
            val issuedAt = jwt.issuedAt
            if (jwt.audience.orEmpty().contains(properties.audience) && jwt.expiresAt != null && issuedAt != null &&
                !issuedAt.isAfter(clock.instant()) && jwt.subject != null && jwt.getClaimAsString("sid") != null) {
                OAuth2TokenValidatorResult.success()
            } else OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_token", "Token inválido.", null))
        }
        decoder.setJwtValidator(DelegatingOAuth2TokenValidator(timestamps, JwtIssuerValidator(properties.issuer), requiredClaims))
        return decoder
    }
}
