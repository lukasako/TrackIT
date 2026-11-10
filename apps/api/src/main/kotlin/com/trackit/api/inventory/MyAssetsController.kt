package com.trackit.api.inventory

import com.trackit.api.identity.PageResponse
import io.swagger.v3.oas.annotations.security.SecurityRequirement
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.*
import java.util.UUID

@RestController
@RequestMapping("/api/v1/me/assets")
@SecurityRequirement(name = "bearerAuth")
class MyAssetsController(private val service: AssetService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<PersonalAssetResponse> = service.mine(UUID.fromString(jwt.subject), page, size)

    @GetMapping("/{id}")
    fun detail(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): PersonalAssetResponse = service.mineDetail(UUID.fromString(jwt.subject), id)
}
