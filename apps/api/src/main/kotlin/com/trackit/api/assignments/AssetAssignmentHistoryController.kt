package com.trackit.api.assignments

import com.trackit.api.identity.PageResponse
import io.swagger.v3.oas.annotations.security.SecurityRequirement
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

@RestController
@RequestMapping("/api/v1/assets/{assetId}/assignments")
@SecurityRequirement(name = "bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
class AssetAssignmentHistoryController(private val service: AssignmentService) {
    @GetMapping
    fun history(@AuthenticationPrincipal jwt: Jwt, @PathVariable assetId: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<AssignmentResponse> =
        service.history(UUID.fromString(jwt.subject), assetId, page, size)
}
