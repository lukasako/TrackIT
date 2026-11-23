package com.trackit.api.identity

import io.swagger.v3.oas.annotations.security.SecurityRequirement
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Size
import org.springframework.http.ResponseEntity
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.net.URI
import java.util.UUID

@RestController
@RequestMapping("/api/v1/users")
@SecurityRequirement(name = "bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR', 'MANAGER')")
class UserController(private val service: UserManagementService, private val recovery: com.trackit.api.auth.PasswordRecoveryService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(required = false) status: UserStatus?,
        @RequestParam(required = false) role: RoleName?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int,
        @RequestParam(defaultValue = "fullName") sort: String,
        @RequestParam(defaultValue = "asc") direction: String): PageResponse<UserResponse> =
        service.list(UUID.fromString(jwt.subject), q, status, role, page, size, sort, direction)

    @GetMapping("/{id}")
    fun detail(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): UserResponse = service.detail(UUID.fromString(jwt.subject), id)

    @GetMapping("/{id}/history")
    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    fun history(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<UserHistoryResponse> =
        service.history(UUID.fromString(jwt.subject), id, page, size)

    @PostMapping(consumes = ["application/json"])
    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR')")
    fun create(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody input: CreateUserInput): ResponseEntity<UserResponse> {
        val response = service.create(UUID.fromString(jwt.subject), input)
        return ResponseEntity.created(URI.create("/api/v1/users/${response.id}")).body(response)
    }

    @PutMapping("/{id}", consumes = ["application/json"])
    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR')")
    fun update(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: UpdateUserInput): UserResponse =
        service.update(UUID.fromString(jwt.subject), id, input)

    @GetMapping("/{id}/inactivation-preview")
    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR')")
    fun inactivationPreview(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): UserInactivationPreview =
        service.inactivationPreview(UUID.fromString(jwt.subject), id)

    @PutMapping("/{id}/status", consumes = ["application/json"])
    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR')")
    fun status(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: UserStatusInput): UserStatusResponse =
        service.changeStatus(UUID.fromString(jwt.subject), id, input)

    @PutMapping("/{id}/password", consumes = ["application/json"])
    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    fun resetPassword(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @Valid @RequestBody input: ResetUserPasswordInput): ResponseEntity<Void> {
        recovery.request(UUID.fromString(jwt.subject), id, input.currentPassword)
        return ResponseEntity.noContent().build()
    }

    @PutMapping("/{id}/role", consumes = ["application/json"])
    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    fun role(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: UserRoleInput): UserResponse =
        service.changeRole(UUID.fromString(jwt.subject), id, input)
}
