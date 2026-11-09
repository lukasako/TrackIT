package com.trackit.api.auth

import io.swagger.v3.oas.annotations.security.SecurityRequirement
import jakarta.servlet.http.HttpServletResponse
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

@RestController
@SecurityRequirement(name = "bearerAuth")
@RequestMapping("/api/v1/me")
class MeController(private val service: AuthService, private val transport: AuthTransport) {
    @GetMapping
    fun profile(@AuthenticationPrincipal jwt: Jwt): ProfileResponse = service.profile(UUID.fromString(jwt.subject))

    @GetMapping("/sessions")
    fun sessions(@AuthenticationPrincipal jwt: Jwt): List<SessionResponse> = service.listSessions(UUID.fromString(jwt.subject))

    @DeleteMapping("/sessions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun revoke(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID) = service.revokeSession(UUID.fromString(jwt.subject), id)

    @PutMapping("/password", consumes = ["application/json"])
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun password(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody input: PasswordInput, response: HttpServletResponse) {
        service.changePassword(UUID.fromString(jwt.subject), input)
        transport.clear(response)
    }
}
