package com.trackit.api.lifecycle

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
@RequestMapping("/api/v1/employee-lifecycles")
@SecurityRequirement(name = "bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR', 'MANAGER')")
class LifecycleController(private val service: LifecycleService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(required = false) type: LifecycleType?,
        @RequestParam(required = false) status: LifecycleStatus?,
        @RequestParam(required = false) userId: UUID?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<LifecycleSummaryResponse> =
        service.list(UUID.fromString(jwt.subject), q, type, status, userId, page, size)

    @GetMapping("/{id}")
    fun detail(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): LifecycleDetailResponse = service.detail(UUID.fromString(jwt.subject), id)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR')")
    @PostMapping(consumes = ["application/json"])
    fun create(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody input: CreateLifecycleInput): ResponseEntity<LifecycleDetailResponse> {
        val result = service.create(UUID.fromString(jwt.subject), input)
        return ResponseEntity.created(URI.create("/api/v1/employee-lifecycles/${result.id}")).body(result)
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR')")
    @PutMapping("/{id}", consumes = ["application/json"])
    fun update(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: UpdateLifecycleInput): LifecycleDetailResponse = service.update(UUID.fromString(jwt.subject), id, input)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR')")
    @PutMapping("/{id}/requirements", consumes = ["application/json"])
    fun requirements(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: LifecycleRequirementsInput): LifecycleDetailResponse = service.setRequirements(UUID.fromString(jwt.subject), id, input)

    @PutMapping("/{id}/tasks/{taskId}", consumes = ["application/json"])
    fun task(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @PathVariable taskId: UUID, @Valid @RequestBody input: LifecycleTaskInput): LifecycleDetailResponse = service.task(UUID.fromString(jwt.subject), id, taskId, input)

    @GetMapping("/{id}/assignments")
    fun linked(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<LifecycleAssignmentResponse> = service.linked(UUID.fromString(jwt.subject), id, page, size)

    @GetMapping("/{id}/pending-assets")
    fun pending(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<LifecycleAssignmentResponse> = service.pending(UUID.fromString(jwt.subject), id, page, size)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PutMapping("/{id}/assignments/{assignmentId}")
    fun link(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @PathVariable assignmentId: UUID): LifecycleAssignmentResponse = service.link(UUID.fromString(jwt.subject), id, assignmentId)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PostMapping("/{id}/assignments/{assignmentId}/resolution", consumes = ["application/json"])
    fun resolve(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @PathVariable assignmentId: UUID,
        @Valid @RequestBody input: LifecycleResolutionInput): LifecycleDetailResponse = service.resolve(UUID.fromString(jwt.subject), id, assignmentId, input)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR')")
    @PostMapping("/{id}/complete")
    fun complete(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): LifecycleDetailResponse = service.complete(UUID.fromString(jwt.subject), id)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR')")
    @PostMapping("/{id}/cancel")
    fun cancel(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): LifecycleDetailResponse = service.cancel(UUID.fromString(jwt.subject), id)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR')")
    @PostMapping("/{id}/reactivate")
    fun reactivate(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): LifecycleDetailResponse = service.reactivate(UUID.fromString(jwt.subject), id)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @GetMapping("/{id}/history")
    fun history(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<InventoryHistoryResponse> = service.history(UUID.fromString(jwt.subject), id, page, size)
}
