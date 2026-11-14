package com.trackit.api.assignments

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
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.net.URI
import java.util.UUID

@RestController
@RequestMapping("/api/v1/assignments")
@SecurityRequirement(name = "bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
class AssignmentController(private val service: AssignmentService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(required = false) status: AssignmentStatus?,
        @RequestParam(required = false) assetId: UUID?,
        @RequestParam(required = false) userId: UUID?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int,
        @RequestParam(defaultValue = "assignedAt") sort: String,
        @RequestParam(defaultValue = "desc") direction: String): PageResponse<AssignmentResponse> =
        service.list(UUID.fromString(jwt.subject), q, status, assetId, userId, page, size, sort, direction)

    @GetMapping("/{id}")
    fun detail(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): AssignmentResponse = service.detail(UUID.fromString(jwt.subject), id)

    @PostMapping(consumes = ["application/json"])
    fun create(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody input: CreateAssignmentInput): ResponseEntity<AssignmentResponse> {
        val response = service.create(UUID.fromString(jwt.subject), input)
        return ResponseEntity.created(URI.create("/api/v1/assignments/${response.id}")).body(response)
    }

    @PostMapping("/batch", consumes = ["application/json"])
    fun batch(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody input: BatchAssignmentInput): ResponseEntity<CreatedAssignmentsResponse> =
        ResponseEntity.status(201).body(service.batch(UUID.fromString(jwt.subject), input))

    @PostMapping("/{id}/return", consumes = ["application/json"])
    fun returnAsset(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: ReturnAssignmentInput): AssignmentResponse =
        service.returnAsset(UUID.fromString(jwt.subject), id, input)

    @PostMapping("/{id}/reassign", consumes = ["application/json"])
    fun reassign(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: ReassignAssetInput): ReassignmentResponse =
        service.reassign(UUID.fromString(jwt.subject), id, input)
}
