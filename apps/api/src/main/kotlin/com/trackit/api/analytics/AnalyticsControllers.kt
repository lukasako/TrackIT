package com.trackit.api.analytics

import io.swagger.v3.oas.annotations.security.SecurityRequirement
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Size
import org.springframework.http.CacheControl
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.*
import java.time.LocalDate
import java.util.UUID

private fun <T:Any> privateResponse(value:T):ResponseEntity<T> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(value)

@RestController
@RequestMapping("/api/v1/map")
@SecurityRequirement(name="bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT','HR','MANAGER')")
class MapController(private val service:MapService) {
    @GetMapping("/records")
    fun records(@AuthenticationPrincipal jwt:Jwt,@RequestParam(required=false) kind:MapKind?,@RequestParam(required=false) located:Boolean?,
        @RequestParam(required=false) @Size(max=160) q:String?,@RequestParam(required=false) subjectUserId:UUID?,
        @RequestParam(defaultValue="0") @Min(0) page:Int,@RequestParam(defaultValue="20") @Min(1) @Max(100) size:Int)=privateResponse(service.list(UUID.fromString(jwt.subject),kind,located,q,subjectUserId,null,page,size))
    @GetMapping("/summary")
    fun summary(@AuthenticationPrincipal jwt:Jwt,@RequestParam(required=false) kind:MapKind?,@RequestParam(required=false) located:Boolean?,
        @RequestParam(required=false) @Size(max=160) q:String?,@RequestParam(required=false) subjectUserId:UUID?)=privateResponse(service.summary(UUID.fromString(jwt.subject),kind,located,q,subjectUserId))
    @GetMapping("/records/{kind}/{id}") fun detail(@AuthenticationPrincipal jwt:Jwt,@PathVariable kind:MapKind,@PathVariable id:UUID)=privateResponse(service.detail(UUID.fromString(jwt.subject),kind,id))
    @GetMapping("/users/{id}/assets") fun userAssets(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID,
        @RequestParam(defaultValue="0") @Min(0) page:Int,@RequestParam(defaultValue="20") @Min(1) @Max(100) size:Int)=privateResponse(service.userAssets(UUID.fromString(jwt.subject),id,page,size))
    @GetMapping("/locations") fun locations(@AuthenticationPrincipal jwt:Jwt,@RequestParam(required=false) @Size(max=160) q:String?,
        @RequestParam(required=false) located:Boolean?,@RequestParam(defaultValue="0") @Min(0) page:Int,
        @RequestParam(defaultValue="20") @Min(1) @Max(100) size:Int)=privateResponse(service.locations(UUID.fromString(jwt.subject),q,located,page,size))
    @GetMapping("/locations/{id}") fun location(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID)=privateResponse(service.location(UUID.fromString(jwt.subject),id))
    @GetMapping("/locations/{id}/records") fun members(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID,@RequestParam(required=false) kind:MapKind?,
        @RequestParam(defaultValue="0") @Min(0) page:Int,@RequestParam(defaultValue="20") @Min(1) @Max(100) size:Int)=privateResponse(service.locationRecords(UUID.fromString(jwt.subject),id,kind,page,size))
}

@RestController
@RequestMapping("/api/v1/reports")
@SecurityRequirement(name="bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT','HR','MANAGER')")
class ReportController(private val service:ReportService) {
    @GetMapping("/{kind}")
    fun report(@AuthenticationPrincipal jwt:Jwt,@PathVariable kind:ReportKind,@RequestParam(required=false) @Size(max=160) q:String?,
        @RequestParam(required=false) @Size(max=32) status:String?,@RequestParam(required=false) from:LocalDate?,@RequestParam(required=false) to:LocalDate?,
        @RequestParam(required=false) categoryId:UUID?,@RequestParam(required=false) userId:UUID?,
        @RequestParam(defaultValue="0") @Min(0) page:Int,@RequestParam(defaultValue="20") @Min(1) @Max(100) size:Int)=privateResponse(service.list(UUID.fromString(jwt.subject),kind,ReportFilter(q,status,from,to,categoryId,userId),page,size))
    @PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT')")
    @GetMapping("/{kind}/export")
    fun export(@AuthenticationPrincipal jwt:Jwt,@PathVariable kind:ReportKind,@RequestParam(required=false) @Size(max=160) q:String?,
        @RequestParam(required=false) @Size(max=32) status:String?,@RequestParam(required=false) from:LocalDate?,@RequestParam(required=false) to:LocalDate?,
        @RequestParam(required=false) categoryId:UUID?,@RequestParam(required=false) userId:UUID?):ResponseEntity<ByteArray> {
        val bytes=service.export(UUID.fromString(jwt.subject),kind,ReportFilter(q,status,from,to,categoryId,userId))
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType("text","csv",Charsets.UTF_8))
            .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"${service.exportFilename(kind)}\"").body(bytes)
    }
}

@RestController
@RequestMapping("/api/v1/dashboard")
@SecurityRequirement(name="bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT','HR','MANAGER')")
class DashboardController(private val service:DashboardService) {
    @GetMapping fun summary(@AuthenticationPrincipal jwt:Jwt)=privateResponse(service.summary(UUID.fromString(jwt.subject)))
}
