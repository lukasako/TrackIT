package com.trackit.api.security

import com.trackit.api.exception.ApiError
import com.trackit.api.exception.ApiFailure
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.web.filter.OncePerRequestFilter
import tools.jackson.databind.ObjectMapper
import java.util.UUID

class BusinessRateLimitFilter(private val limits: RateLimits, private val events: SecurityEvents, private val mapper: ObjectMapper): OncePerRequestFilter() {
    override fun doFilterInternal(request: HttpServletRequest, response: HttpServletResponse, chain: FilterChain) {
        val id = runCatching { UUID.fromString(SecurityContextHolder.getContext().authentication?.name) }.getOrNull()
        if (id != null) {
            try { limits.business(id, request.method, request.servletPath.removeSuffix("/")) }
            catch (failure: Exception) {
                val status = if (failure is ApiFailure) failure.status else 503
                if (status == 503) events.record("RATE_LIMIT_UNAVAILABLE", id)
                response.status = status; response.contentType = "application/json"; response.characterEncoding = "UTF-8"
                response.setHeader("Cache-Control", "no-store"); response.setHeader("Retry-After", "300")
                response.outputStream.write(mapper.writeValueAsBytes(ApiError(if (status == 429) "RATE_LIMITED" else "SECURITY_UNAVAILABLE", if (status == 429) "Demasiadas operaciones. Esperá unos minutos." else "No se pudo verificar el límite de seguridad. Intentá más tarde.")))
                return
            }
        }
        chain.doFilter(request, response)
    }
}
