package com.trackit.api.notifications

import com.trackit.api.inventory.RenewalResponse
import io.swagger.v3.oas.annotations.security.SecurityRequirement
import jakarta.validation.Valid
import jakarta.validation.constraints.*
import org.springframework.http.ResponseEntity
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.*
import java.net.URI
import java.time.LocalDate
import java.util.UUID

class ReadNotificationInput(@field:NotNull val read:Boolean?)
class AcknowledgeAlertInput(@field:NotNull val acknowledged:Boolean?)
class RegisterDeviceInput(val platform:DevicePlatform,@field:NotBlank @field:Size(min=20,max=4096) val token:String)
class RenewalInput(val dueDate:LocalDate,@field:Size(max=1000) val notes:String?=null)
class MinimumStockInput(@field:NotNull @field:Min(0) @field:Max(100000) val minimumStock:Int?)

@RestController
@RequestMapping("/api/v1/me/notifications")
@SecurityRequirement(name="bearerAuth")
class NotificationController(private val service:NotificationService) {
    @GetMapping
    fun list(@AuthenticationPrincipal jwt:Jwt,@RequestParam(defaultValue="ALL") filter:NotificationFilter,
        @RequestParam(required=false) type:NotificationType?,@RequestParam(required=false) @Size(max=160) q:String?,
        @RequestParam(defaultValue="0") @Min(0) page:Int,@RequestParam(defaultValue="20") @Min(1) @Max(100) size:Int)=service.list(UUID.fromString(jwt.subject),filter,type,q,page,size)
    @GetMapping("/unread-count") fun unread(@AuthenticationPrincipal jwt:Jwt)=service.unread(UUID.fromString(jwt.subject))
    @GetMapping("/{id}") fun detail(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID)=service.detail(UUID.fromString(jwt.subject),id)
    @PutMapping("/{id}/read",consumes=["application/json"])
    fun read(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID,@Valid @RequestBody input:ReadNotificationInput)=service.mark(UUID.fromString(jwt.subject),id,requireNotNull(input.read))
    @PostMapping("/read-all") fun readAll(@AuthenticationPrincipal jwt:Jwt)=service.markAll(UUID.fromString(jwt.subject))
}

@RestController
@RequestMapping("/api/v1/me/devices")
@SecurityRequirement(name="bearerAuth")
class DeviceController(private val service:DeviceService) {
    @GetMapping fun list(@AuthenticationPrincipal jwt:Jwt)=service.list(UUID.fromString(jwt.subject),UUID.fromString(jwt.getClaimAsString("sid")))
    @PutMapping("/{installationId}",consumes=["application/json"])
    fun register(@AuthenticationPrincipal jwt:Jwt,@PathVariable installationId:UUID,@Valid @RequestBody input:RegisterDeviceInput)=service.register(UUID.fromString(jwt.subject),UUID.fromString(jwt.getClaimAsString("sid")),installationId,input.platform,input.token)
    @DeleteMapping("/{id}") fun disable(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID):ResponseEntity<Void> {
        service.disable(UUID.fromString(jwt.subject),UUID.fromString(jwt.getClaimAsString("sid")),id)
        return ResponseEntity.noContent().build()
    }
}

@RestController
@RequestMapping("/api/v1/alerts")
@SecurityRequirement(name="bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT','HR','MANAGER')")
class AlertController(private val service:AlertService) {
    @GetMapping fun list(@AuthenticationPrincipal jwt:Jwt,@RequestParam(defaultValue="ACTIVE") state:AlertState,
        @RequestParam(required=false) severity:AlertSeverity?,@RequestParam(required=false) acknowledged:Boolean?,
        @RequestParam(defaultValue="0") @Min(0) page:Int,@RequestParam(defaultValue="20") @Min(1) @Max(100) size:Int)=service.list(UUID.fromString(jwt.subject),state,severity,acknowledged,page,size)
    @GetMapping("/{id}") fun detail(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID)=service.detail(UUID.fromString(jwt.subject),id)
    @PutMapping("/{id}/acknowledgement",consumes=["application/json"])
    fun acknowledge(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID,@Valid @RequestBody input:AcknowledgeAlertInput)=service.acknowledge(UUID.fromString(jwt.subject),id,requireNotNull(input.acknowledged))
}

@RestController
@RequestMapping("/api/v1/assets/{assetId}/renewals")
@SecurityRequirement(name="bearerAuth")
class RenewalController(private val service:RenewalService) {
    @GetMapping fun list(@AuthenticationPrincipal jwt:Jwt,@PathVariable assetId:UUID,@RequestParam(defaultValue="0") @Min(0) page:Int,
        @RequestParam(defaultValue="20") @Min(1) @Max(100) size:Int)=service.list(UUID.fromString(jwt.subject),assetId,page,size)
    @PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT')")
    @PostMapping(consumes=["application/json"])
    fun create(@AuthenticationPrincipal jwt:Jwt,@PathVariable assetId:UUID,@Valid @RequestBody input:RenewalInput):ResponseEntity<RenewalResponse> {
        val result=service.create(UUID.fromString(jwt.subject),assetId,input.dueDate,input.notes)
        return ResponseEntity.created(URI.create("/api/v1/assets/$assetId/renewals")).body(result)
    }
    @PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT')")
    @PutMapping("/{id}",consumes=["application/json"])
    fun update(@AuthenticationPrincipal jwt:Jwt,@PathVariable assetId:UUID,@PathVariable id:UUID,@Valid @RequestBody input:RenewalInput)=service.update(UUID.fromString(jwt.subject),assetId,id,input.dueDate,input.notes)
    @PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT')")
    @PostMapping("/{id}/cancel") fun cancel(@AuthenticationPrincipal jwt:Jwt,@PathVariable assetId:UUID,@PathVariable id:UUID)=service.cancel(UUID.fromString(jwt.subject),assetId,id)
    @PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT')")
    @PostMapping("/{id}/complete") fun complete(@AuthenticationPrincipal jwt:Jwt,@PathVariable assetId:UUID,@PathVariable id:UUID)=service.complete(UUID.fromString(jwt.subject),assetId,id)
}

@RestController
@RequestMapping("/api/v1/asset-categories/{id}/minimum-stock")
@SecurityRequirement(name="bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT')")
class MinimumStockController(private val service:RenewalService) {
    @PutMapping(consumes=["application/json"])
    fun update(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID,@Valid @RequestBody input:MinimumStockInput)=service.stock(UUID.fromString(jwt.subject),id,requireNotNull(input.minimumStock))
}
