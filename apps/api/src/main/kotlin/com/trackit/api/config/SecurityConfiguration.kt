package com.trackit.api.config

import com.trackit.api.auth.AuthProperties
import com.trackit.api.auth.SessionAuthentication
import com.trackit.api.exception.writeSecurityError
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpMethod
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.http.SessionCreationPolicy
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver
import org.springframework.security.web.SecurityFilterChain
import org.springframework.web.cors.CorsConfiguration
import org.springframework.web.cors.UrlBasedCorsConfigurationSource
import tools.jackson.databind.ObjectMapper

@Configuration
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
class SecurityConfiguration {
    @Bean
    fun securityFilterChain(http: HttpSecurity, sessions: SessionAuthentication, mapper: ObjectMapper, limits: com.trackit.api.security.RateLimits, events: com.trackit.api.security.SecurityEvents): SecurityFilterChain {
        val resolver = DefaultBearerTokenResolver()
        val publicAuth = setOf("/api/v1/auth/login", "/api/v1/auth/refresh", "/api/v1/auth/logout", "/api/v1/auth/password-reset/confirm")
        http
            .addFilterAfter(com.trackit.api.security.BusinessRateLimitFilter(limits, events, mapper), org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter::class.java)
            .cors { }
            .csrf { it.disable() }
            .authorizeHttpRequests { authorization ->
                authorization
                    .dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ERROR).permitAll()
                    .requestMatchers(HttpMethod.GET, "/actuator/health", "/actuator/health/liveness", "/actuator/health/readiness").permitAll()
                    .requestMatchers(HttpMethod.POST, *publicAuth.toTypedArray()).permitAll()
                    .requestMatchers("/api/v1/openapi", "/api/v1/openapi/**").hasAnyRole("ADMIN", "IT_SUPPORT")
                    .requestMatchers("/api/v1/me", "/api/v1/me/**", "/api/v1/roles", "/api/v1/users", "/api/v1/users/**",
                        "/api/v1/asset-imports/**",
                        "/api/v1/map/**", "/api/v1/reports/**", "/api/v1/dashboard",
                        "/api/v1/alerts", "/api/v1/alerts/**",
                        "/api/v1/shipments", "/api/v1/shipments/**",
                        "/api/v1/requests", "/api/v1/requests/**",
                        "/api/v1/employee-lifecycles", "/api/v1/employee-lifecycles/**",
                        "/api/v1/assignments", "/api/v1/assignments/**",
                        "/api/v1/assets", "/api/v1/assets/**", "/api/v1/asset-categories", "/api/v1/asset-categories/**").authenticated()
                    .anyRequest().denyAll()
            }
            .oauth2ResourceServer { oauth ->
                oauth.bearerTokenResolver { request ->
                    if (request.method == "POST" && request.servletPath in publicAuth) null else resolver.resolve(request)
                }
                oauth.jwt { it.jwtAuthenticationConverter(sessions) }
                oauth.authenticationEntryPoint { _, response, _ -> run { events.record("AUTHENTICATION_DENIED"); writeSecurityError(response, mapper, 401) } }
                oauth.accessDeniedHandler { _, response, _ -> run { events.record("AUTHORIZATION_DENIED"); writeSecurityError(response, mapper, 403) } }
            }
            .exceptionHandling { exceptions ->
                exceptions.authenticationEntryPoint { _, response, _ -> run { events.record("AUTHENTICATION_DENIED"); writeSecurityError(response, mapper, 401) } }
                exceptions.accessDeniedHandler { _, response, _ -> run { events.record("AUTHORIZATION_DENIED"); writeSecurityError(response, mapper, 403) } }
            }
            .sessionManagement { it.sessionCreationPolicy(SessionCreationPolicy.STATELESS) }
            .formLogin { it.disable() }
            .httpBasic { it.disable() }
            .requestCache { it.disable() }
        return http.build()
    }

    @Bean
    fun corsConfigurationSource(properties: AuthProperties): UrlBasedCorsConfigurationSource {
        val configuration = CorsConfiguration()
        configuration.allowedOrigins = properties.allowedOrigins
        configuration.allowedMethods = listOf("GET", "POST", "PUT", "DELETE", "OPTIONS")
        configuration.allowedHeaders = listOf("Content-Type", "Authorization", "X-Trackit-CSRF")
        configuration.allowCredentials = true
        return UrlBasedCorsConfigurationSource().apply { registerCorsConfiguration("/**", configuration) }
    }
}
