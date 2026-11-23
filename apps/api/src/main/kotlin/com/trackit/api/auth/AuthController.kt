package com.trackit.api.auth

import com.trackit.api.exception.unauthorized
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.Locale

@RestController
@RequestMapping("/api/v1/auth")
class AuthController(private val service: AuthService, private val transport: AuthTransport, private val throttle: LoginThrottle, private val limits: com.trackit.api.security.RateLimits, private val recovery: PasswordRecoveryService) {
    @PostMapping("/login", consumes = ["application/json"])
    fun login(@Valid @RequestBody input: LoginInput, request: HttpServletRequest, response: HttpServletResponse): TokenResponse {
        transport.checkLogin(input.clientType, request)
        throttle.check(input.email.trim().lowercase(Locale.ROOT), request.remoteAddr)
        val issued = service.login(input)
        transport.write(issued, response)
        return issued.response
    }

    @PostMapping("/refresh")
    fun refresh(@Valid @RequestBody(required = false) input: RefreshInput?, request: HttpServletRequest, response: HttpServletResponse): TokenResponse {
        val context = transport.read(request, input)
        limits.refresh(context.token, request.remoteAddr)
        val issued = service.refresh(context.token, context.clientType)
        if (issued == null) {
            if (context.clientType == ClientType.WEB) transport.clear(response)
            throw unauthorized()
        }
        transport.write(issued, response)
        return issued.response
    }

    @PostMapping("/password-reset/confirm", consumes = ["application/json"])
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun confirmReset(@Valid @RequestBody input: CompletePasswordResetInput, request: HttpServletRequest, response: HttpServletResponse) {
        transport.checkLogin(ClientType.WEB, request)
        limits.check(listOf(com.trackit.api.security.RateBudget("reset-confirm-ip:${request.remoteAddr}", 20, 300)))
        recovery.complete(input)
        transport.clear(response)
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun logout(@Valid @RequestBody(required = false) input: RefreshInput?, request: HttpServletRequest, response: HttpServletResponse) {
        val context = transport.read(request, input)
        service.logout(context.token, context.clientType)
        if (context.clientType == ClientType.WEB) transport.clear(response)
    }
}
