package com.trackit.api.requests

import com.trackit.api.identity.PageResponse
import com.trackit.api.inventory.InventoryHistoryResponse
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
@RequestMapping("/api/v1/requests")
@SecurityRequirement(name = "bearerAuth")
class RequestController(private val service: RequestService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(required = false) type: RequestType?,
        @RequestParam(required = false) status: RequestStatus?,
        @RequestParam(required = false) priority: RequestPriority?,
        @RequestParam(required = false) requesterId: UUID?,
        @RequestParam(required = false) assignedToId: UUID?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int,
        @RequestParam(defaultValue = "createdAt") sort: String,
        @RequestParam(defaultValue = "desc") direction: String): PageResponse<RequestSummaryResponse> =
        service.list(UUID.fromString(jwt.subject), false, q, type, status, requesterId, assignedToId, priority, page, size, sort, direction)

    @GetMapping("/item-categories")
    fun itemCategories(@AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<RequestCategoryResponse> = service.itemCategories(UUID.fromString(jwt.subject), q, page, size)

    @GetMapping("/{id}")
    fun detail(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): RequestDetailResponse = service.detail(UUID.fromString(jwt.subject), id)

    @PostMapping(consumes = ["application/json"])
    fun create(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody input: CreateRequestInput): ResponseEntity<RequestDetailResponse> {
        val result = service.create(UUID.fromString(jwt.subject), input)
        return ResponseEntity.created(URI.create("/api/v1/requests/${result.id}")).body(result)
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PostMapping("/{id}/approval-request", consumes = ["application/json"])
    fun requestApproval(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @Valid @RequestBody input: RequestApprovalInput): RequestDetailResponse =
        service.requestApproval(UUID.fromString(jwt.subject), id, input)

    @PreAuthorize("hasRole('MANAGER')")
    @PostMapping("/{id}/decision", consumes = ["application/json"])
    fun decide(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: RequestDecisionInput): RequestDetailResponse = service.decide(UUID.fromString(jwt.subject), id, input)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PutMapping("/{id}/status", consumes = ["application/json"])
    fun state(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: RequestStateInput): RequestDetailResponse = service.state(UUID.fromString(jwt.subject), id, input)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PutMapping("/{id}/assignee", consumes = ["application/json"])
    fun assign(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: RequestAssigneeInput): RequestDetailResponse = service.assign(UUID.fromString(jwt.subject), id, input)

    @PostMapping("/{id}/cancel")
    fun cancel(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): RequestDetailResponse = service.cancel(UUID.fromString(jwt.subject), id)

    @GetMapping("/{id}/comments")
    fun comments(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<RequestCommentResponse> = service.comments(UUID.fromString(jwt.subject), id, false, page, size)

    @PostMapping("/{id}/comments", consumes = ["application/json"])
    fun comment(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: RequestCommentInput): ResponseEntity<RequestCommentResponse> {
        val result = service.comment(UUID.fromString(jwt.subject), id, input)
        return ResponseEntity.created(URI.create("/api/v1/requests/$id/comments")).body(result)
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @GetMapping("/{id}/history")
    fun history(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<InventoryHistoryResponse> = service.history(UUID.fromString(jwt.subject), id, page, size)
}
