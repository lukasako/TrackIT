package com.trackit.api.inventory

import io.swagger.v3.oas.annotations.security.SecurityRequirement
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.*
import java.net.URI
import java.util.UUID

@RestController
@RequestMapping("/api/v1/assets/{assetId}/references")
@SecurityRequirement(name="bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT')")
class AssetReferenceController(private val service:AssetReferenceService) {
    @GetMapping fun list(@AuthenticationPrincipal jwt:Jwt,@PathVariable assetId:UUID,@RequestParam(defaultValue="0") @Min(0) page:Int,
        @RequestParam(defaultValue="20") @Min(1) @Max(100) size:Int)=ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(UUID.fromString(jwt.subject),assetId,page,size))
    @GetMapping("/{id}") fun detail(@AuthenticationPrincipal jwt:Jwt,@PathVariable assetId:UUID,@PathVariable id:UUID)=ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.detail(UUID.fromString(jwt.subject),assetId,id))
    @PostMapping(consumes=["application/json"])
    fun create(@AuthenticationPrincipal jwt:Jwt,@PathVariable assetId:UUID,@Valid @RequestBody input:AssetReferenceInput):ResponseEntity<AssetReferenceResponse> {
        val result=service.create(UUID.fromString(jwt.subject),assetId,input)
        return ResponseEntity.created(URI.create("/api/v1/assets/$assetId/references/${result.id}")).cacheControl(CacheControl.noStore()).body(result)
    }
    @PutMapping("/{id}",consumes=["application/json"])
    fun update(@AuthenticationPrincipal jwt:Jwt,@PathVariable assetId:UUID,@PathVariable id:UUID,@Valid @RequestBody input:AssetReferenceInput)=ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.update(UUID.fromString(jwt.subject),assetId,id,input))
}
