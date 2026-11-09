package com.trackit.api.inventory

import com.trackit.api.identity.PageResponse
import io.swagger.v3.oas.annotations.security.SecurityRequirement
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Size
import org.springframework.http.ResponseEntity
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.*
import java.net.URI
import java.util.UUID

@RestController
@RequestMapping("/api/v1/assets")
@SecurityRequirement(name = "bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR', 'MANAGER')")
class AssetController(private val service: AssetService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(required = false) categoryId: UUID?,
        @RequestParam(required = false) status: AssetStatus?,
        @RequestParam(required = false) condition: AssetCondition?,
        @RequestParam(required = false) assigned: Boolean?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int,
        @RequestParam(defaultValue = "code") sort: String,
        @RequestParam(defaultValue = "asc") direction: String): PageResponse<AssetResponse> =
        service.list(UUID.fromString(jwt.subject), q, categoryId, status, condition, assigned, page, size, sort, direction)

    @GetMapping("/{id}")
    fun detail(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): AssetResponse = service.detail(UUID.fromString(jwt.subject), id)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PostMapping(consumes = ["application/json"])
    fun create(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody input: AssetInput): ResponseEntity<AssetResponse> {
        val response = service.create(UUID.fromString(jwt.subject), input)
        return ResponseEntity.created(URI.create("/api/v1/assets/${response.id}")).body(response)
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PutMapping("/{id}", consumes = ["application/json"])
    fun update(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: AssetInput): AssetResponse =
        service.update(UUID.fromString(jwt.subject), id, input)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PutMapping("/{id}/state", consumes = ["application/json"])
    fun state(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: AssetStateInput): AssetResponse =
        service.state(UUID.fromString(jwt.subject), id, input)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @GetMapping("/{id}/history")
    fun history(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<InventoryHistoryResponse> =
        service.history(UUID.fromString(jwt.subject), id, page, size)
}
