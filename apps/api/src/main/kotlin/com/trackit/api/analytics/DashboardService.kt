package com.trackit.api.analytics

import com.trackit.api.notifications.AlertService
import com.trackit.api.notifications.AlertSeverity
import com.trackit.api.notifications.AlertState
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

data class DashboardResponse(val generatedAt:java.time.Instant,val scopes:Map<String,String>,val metrics:Map<String,Map<String,Long>>,
    val distributions:Map<String,List<DistributionEntry>>)
data class DistributionEntry(val key:String,val label:String,val count:Long)

@Service
@Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
class DashboardService(private val jdbc:JdbcTemplate,private val queries:AnalyticsQueries,
    private val alerts:AlertService,private val clock:Clock) {
    fun summary(actorId:UUID):DashboardResponse {
        val actor=queries.actor(actorId)
        val assets=queries.report(actor,ReportKind.ASSETS,ReportFilter())
        val users=queries.report(actor,ReportKind.USERS,ReportFilter())
        val assignments=queries.report(actor,ReportKind.ASSIGNMENTS,ReportFilter())
        val requests=queries.report(actor,ReportKind.REQUESTS,ReportFilter())
        val today=LocalDate.ofInstant(clock.instant(),ZoneOffset.UTC)
        fun aggregate(query:ReportQuery,fields:Map<String,String>):Map<String,Long> = jdbc.query("select "+fields.entries.joinToString(",") { "${it.value} as \"${it.key}\"" }+" from ${query.from} where ${query.where}",{r,_ -> fields.keys.associateWith { r.getLong(it) }},*query.args.toTypedArray()).single()
        fun distribution(query:ReportQuery,key:String,label:String):List<DistributionEntry> = jdbc.query("select $key as key,$label as label,count(*) total from ${query.from} where ${query.where} group by $key,$label order by total desc,key",{r,_ -> DistributionEntry(r.getString("key"),r.getString("label"),r.getLong("total"))},*query.args.toTypedArray())
        val shipmentScope=queries.shipmentScope(actor)
        val shipmentQuery=ReportQuery("","trackit.shipments s join trackit.users u on u.id=s.user_id",shipmentScope.sql,shipmentScope.args,"")
        val lifecycleScope=queries.userScope(actor)
        val lifecycleQuery=ReportQuery("","trackit.employee_lifecycles p join trackit.users u on u.id=p.user_id",lifecycleScope.sql,lifecycleScope.args,"")
        val metrics=linkedMapOf(
            "assets" to aggregate(assets,linkedMapOf("total" to "count(*)","assigned" to "count(*) filter(where x.id is not null)","available" to "count(*) filter(where a.status='ACTIVE' and x.id is null and not trackit.asset_reserved_in_shipment(a.id))","reserved" to "count(*) filter(where trackit.asset_reserved_in_shipment(a.id))","inactive" to "count(*) filter(where a.status='INACTIVE')","lost" to "count(*) filter(where a.status='LOST')")),
            "users" to aggregate(users,linkedMapOf("total" to "count(*)","active" to "count(*) filter(where u.status='ACTIVE')","inactive" to "count(*) filter(where u.status='INACTIVE')")),
            "assignments" to aggregate(assignments,linkedMapOf("total" to "count(*)","active" to "count(*) filter(where x.returned_at is null)","returned" to "count(*) filter(where x.returned_at is not null)")),
            "requests" to aggregate(requests,linkedMapOf("total" to "count(*)","open" to "count(*) filter(where t.status in ('SUBMITTED','PENDING_APPROVAL','APPROVED','IN_PROGRESS','WAITING_USER'))","pendingApproval" to "count(*) filter(where t.status='PENDING_APPROVAL')")),
            "shipments" to aggregate(shipmentQuery,linkedMapOf("total" to "count(*)","open" to "count(*) filter(where s.status not in ('DELIVERED','CANCELLED'))","overdue" to "count(*) filter(where s.status not in ('DELIVERED','CANCELLED') and s.expected_delivery_date<date '$today')")),
            "lifecycles" to aggregate(lifecycleQuery,linkedMapOf("onboarding" to "count(*) filter(where p.type='ONBOARDING' and p.status='IN_PROGRESS')","offboarding" to "count(*) filter(where p.type='OFFBOARDING' and p.status='IN_PROGRESS')","pendingReturns" to "coalesce(sum(case when p.type='OFFBOARDING' and p.status='IN_PROGRESS' then (select count(*) from trackit.asset_assignments z where z.user_id=u.id and z.returned_at is null) else 0 end),0)"))
        )
        val renewalQuery=assets.copy(from=assets.from+" join trackit.asset_renewals renewal on renewal.asset_id=a.id",where="(${assets.where}) and renewal.renewed_at is null and renewal.cancelled_at is null")
        metrics["renewals"]=aggregate(renewalQuery,linkedMapOf("upcoming" to "count(*) filter(where renewal.due_date between date '$today' and date '${today.plusDays(30)}')","overdue" to "count(*) filter(where renewal.due_date<date '$today')"))
        metrics["alerts"]=mapOf("active" to alerts.list(actorId,AlertState.ACTIVE,null,null,0,1).totalElements,"unacknowledged" to alerts.list(actorId,AlertState.ACTIVE,null,false,0,1).totalElements,"critical" to alerts.list(actorId,AlertState.ACTIVE,AlertSeverity.CRITICAL,null,0,1).totalElements)
        val distributions=mapOf("assetCategories" to distribution(assets,"c.id::text","c.name"),"requestStatuses" to distribution(requests,"t.status","t.status"),"departments" to distribution(users,"coalesce(nullif(u.department,''),'Sin área')","coalesce(nullif(u.department,''),'Sin área')"))
        val manager=actor.role==com.trackit.api.identity.RoleName.MANAGER
        val scopes=mapOf("assets" to if(manager) "DIRECT_TEAM" else "GLOBAL","users" to if(manager) "DIRECT_TEAM" else "GLOBAL","assignments" to if(manager) "DIRECT_TEAM" else "GLOBAL","requests" to when(actor.role) { com.trackit.api.identity.RoleName.ADMIN,com.trackit.api.identity.RoleName.IT_SUPPORT -> "GLOBAL";com.trackit.api.identity.RoleName.MANAGER -> "OWN_AND_DIRECT_TEAM";else -> "OWN" },"shipments" to if(manager) "OWN_AND_DIRECT_TEAM" else "GLOBAL")
        return DashboardResponse(clock.instant(),scopes,metrics,distributions)
    }
}
