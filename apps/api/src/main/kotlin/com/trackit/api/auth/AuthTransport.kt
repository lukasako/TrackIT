package com.trackit.api.auth

import com.trackit.api.exception.ApiFailure
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseCookie
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration

@Component
class AuthTransport(private val properties: AuthProperties, private val clock: Clock) {
    class RefreshContext(val token: String, val clientType: ClientType)

    fun checkLogin(clientType: ClientType, request: HttpServletRequest) {
        if (clientType == ClientType.WEB) requireWebRequest(request)
    }

    fun read(request: HttpServletRequest, input: RefreshInput?): RefreshContext {
        val cookies = request.cookies?.filter { it.name == COOKIE_NAME }.orEmpty()
        if (cookies.size > 1 || (cookies.isNotEmpty() && input?.refreshToken != null)) {
            throw ApiFailure(400, "INVALID_TRANSPORT", "Usá un único mecanismo de renovación.")
        }
        if (cookies.isNotEmpty()) {
            requireWebRequest(request)
            return RefreshContext(cookies.single().value, ClientType.WEB)
        }
        if (input?.refreshToken == null && request.getHeader("Origin") != null) {
            requireWebRequest(request)
            return RefreshContext("", ClientType.WEB)
        }
        return RefreshContext(input?.refreshToken ?: "", ClientType.MOBILE)
    }

    fun write(issued: IssuedTokens, response: HttpServletResponse) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store")
        if (issued.clientType == ClientType.WEB) {
            val seconds = maxOf(0L, Duration.between(clock.instant(), issued.sessionExpiresAt).seconds)
            response.addHeader(HttpHeaders.SET_COOKIE, cookie(issued.rawRefreshToken, seconds).toString())
        }
    }

    fun clear(response: HttpServletResponse) {
        response.addHeader(HttpHeaders.SET_COOKIE, cookie("", 0).toString())
    }

    private fun requireWebRequest(request: HttpServletRequest) {
        if (request.getHeader("Origin") !in properties.allowedOrigins || request.getHeader("X-Trackit-CSRF") != "1") {
            throw ApiFailure(403, "CSRF_REJECTED", "Origen o protección de la solicitud inválidos.")
        }
    }

    private fun cookie(value: String, seconds: Long): ResponseCookie = ResponseCookie.from(COOKIE_NAME, value)
        .httpOnly(true).secure(properties.cookieSecure).sameSite("Strict").path("/api/v1/auth")
        .maxAge(seconds).build()

    companion object {
        const val COOKIE_NAME = "trackit_refresh"
    }
}
