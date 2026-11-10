package com.trackit.api.notifications

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.*
import com.trackit.api.inventory.*
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

enum class AlertSeverity { CRITICAL, HIGH, MEDIUM, LOW }
enum class AlertState { ACTIVE, RESOLVED, ALL }
data class AlertResponse(val id: UUID, val kind: String, val severity: String, val title: String, val description: String,
    val resourceType: String, val resourceId: UUID, val reference: String, val relatedUserId: UUID?, val occurredAt: Instant,
    val resolvedAt: Instant?, val acknowledgedAt: Instant?, val href: String?)

@Service
@Transactional(readOnly=true, isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
class AlertService(private val jdbc: JdbcTemplate, private val access: InventoryAccess,
    private val lock: IdentityWriteLock, private val events: NotificationEvents, private val clock: Clock) {
    fun list(userId: UUID, state: AlertState, severity: AlertSeverity?, acknowledged: Boolean?, page: Int, size: Int): PageResponse<AlertResponse> {
        val actor=reader(userId)
        inventoryPage(page,size,"createdAt","desc",mapOf("createdAt" to "createdAt"))
        val args=mutableListOf<Any>(userId)
        var where=scope(actor,args)
        if(state!=AlertState.ALL) where+=" and a.resolved_at is ${if(state==AlertState.ACTIVE) "null" else "not null"}"
        if(severity!=null) { where+=" and a.severity=?";args.add(severity.name) }
        if(acknowledged!=null) where+=" and ack.id is ${if(acknowledged) "not null" else "null"}"
        val from="from trackit.alerts a left join trackit.users u on u.id=a.related_user_id left join trackit.alert_acknowledgements ack on ack.alert_id=a.id and ack.user_id=? where $where"
        val count=requireNotNull(jdbc.queryForObject("select count(*) $from",Long::class.java,*args.toTypedArray()))
        val rows=jdbc.query("select a.*,ack.acknowledged_at $from order by case a.severity when 'CRITICAL' then 0 when 'HIGH' then 1 when 'MEDIUM' then 2 else 3 end,a.occurred_at desc,a.id desc limit ? offset ?",::map,*(args+listOf(size,page.toLong()*size)).toTypedArray())
        return PageResponse(rows,page,size,count,((count+size-1)/size).toInt())
    }
    fun detail(userId: UUID,id: UUID): AlertResponse {
        val actor=reader(userId);val args=mutableListOf<Any>(userId)
        val where=scope(actor,args);args.add(id)
        return jdbc.query("select a.*,ack.acknowledged_at from trackit.alerts a left join trackit.users u on u.id=a.related_user_id left join trackit.alert_acknowledgements ack on ack.alert_id=a.id and ack.user_id=? where $where and a.id=?",::map,*args.toTypedArray()).firstOrNull() ?: throw ApiFailure(404,"NOT_FOUND","Alerta no encontrada.")
    }
    @Transactional
    fun acknowledge(userId: UUID,id: UUID,acknowledged: Boolean): AlertResponse {
        lock.acquire();detail(userId,id)
        if(acknowledged) jdbc.update("insert into trackit.alert_acknowledgements(id,alert_id,user_id,acknowledged_at) values (?,?,?,?) on conflict(alert_id,user_id) do nothing",UUID.randomUUID(),id,userId,java.sql.Timestamp.from(clock.instant()))
        else jdbc.update("delete from trackit.alert_acknowledgements where alert_id=? and user_id=?",id,userId)
        return detail(userId,id)
    }
    @Transactional
    fun evaluate() {
        lock.acquire()
        val today=LocalDate.ofInstant(clock.instant(),ZoneOffset.UTC)
        val candidates=mutableListOf<Candidate>()
        fun collect(sql: String, vararg args: Any) { candidates.addAll(jdbc.query(sql,{r,_ -> Candidate(r.getString("kind"),r.getString("resource_type"),r.uuid("resource_id"),r.getObject("related_user_id",UUID::class.java),r.getString("severity"),r.getString("reference"),r.instant("occurred_at"))},*args)) }
        collect("""select 'LOW_STOCK' kind,'ASSET_CATEGORY' resource_type,c.id resource_id,null::uuid related_user_id,'MEDIUM' severity,c.name reference,c.created_at occurred_at from trackit.asset_categories c where c.active and (select count(*) from trackit.assets a where a.category_id=c.id and a.status='ACTIVE' and not exists(select 1 from trackit.asset_assignments x where x.asset_id=a.id and x.returned_at is null) and not trackit.asset_reserved_in_shipment(a.id)) <= c.minimum_stock""")
        collect("""select 'RENEWAL_DUE' kind,'ASSET' resource_type,a.id resource_id,x.user_id related_user_id,case when r.due_date<? then 'HIGH' else 'MEDIUM' end severity,a.asset_tag reference,r.created_at occurred_at from trackit.asset_renewals r join trackit.assets a on a.id=r.asset_id left join trackit.asset_assignments x on x.asset_id=a.id and x.returned_at is null where r.renewed_at is null and r.cancelled_at is null and r.due_date<=?""",today,today.plusDays(30))
        collect("""select 'OFFBOARDING_RETURN_OVERDUE' kind,'EMPLOYEE_LIFECYCLE' resource_type,l.id resource_id,l.user_id related_user_id,'HIGH' severity,'Egreso' reference,l.created_at occurred_at from trackit.employee_lifecycles l where l.type='OFFBOARDING' and l.status='IN_PROGRESS' and l.target_date<? and exists(select 1 from trackit.asset_assignments x where x.user_id=l.user_id and x.returned_at is null)""",today)
        collect("""select case when expected_delivery_date<? then 'SHIPMENT_OVERDUE' else 'SHIPMENT_STALE' end kind,'SHIPMENT' resource_type,id resource_id,user_id related_user_id,case when expected_delivery_date<? then 'HIGH' else 'MEDIUM' end severity,code reference,created_at occurred_at from trackit.shipments where status not in ('DELIVERED','CANCELLED') and (expected_delivery_date<? or (status in ('PENDING','APPROVED','PREPARING') and created_at<?))""",today,today,today,java.sql.Timestamp.from(today.minusDays(2).atStartOfDay().toInstant(ZoneOffset.UTC)))
        collect("""select case when a.status='LOST' then 'ASSET_LOST' when a.condition='POOR' then 'ASSET_POOR' when u.status='INACTIVE' and a.status='ACTIVE' then 'INACTIVE_ASSIGNEE' else 'INACTIVE_ASSIGNED_ASSET' end kind,'ASSET' resource_type,a.id resource_id,x.user_id related_user_id,case when a.status='LOST' then 'CRITICAL' when a.status='INACTIVE' then 'MEDIUM' else 'HIGH' end severity,a.asset_tag reference,a.updated_at occurred_at from trackit.assets a left join trackit.asset_assignments x on x.asset_id=a.id and x.returned_at is null left join trackit.users u on u.id=x.user_id where a.status='LOST' or a.condition='POOR' or (u.status='INACTIVE' and a.status='ACTIVE') or (x.id is not null and a.status='INACTIVE')""")
        collect("""select 'REQUEST_PRIORITY' kind,'REQUEST' resource_type,id resource_id,requested_by_user_id related_user_id,case when priority='URGENT' then 'CRITICAL' else 'HIGH' end severity,code reference,created_at occurred_at from trackit.requests where status in ('SUBMITTED','PENDING_APPROVAL','APPROVED','IN_PROGRESS','WAITING_USER') and priority in ('URGENT','HIGH')""")
        collect("""select 'REQUEST_APPROVAL_STALE' kind,'REQUEST' resource_type,id resource_id,requested_by_user_id related_user_id,'MEDIUM' severity,code reference,created_at occurred_at from trackit.requests where status='PENDING_APPROVAL' and created_at<?""",java.sql.Timestamp.from(today.minusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC)))
        val active=jdbc.query("select id,kind,resource_id from trackit.alerts where resolved_at is null",{r,_ -> Triple(r.uuid("id"),r.getString("kind"),r.uuid("resource_id"))})
        val keys=candidates.map { it.kind to it.id }.toSet()
        active.filter { (it.second to it.third) !in keys }.forEach { jdbc.update("update trackit.alerts set resolved_at=greatest(created_at,?) where id=?",java.sql.Timestamp.from(clock.instant()),it.first) }
        candidates.forEach { c ->
            val id=active.firstOrNull { it.second==c.kind && it.third==c.id }?.first
            if(id!=null) jdbc.update("update trackit.alerts set related_user_id=?,severity=?,reference=? where id=?",c.userId,c.severity,c.reference,id)
            else {
                val next=UUID.randomUUID();val title=title(c.kind)
                jdbc.update("insert into trackit.alerts(id,kind,resource_type,resource_id,related_user_id,severity,title,description,reference,occurred_at,created_at) values (?,?,?,?,?,?,?,?,?,?,?)",next,c.kind,c.type,c.id,c.userId,c.severity,title,"Revisá la condición operativa del recurso asociado.",c.reference,java.sql.Timestamp.from(c.occurred),java.sql.Timestamp.from(clock.instant()))
                val targets=events.operators().toMutableSet()
                if(c.type!="REQUEST") targets.addAll(jdbc.query("select u.id from trackit.users u join trackit.user_roles ur on ur.user_id=u.id join trackit.roles r on r.id=ur.role_id where u.status='ACTIVE' and (r.name='HR' or (r.name='MANAGER' and u.id=(select manager_id from trackit.users where id=?)))",{r,_ -> r.uuid("id")},c.userId))
                else c.userId?.let { user -> targets.addAll(jdbc.query("select m.id from trackit.users u join trackit.users m on m.id=u.manager_id join trackit.user_roles ur on ur.user_id=m.id join trackit.roles r on r.id=ur.role_id where u.id=? and m.status='ACTIVE' and r.name='MANAGER'",{r,_ -> r.uuid("id")},user)) }
                targets.forEach { events.emit(it,"SYSTEM","Alerta operativa",title,c.type,c.id,c.reference) }
            }
        }
    }
    private fun reader(id: UUID): InventoryAccess.Actor = access.actor(id).also {
        if(it.role !in setOf(RoleName.ADMIN,RoleName.IT_SUPPORT,RoleName.HR,RoleName.MANAGER)) throw ApiFailure(403,"FORBIDDEN","No tenés permisos para consultar alertas operativas.")
    }
    private fun scope(actor: InventoryAccess.Actor,args: MutableList<Any>): String = when(actor.role) {
        RoleName.ADMIN,RoleName.IT_SUPPORT -> "true"
        RoleName.HR -> "a.resource_type<>'REQUEST'"
        else -> { args.add(actor.user.id); "u.manager_id=?" }
    }
    private fun map(r: ResultSet,row: Int)=AlertResponse(r.uuid("id"),r.getString("kind"),r.getString("severity"),r.getString("title"),r.getString("description"),r.getString("resource_type"),r.uuid("resource_id"),r.getString("reference"),r.getObject("related_user_id",UUID::class.java),r.instant("occurred_at"),r.getTimestamp("resolved_at")?.toInstant(),r.getTimestamp("acknowledged_at")?.toInstant(),resourceHref(r.getString("resource_type")))
    private fun title(kind: String)=when(kind) {
        "LOW_STOCK" -> "Stock disponible bajo"; "RENEWAL_DUE" -> "Renovación próxima o vencida"
        "OFFBOARDING_RETURN_OVERDUE" -> "Devolución pendiente de egreso"; "SHIPMENT_OVERDUE" -> "Envío fuera de fecha"
        "SHIPMENT_STALE" -> "Envío pendiente de gestión"; "ASSET_LOST" -> "Activo marcado como perdido"
        "ASSET_POOR" -> "Activo en mal estado"; "INACTIVE_ASSIGNEE" -> "Activo asignado a usuario inactivo"
        "INACTIVE_ASSIGNED_ASSET" -> "Asignación activa con activo inactivo"; "REQUEST_PRIORITY" -> "Solicitud prioritaria abierta"
        else -> "Solicitud pendiente de aprobación"
    }
    private data class Candidate(val kind:String,val type:String,val id:UUID,val userId:UUID?,val severity:String,val reference:String,val occurred:Instant)
}
