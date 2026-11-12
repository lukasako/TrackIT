package com.trackit.api.imports

import io.swagger.v3.oas.annotations.security.SecurityRequirement
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Max
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.*
import org.springframework.web.multipart.MultipartFile
import java.net.URI
import java.util.UUID

@RestController
@RequestMapping("/api/v1/asset-imports")
@SecurityRequirement(name="bearerAuth")
@PreAuthorize("hasAnyRole('ADMIN','IT_SUPPORT')")
class AssetImportController(private val service:AssetImportService) {
    @GetMapping
    fun batches(@AuthenticationPrincipal jwt:Jwt,@RequestParam(defaultValue="0") @Min(0) page:Int,
        @RequestParam(defaultValue="20") @Min(1) @Max(100) size:Int)=ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(UUID.fromString(jwt.subject),page,size))
    @GetMapping("/template")
    fun template(@AuthenticationPrincipal jwt:Jwt):ResponseEntity<ByteArray> = ResponseEntity.ok().cacheControl(CacheControl.noStore())
        .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
        .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"track-it-importacion-activos.xlsx\"")
        .body(service.template(UUID.fromString(jwt.subject)))
    @PostMapping("/preview",consumes=[MediaType.MULTIPART_FORM_DATA_VALUE])
    fun preview(@AuthenticationPrincipal jwt:Jwt,@RequestPart file:MultipartFile,@RequestParam(required=false) categoryId:UUID?,
        @RequestParam(required=false) locationId:UUID?):ResponseEntity<ImportPreview> {
        val bytes=file.inputStream.use { it.readNBytes(5*1024*1024+1) }
        val result=service.preview(UUID.fromString(jwt.subject),bytes,file.originalFilename,categoryId,locationId)
        return ResponseEntity.created(URI.create("/api/v1/asset-imports/${result.id}")).cacheControl(CacheControl.noStore()).body(result)
    }
    @GetMapping("/{id}") fun review(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID)=ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.review(UUID.fromString(jwt.subject),id))
    @PostMapping("/{id}/confirm",consumes=[MediaType.APPLICATION_JSON_VALUE])
    fun confirm(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID,@Valid @RequestBody input:ConfirmImportInput)=ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.confirm(UUID.fromString(jwt.subject),id,input.selectedRows))
    @GetMapping("/{id}/result") fun result(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID)=ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.result(UUID.fromString(jwt.subject),id))
    @DeleteMapping("/{id}") fun discard(@AuthenticationPrincipal jwt:Jwt,@PathVariable id:UUID):ResponseEntity<Void> {
        service.discard(UUID.fromString(jwt.subject),id);return ResponseEntity.noContent().build()
    }
}
