package com.trackit.api.analytics

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.RoleName
import com.trackit.api.inventory.InventoryAccess
import com.trackit.api.inventory.inventorySearch
import org.springframework.stereotype.Component
import java.sql.Timestamp
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

enum class ReportKind { ASSETS, ASSIGNMENTS, USERS, REQUESTS }
enum class MapKind { USER, ASSET }
data class SqlScope(val sql:String,val args:List<Any?> = emptyList())
data class ReportFilter(val q:String?=null,val status:String?=null,val from:LocalDate?=null,val to:LocalDate?=null,
    val categoryId:UUID?=null,val userId:UUID?=null)
data class ReportQuery(val select:String,val from:String,val where:String,val args:List<Any?>,val order:String)

@Component
class AnalyticsQueries(private val access:InventoryAccess) {
    fun actor(id:UUID)=access.reader(id)
    fun assetScope(actor:InventoryAccess.Actor)=if(actor.role==RoleName.MANAGER) SqlScope("u.manager_id=?",listOf(actor.user.id)) else SqlScope("true")
    fun userScope(actor:InventoryAccess.Actor)=if(actor.role==RoleName.MANAGER) SqlScope("u.manager_id=?",listOf(actor.user.id)) else SqlScope("true")
    fun requestScope(actor:InventoryAccess.Actor)=when(actor.role) {
        RoleName.ADMIN,RoleName.IT_SUPPORT -> SqlScope("true")
        RoleName.MANAGER -> SqlScope("(u.id=? or u.manager_id=?)",listOf(actor.user.id,actor.user.id))
        else -> SqlScope("u.id=?",listOf(actor.user.id))
    }
    fun shipmentScope(actor:InventoryAccess.Actor)=if(actor.role==RoleName.MANAGER) SqlScope("(u.id=? or u.manager_id=?)",listOf(actor.user.id,actor.user.id)) else SqlScope("true")
    fun report(actor:InventoryAccess.Actor,kind:ReportKind,filter:ReportFilter):ReportQuery {
        if(filter.from!=null && filter.to!=null && filter.from>filter.to) throw ApiFailure(400,"INVALID_DATE_RANGE","La fecha inicial no puede superar la final.")
        if(listOfNotNull(filter.from,filter.to).any { it.year !in 1..9999 }) throw ApiFailure(400,"INVALID_DATE_RANGE","Usá fechas entre los años 0001 y 9999.")
        if(filter.to==LocalDate.MAX) throw ApiFailure(400,"INVALID_DATE_RANGE","La fecha final está fuera de rango.")
        if(filter.categoryId!=null && kind !in setOf(ReportKind.ASSETS,ReportKind.ASSIGNMENTS)) invalidFilter()
        if(filter.userId!=null && kind==ReportKind.USERS) invalidFilter()
        val scope=when(kind) { ReportKind.ASSETS,ReportKind.ASSIGNMENTS -> assetScope(actor);ReportKind.USERS -> userScope(actor);ReportKind.REQUESTS -> requestScope(actor) }
        val args=scope.args.toMutableList()
        var where=scope.sql
        val source=when(kind) {
            ReportKind.ASSETS -> "trackit.assets a join trackit.asset_categories c on c.id=a.category_id join trackit.locations l on l.id=a.location_id left join trackit.asset_assignments x on x.asset_id=a.id and x.returned_at is null left join trackit.users u on u.id=x.user_id"
            ReportKind.ASSIGNMENTS -> "trackit.asset_assignments x join trackit.assets a on a.id=x.asset_id join trackit.asset_categories c on c.id=a.category_id join trackit.users u on u.id=x.user_id"
            ReportKind.USERS -> "trackit.users u join trackit.user_roles ur on ur.user_id=u.id join trackit.roles r on r.id=ur.role_id"
            ReportKind.REQUESTS -> "trackit.requests t join trackit.users u on u.id=t.requested_by_user_id"
        }
        val select=when(kind) {
            ReportKind.ASSETS -> "a.id,a.asset_tag as code,a.name,c.id as \"categoryId\",c.name as category,a.status,a.condition,u.id as \"assignedUserId\",concat_ws(' ',u.first_name,u.last_name) as assignee,l.id as \"locationId\",concat_ws(', ',l.name,l.address,l.city,l.province) as location,a.created_at as \"createdAt\",trackit.asset_reserved_in_shipment(a.id) as reserved"
            ReportKind.ASSIGNMENTS -> "x.id,a.id as \"assetId\",a.asset_tag as asset,u.id as \"userId\",concat_ws(' ',u.first_name,u.last_name) as \"userName\",x.assigned_at as \"assignedAt\",case when x.returned_at is null then 'ACTIVE' when x.closure_reason is not null then 'CLOSED' else 'RETURNED' end as status,x.returned_at as \"returnedAt\",x.assigned_condition as \"assignedCondition\",x.returned_condition as \"returnedCondition\""
            ReportKind.USERS -> "u.id,concat_ws(' ',u.first_name,u.last_name) as name,u.email,u.department,u.position,u.status,r.name as role,u.created_at as \"createdAt\""
            ReportKind.REQUESTS -> "t.id,t.code,t.title,t.type,t.priority,t.status,u.id as \"requesterId\",concat_ws(' ',u.first_name,u.last_name) as requester,t.created_at as \"createdAt\""
        }
        val date=when(kind) { ReportKind.ASSETS -> "a.created_at";ReportKind.ASSIGNMENTS -> "x.assigned_at";ReportKind.USERS -> "u.created_at";ReportKind.REQUESTS -> "t.created_at" }
        val key=when(kind) { ReportKind.ASSETS -> "a.id";ReportKind.ASSIGNMENTS -> "x.id";ReportKind.USERS -> "u.id";ReportKind.REQUESTS -> "t.id" }
        filter.from?.let { where+=" and $date>=?";args.add(Timestamp.from(it.atStartOfDay().toInstant(ZoneOffset.UTC))) }
        filter.to?.let { where+=" and $date<?";args.add(Timestamp.from(it.plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC))) }
        filter.categoryId?.let { where+=" and a.category_id=?";args.add(it) }
        filter.userId?.let { where+=" and u.id=?";args.add(it) }
        filter.status?.let {
            val allowed=when(kind) { ReportKind.ASSETS -> setOf("ACTIVE","INACTIVE","LOST");ReportKind.ASSIGNMENTS -> setOf("ACTIVE","RETURNED","CLOSED");ReportKind.USERS -> setOf("ACTIVE","INACTIVE");ReportKind.REQUESTS -> setOf("SUBMITTED","PENDING_APPROVAL","APPROVED","REJECTED","IN_PROGRESS","WAITING_USER","RESOLVED","CLOSED","CANCELLED") }
            if(it !in allowed) throw ApiFailure(400,"INVALID_STATUS","El estado no corresponde al tipo de reporte.")
            if(kind==ReportKind.ASSIGNMENTS) where+=when(it) { "ACTIVE" -> " and x.returned_at is null"; "CLOSED" -> " and x.closure_reason is not null"; else -> " and x.returned_at is not null and x.closure_reason is null" }
            else { where+=" and ${when(kind) { ReportKind.ASSETS -> "a";ReportKind.USERS -> "u";else -> "t" }}.status=?";args.add(it) }
        }
        inventorySearch(filter.q)?.let { term ->
            val columns=when(kind) { ReportKind.ASSETS -> listOf("a.asset_tag","a.name","c.name","a.status","l.name","l.address","concat_ws(' ',u.first_name,u.last_name)");ReportKind.ASSIGNMENTS -> listOf("a.asset_tag","concat_ws(' ',u.first_name,u.last_name)");ReportKind.USERS -> listOf("concat_ws(' ',u.first_name,u.last_name)","u.email","u.department","u.position","u.status");ReportKind.REQUESTS -> listOf("t.code","t.title","t.type","t.priority","t.status","concat_ws(' ',u.first_name,u.last_name)") }
            where+=" and ("+columns.joinToString(" or ") { "lower($it) like ? escape '\\'" }+")";args.addAll(columns.map { term })
        }
        return ReportQuery(select,source,where,args,"$date desc,$key desc")
    }
    private fun invalidFilter():Nothing=throw ApiFailure(400,"INVALID_FILTER","El filtro no corresponde al tipo de reporte.")
}
