package com.trackit.api.notifications

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.IdentityWriteLock
import com.trackit.api.identity.PageResponse
import com.trackit.api.inventory.*
import com.trackit.api.traceability.AuditEntityType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

data class RenewalResponse(val id:UUID,val assetId:UUID,val dueDate:LocalDate,val renewedAt:Instant?,
    val recordedByUserId:UUID,val completedByUserId:UUID?,val notes:String?,val createdAt:Instant)
data class StockPolicyResponse(val categoryId:UUID,val minimumStock:Int)

@Service
@Transactional(readOnly=true)
class RenewalService(private val jdbc:JdbcTemplate,private val assets:AssetRepository,private val categories:AssetCategoryRepository,
    private val assetAccess:AssetService,private val access:InventoryAccess,private val lock:IdentityWriteLock,
    private val trace:InventoryTrace,private val clock:Clock) {
    fun list(actorId:UUID,assetId:UUID,page:Int,size:Int):PageResponse<RenewalResponse> {
        assetAccess.detail(actorId,assetId)
        inventoryPage(page,size,"createdAt","desc",mapOf("createdAt" to "createdAt"))
        val count=requireNotNull(jdbc.queryForObject("select count(*) from trackit.asset_renewals where asset_id=?",Long::class.java,assetId))
        return PageResponse(jdbc.query("select * from trackit.asset_renewals where asset_id=? order by created_at desc,id desc limit ? offset ?",::map,assetId,size,page.toLong()*size),page,size,count,((count+size-1)/size).toInt())
    }
    @Transactional
    fun create(actorId:UUID,assetId:UUID,dueDate:LocalDate,notes:String?):RenewalResponse {
        lock.acquire();val actor=access.manager(actorId,true)
        assets.findLockedById(assetId) ?: throw ApiFailure(404,"NOT_FOUND","Activo no encontrado.")
        val id=UUID.randomUUID()
        jdbc.update("insert into trackit.asset_renewals(id,asset_id,due_date,recorded_by_user_id,notes,created_at) values (?,?,?,?,?,?)",id,assetId,dueDate,actorId,inventoryText(notes,true),java.sql.Timestamp.from(clock.instant()))
        trace.record(actor,AuditEntityType.ASSET,assetId,"ASSET_RENEWAL_SCHEDULED",null,mapOf("renewalId" to id,"dueDate" to dueDate))
        return find(assetId,id)
    }
    @Transactional
    fun update(actorId:UUID,assetId:UUID,id:UUID,dueDate:LocalDate,notes:String?):RenewalResponse {
        lock.acquire();val actor=access.manager(actorId,true)
        assets.findLockedById(assetId) ?: throw ApiFailure(404,"NOT_FOUND","Activo no encontrado.")
        val previous=find(assetId,id)
        if(previous.renewedAt!=null) throw ApiFailure(409,"RENEWAL_COMPLETED","La renovación ya fue completada.")
        val text=inventoryText(notes,true)
        if(previous.dueDate!=dueDate || previous.notes!=text) {
            jdbc.update("update trackit.asset_renewals set due_date=?,notes=? where id=?",dueDate,text,id)
            trace.record(actor,AuditEntityType.ASSET,assetId,"ASSET_RENEWAL_UPDATED",mapOf("dueDate" to previous.dueDate),mapOf("renewalId" to id,"dueDate" to dueDate))
        }
        return find(assetId,id)
    }
    @Transactional
    fun complete(actorId:UUID,assetId:UUID,id:UUID):RenewalResponse {
        lock.acquire();val actor=access.manager(actorId,true)
        assets.findLockedById(assetId) ?: throw ApiFailure(404,"NOT_FOUND","Activo no encontrado.")
        val current=find(assetId,id)
        if(current.renewedAt==null) {
            jdbc.update("update trackit.asset_renewals set renewed_at=greatest(created_at,?),completed_by_user_id=? where id=?",java.sql.Timestamp.from(clock.instant()),actorId,id)
            trace.record(actor,AuditEntityType.ASSET,assetId,"ASSET_RENEWAL_COMPLETED",null,mapOf("renewalId" to id))
        }
        return find(assetId,id)
    }
    @Transactional
    fun stock(actorId:UUID,categoryId:UUID,minimum:Int):StockPolicyResponse {
        lock.acquire();val actor=access.manager(actorId,true)
        if(minimum !in 0..100000) throw ApiFailure(400,"INVALID_STOCK","El stock mínimo debe estar entre 0 y 100000.")
        val category=categories.findLockedById(categoryId) ?: throw ApiFailure(404,"NOT_FOUND","Categoría no encontrada.")
        if(category.minimumStock!=minimum) {
            val old=category.minimumStock;category.minimumStock=minimum;category.updatedAt=maxOf(clock.instant(),category.updatedAt)
            trace.record(actor,AuditEntityType.ASSET_CATEGORY,categoryId,"CATEGORY_MINIMUM_STOCK_CHANGED",mapOf("minimumStock" to old),mapOf("minimumStock" to minimum))
        }
        return StockPolicyResponse(categoryId,minimum)
    }
    private fun find(assetId:UUID,id:UUID)=jdbc.query("select * from trackit.asset_renewals where asset_id=? and id=?",::map,assetId,id).firstOrNull() ?: throw ApiFailure(404,"NOT_FOUND","Renovación no encontrada.")
    private fun map(r:ResultSet,row:Int)=RenewalResponse(r.uuid("id"),r.uuid("asset_id"),r.getObject("due_date",LocalDate::class.java),r.getTimestamp("renewed_at")?.toInstant(),r.uuid("recorded_by_user_id"),r.getObject("completed_by_user_id",UUID::class.java),r.getString("notes"),r.instant("created_at"))
}
