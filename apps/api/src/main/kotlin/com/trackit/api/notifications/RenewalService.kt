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

data class StockPolicyResponse(val categoryId:UUID,val minimumStock:Int)

@Service
@Transactional(readOnly=true)
class RenewalService(private val jdbc:JdbcTemplate,private val assets:AssetRepository,private val categories:AssetCategoryRepository,
    private val manager:AssetRenewalManager,private val assetAccess:AssetService,private val access:InventoryAccess,private val lock:IdentityWriteLock,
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
        return manager.create(actor,assets.findLockedById(assetId) ?: missing(),dueDate,notes)
    }
    @Transactional
    fun update(actorId:UUID,assetId:UUID,id:UUID,dueDate:LocalDate,notes:String?):RenewalResponse {
        lock.acquire();val actor=access.manager(actorId,true)
        return manager.update(actor,assets.findLockedById(assetId) ?: missing(),id,dueDate,notes)
    }
    @Transactional
    fun complete(actorId:UUID,assetId:UUID,id:UUID):RenewalResponse {
        lock.acquire();val actor=access.manager(actorId,true)
        return manager.complete(actor,assets.findLockedById(assetId) ?: missing(),id)
    }
    @Transactional
    fun cancel(actorId:UUID,assetId:UUID,id:UUID):RenewalResponse {
        lock.acquire();val actor=access.manager(actorId,true)
        return manager.cancel(actor,assets.findLockedById(assetId) ?: missing(),id)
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
    private fun missing():Nothing=throw ApiFailure(404,"NOT_FOUND","Activo no encontrado.")
    private fun map(r:ResultSet,row:Int)=manager.map(r)
}
