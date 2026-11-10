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
@RequestMapping("/api/v1/asset-categories")
@SecurityRequirement(name = "bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
class AssetCategoryController(private val service: AssetCategoryService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(required = false) active: Boolean?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<AssetCategoryResponse> =
        service.list(UUID.fromString(jwt.subject), q, active, page, size)

    @GetMapping("/{id}")
    fun detail(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): AssetCategoryResponse = service.detail(UUID.fromString(jwt.subject), id)

    @PostMapping(consumes = ["application/json"])
    fun create(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody input: AssetCategoryInput): ResponseEntity<AssetCategoryResponse> {
        val response = service.create(UUID.fromString(jwt.subject), input)
        return ResponseEntity.created(URI.create("/api/v1/asset-categories/${response.id}")).body(response)
    }

    @PutMapping("/{id}", consumes = ["application/json"])
    fun update(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: AssetCategoryInput): AssetCategoryResponse =
        service.update(UUID.fromString(jwt.subject), id, input)

    @PutMapping("/{id}/status", consumes = ["application/json"])
    fun status(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: AssetCategoryStatusInput): AssetCategoryResponse =
        service.status(UUID.fromString(jwt.subject), id, input)

    @GetMapping("/{id}/history")
    fun history(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<InventoryHistoryResponse> =
        service.history(UUID.fromString(jwt.subject), id, page, size)
}
