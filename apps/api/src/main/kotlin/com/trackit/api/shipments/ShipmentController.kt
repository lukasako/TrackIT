package com.trackit.api.shipments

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
@RequestMapping("/api/v1/shipments")
@SecurityRequirement(name = "bearerAuth")
class ShipmentController(private val service: ShipmentService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt,
        @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(required = false) status: ShipmentStatus?, @RequestParam(required = false) deliveryMethod: DeliveryMethod?,
        @RequestParam(required = false) direction: ShipmentDirection?, @RequestParam(required = false) purpose: ShipmentPurpose?,
        @RequestParam(required = false) recipientId: UUID?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int, @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<ShipmentSummaryResponse> =
        service.list(UUID.fromString(jwt.subject), false, q, status, deliveryMethod, direction, purpose, recipientId, page, size)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @GetMapping("/sites")
    fun sites(@AuthenticationPrincipal jwt: Jwt, @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int, @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<ShipmentLocationResponse> = service.sites(UUID.fromString(jwt.subject), q, page, size)

    @GetMapping("/{id}")
    fun detail(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): ShipmentDetailResponse = service.detail(UUID.fromString(jwt.subject), id)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PostMapping(consumes = ["application/json"])
    fun create(@AuthenticationPrincipal jwt: Jwt, @Valid @RequestBody input: CreateShipmentInput): ResponseEntity<ShipmentDetailResponse> {
        val result = service.create(UUID.fromString(jwt.subject), input)
        return ResponseEntity.created(URI.create("/api/v1/shipments/${result.id}")).body(result)
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PutMapping("/{id}", consumes = ["application/json"])
    fun update(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: UpdateShipmentInput): ShipmentDetailResponse = service.update(UUID.fromString(jwt.subject), id, input)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PutMapping("/{id}/status", consumes = ["application/json"])
    fun state(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: ShipmentStateInput): ShipmentDetailResponse = service.state(UUID.fromString(jwt.subject), id, input)

    @GetMapping("/{id}/receipts")
    fun receipts(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int, @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<ShipmentReceiptResponse> = service.receiptList(UUID.fromString(jwt.subject), id, false, page, size)

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @PostMapping("/{id}/receipts", consumes = ["application/json"])
    fun receive(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID, @Valid @RequestBody input: CreateReceiptInput): ResponseEntity<ShipmentReceiptResponse> {
        val result = service.receive(UUID.fromString(jwt.subject), id, input)
        return ResponseEntity.created(URI.create("/api/v1/shipments/$id/receipts")).body(result)
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT')")
    @GetMapping("/{id}/history")
    fun history(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int, @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<InventoryHistoryResponse> = service.history(UUID.fromString(jwt.subject), id, page, size)
}

@RestController
@RequestMapping("/api/v1/me/shipments")
@SecurityRequirement(name = "bearerAuth")
class MyShipmentsController(private val service: ShipmentService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt, @RequestParam(required = false) @Size(max = 160) q: String?,
        @RequestParam(required = false) status: ShipmentStatus?,
        @RequestParam(defaultValue = "0") @Min(0) page: Int, @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<ShipmentSummaryResponse> =
        service.list(UUID.fromString(jwt.subject), true, q, status, null, null, null, null, page, size)
    @GetMapping("/{id}")
    fun detail(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID): ShipmentDetailResponse = service.detail(UUID.fromString(jwt.subject), id, true)
    @GetMapping("/{id}/receipts")
    fun receipts(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int, @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<ShipmentReceiptResponse> = service.receiptList(UUID.fromString(jwt.subject), id, true, page, size)
}

@RestController
@RequestMapping("/api/v1/employee-lifecycles/{id}/shipments")
@SecurityRequirement(name = "bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR', 'MANAGER')")
class LifecycleShipmentsController(private val service: ShipmentService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt: Jwt, @PathVariable id: UUID,
        @RequestParam(defaultValue = "0") @Min(0) page: Int, @RequestParam(defaultValue = "20") @Min(1) @Max(100) size: Int): PageResponse<ShipmentSummaryResponse> = service.forLifecycle(UUID.fromString(jwt.subject), id, page, size)
}
