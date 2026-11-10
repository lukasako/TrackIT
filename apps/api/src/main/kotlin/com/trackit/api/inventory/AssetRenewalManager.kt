package com.trackit.api.inventory

import com.trackit.api.exception.ApiFailure
import com.trackit.api.traceability.AuditEntityType
import jakarta.persistence.EntityManager
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.sql.Timestamp
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

data class RenewalResponse(val id:UUID,val assetId:UUID,val dueDate:LocalDate,val renewedAt:Instant?,
    val recordedByUserId:UUID?,val completedByUserId:UUID?,val notes:String?,val createdAt:Instant,
    val cancelledAt:Instant?,val cancelledByUserId:UUID?,val legacy:Boolean)

@Component
@Transactional(propagation=Propagation.MANDATORY)
class AssetRenewalManager(private val jdbc:JdbcTemplate,private val entityManager:EntityManager,
    private val trace:InventoryTrace,private val clock:Clock) {
    fun setFromAsset(actor:InventoryAccess.Actor,asset:Asset,date:LocalDate?) {
        val current=jdbc.query("select id from trackit.asset_renewals where asset_id=? and renewed_at is null and cancelled_at is null",{r,_ -> r.getObject(1,UUID::class.java)},asset.id).singleOrNull()
        when {
            date==null && current!=null -> cancel(actor,asset,current)
            date!=null && current==null -> create(actor,asset,date,null)
            date!=null && current!=null -> update(actor,asset,current,date,find(asset.id,current).notes)
        }
        entityManager.refresh(asset)
    }
    fun create(actor:InventoryAccess.Actor,asset:Asset,date:LocalDate,notes:String?):RenewalResponse {
        date(date)
        if(jdbc.queryForObject("select count(*) from trackit.asset_renewals where asset_id=? and renewed_at is null and cancelled_at is null",Long::class.java,asset.id)!=0L) throw ApiFailure(409,"RENEWAL_PENDING","El activo ya tiene una renovación pendiente.")
        val id=UUID.randomUUID()
        jdbc.update("insert into trackit.asset_renewals(id,asset_id,due_date,recorded_by_user_id,notes,created_at) values (?,?,?,?,?,?)",id,asset.id,date,actor.user.id,inventoryText(notes,true),Timestamp.from(clock.instant()))
        event(actor,asset,id,"ASSET_RENEWAL_SCHEDULED",null,mapOf("dueDate" to date))
        return find(asset.id,id)
    }
    fun update(actor:InventoryAccess.Actor,asset:Asset,id:UUID,date:LocalDate,notes:String?):RenewalResponse {
        date(date);val previous=find(asset.id,id);open(previous)
        val text=inventoryText(notes,true)
        if(previous.dueDate!=date || previous.notes!=text) {
            jdbc.update("update trackit.asset_renewals set due_date=?,notes=? where id=?",date,text,id)
            event(actor,asset,id,"ASSET_RENEWAL_UPDATED",mapOf("dueDate" to previous.dueDate),mapOf("dueDate" to date))
        }
        return find(asset.id,id)
    }
    fun complete(actor:InventoryAccess.Actor,asset:Asset,id:UUID):RenewalResponse {
        val current=find(asset.id,id)
        if(current.renewedAt!=null) return current
        open(current)
        jdbc.update("update trackit.asset_renewals set renewed_at=greatest(created_at,?),completed_by_user_id=? where id=?",Timestamp.from(clock.instant()),actor.user.id,id)
        event(actor,asset,id,"ASSET_RENEWAL_COMPLETED",null,null)
        return find(asset.id,id)
    }
    fun cancel(actor:InventoryAccess.Actor,asset:Asset,id:UUID):RenewalResponse {
        val current=find(asset.id,id)
        if(current.cancelledAt!=null) return current
        open(current)
        jdbc.update("update trackit.asset_renewals set cancelled_at=greatest(created_at,?),cancelled_by_user_id=? where id=?",Timestamp.from(clock.instant()),actor.user.id,id)
        event(actor,asset,id,"ASSET_RENEWAL_CANCELLED",null,null)
        return find(asset.id,id)
    }
    fun find(assetId:UUID,id:UUID):RenewalResponse=jdbc.query("select * from trackit.asset_renewals where asset_id=? and id=?",{r,_ -> map(r)},assetId,id).firstOrNull() ?: throw ApiFailure(404,"NOT_FOUND","Renovación no encontrada.")
    fun map(r:java.sql.ResultSet)=RenewalResponse(r.getObject("id",UUID::class.java),r.getObject("asset_id",UUID::class.java),r.getObject("due_date",LocalDate::class.java),r.getTimestamp("renewed_at")?.toInstant(),r.getObject("recorded_by_user_id",UUID::class.java),r.getObject("completed_by_user_id",UUID::class.java),r.getString("notes"),r.getTimestamp("created_at").toInstant(),r.getTimestamp("cancelled_at")?.toInstant(),r.getObject("cancelled_by_user_id",UUID::class.java),r.getBoolean("legacy"))
    private fun event(actor:InventoryAccess.Actor,asset:Asset,id:UUID,action:String,before:Any?,after:Map<String,Any?>?) {
        jdbc.update("update trackit.assets set updated_at=greatest(updated_at,?) where id=?",Timestamp.from(clock.instant()),asset.id)
        entityManager.refresh(asset)
        trace.record(actor,AuditEntityType.ASSET,asset.id,action,before,mapOf("renewalId" to id)+(after?:emptyMap()))
    }
    private fun open(current:RenewalResponse) { if(current.renewedAt!=null || current.cancelledAt!=null) throw ApiFailure(409,"RENEWAL_CLOSED","La renovación ya fue completada o cancelada.") }
    private fun date(date:LocalDate) { if(date.year !in 1..9999) throw ApiFailure(400,"INVALID_RENEWAL_DATE","Usá una fecha entre los años 0001 y 9999.") }
}
