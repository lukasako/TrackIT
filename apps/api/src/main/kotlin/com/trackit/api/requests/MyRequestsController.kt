package com.trackit.api.requests

import com.trackit.api.identity.PageResponse
import io.swagger.v3.oas.annotations.security.SecurityRequirement
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Size
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.*
import java.util.UUID

@RestController
@RequestMapping("/api/v1/me/requests")
@SecurityRequirement(name = "bearerAuth")
class MyRequestsController(private val service: RequestService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(required = false) type: RequestType?,
        @RequestParam(required = false) status: RequestStatus?,
        @RequestParam(required = false) priority: RequestPriority?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<RequestSummaryResponse> =
        service.list(UUID.fromString(jwt.subject), true, q, type, status, null, null, priority, page, size, "createdAt", "desc")

    @PostMapping(consumes = ["application/json"])
    fun create(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody input: CreateRequestInput): org.springframework.http.ResponseEntity<RequestDetailResponse> {
        val result = service.create(UUID.fromString(jwt.subject), input, ownAssets = true)
        return org.springframework.http.ResponseEntity.created(java.net.URI.create("/api/v1/me/requests/${result.id}")).body(result)
    }

    @GetMapping("/item-categories")
    fun categories(@AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<RequestCategoryResponse> =
        service.itemCategories(UUID.fromString(jwt.subject), q, page, size)

    @GetMapping("/{id}")
    fun detail(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): RequestDetailResponse = service.detail(UUID.fromString(jwt.subject), id, true)

    @GetMapping("/{id}/comments")
    fun comments(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<RequestCommentResponse> = service.comments(UUID.fromString(jwt.subject), id, true, page, size)

    @PostMapping("/{id}/comments")
    @ResponseStatus(org.springframework.http.HttpStatus.CREATED)
    fun comment(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @Valid @RequestBody input: RequestCommentInput): RequestCommentResponse =
        service.comment(UUID.fromString(jwt.subject), id, input, true)
}
