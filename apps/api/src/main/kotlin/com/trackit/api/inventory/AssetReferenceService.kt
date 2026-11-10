package com.trackit.api.inventory

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.IdentityWriteLock
import com.trackit.api.identity.PageResponse
import com.trackit.api.traceability.AuditEntityType
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import org.springframework.data.domain.PageRequest
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.net.URI
import java.time.Clock
import java.time.Instant
import java.util.UUID

class AssetReferenceInput(@field:NotBlank @field:Size(max=255) val name:String,
    @field:NotBlank @field:Size(max=2048) val url:String,val type:DocumentType,
    @field:Size(max=1000) val comments:String?=null)
data class AssetReferenceResponse(val id:UUID,val assetId:UUID,val name:String,val url:String,val type:DocumentType,
    val comments:String?,val recordedByUserId:UUID,val createdAt:Instant)

@Service
@Transactional(readOnly=true)
class AssetReferenceService(private val references:AssetDocumentRepository,private val assets:AssetRepository,
    private val access:InventoryAccess,private val lock:IdentityWriteLock,private val trace:InventoryTrace,private val clock:Clock) {
    fun list(actorId:UUID,assetId:UUID,page:Int,size:Int):PageResponse<AssetReferenceResponse> {
        access.manager(actorId);inventoryPage(page,size,"createdAt","asc",mapOf("createdAt" to "createdAt"))
        if(!assets.existsById(assetId)) missing()
        val result=references.findByAsset_IdOrderByCreatedAtAscIdAsc(assetId,PageRequest.of(page,size))
        return PageResponse(result.content.map(::response),result.number,result.size,result.totalElements,result.totalPages)
    }
    fun detail(actorId:UUID,assetId:UUID,id:UUID):AssetReferenceResponse {
        access.manager(actorId)
        return response(references.findByIdAndAsset_Id(id,assetId) ?: missing())
    }
    @Transactional
    fun create(actorId:UUID,assetId:UUID,input:AssetReferenceInput):AssetReferenceResponse {
        lock.acquire();val actor=access.manager(actorId,true)
        val asset=assets.findLockedById(assetId) ?: missing()
        val url=url(input.url)
        if(references.existsByAsset_IdAndFileUrl(assetId,url)) throw ApiFailure(409,"REFERENCE_EXISTS","El activo ya tiene esa referencia registrada.")
        val result=references.saveAndFlush(AssetDocument(asset=asset,fileName=inventoryRequired(input.name),fileUrl=url,documentType=input.type,uploadedBy=actor.user,createdAt=clock.instant(),comments=inventoryText(input.comments,true)))
        trace.record(actor,AuditEntityType.ASSET,assetId,"ASSET_REFERENCE_ADDED",null,mapOf("referenceId" to result.id,"type" to result.documentType))
        return response(result)
    }
    @Transactional
    fun update(actorId:UUID,assetId:UUID,id:UUID,input:AssetReferenceInput):AssetReferenceResponse {
        lock.acquire();val actor=access.manager(actorId,true)
        assets.findLockedById(assetId) ?: missing()
        val item=references.findByIdAndAsset_Id(id,assetId) ?: missing()
        val url=url(input.url);val name=inventoryRequired(input.name);val notes=inventoryText(input.comments,true)
        if(references.existsByAsset_IdAndFileUrlAndIdNot(assetId,url,id)) throw ApiFailure(409,"REFERENCE_EXISTS","El activo ya tiene esa referencia registrada.")
        val fields=listOfNotNull("name".takeIf { name!=item.fileName },"url".takeIf { url!=item.fileUrl },"type".takeIf { input.type!=item.documentType },"comments".takeIf { notes!=item.comments })
        if(fields.isNotEmpty()) {
            item.fileName=name;item.fileUrl=url;item.documentType=input.type;item.comments=notes
            trace.record(actor,AuditEntityType.ASSET,assetId,"ASSET_REFERENCE_UPDATED",null,mapOf("referenceId" to id,"fields" to fields))
        }
        return response(item)
    }
    private fun url(raw:String):String {
        val text=inventoryRequired(raw)
        val uri=runCatching { URI(text) }.getOrNull()
        if(uri==null || uri.scheme?.lowercase()!= "https" || uri.host.isNullOrBlank() || uri.rawUserInfo!=null || (uri.port != -1 && uri.port !in 1..65535)) throw ApiFailure(400,"INVALID_REFERENCE_URL","Usá una URL HTTPS válida sin credenciales incrustadas.")
        return text
    }
    private fun response(item:AssetDocument)=AssetReferenceResponse(item.id,item.asset.id,item.fileName,item.fileUrl,item.documentType,item.comments,item.uploadedBy.id,item.createdAt)
    private fun missing():Nothing=throw ApiFailure(404,"NOT_FOUND","Activo o referencia no encontrados.")
}
