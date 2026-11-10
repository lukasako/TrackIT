package com.trackit.api.analytics

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.PageResponse
import com.trackit.api.inventory.InventoryAccess
import com.trackit.api.inventory.inventoryPage
import com.trackit.api.inventory.inventorySearch
import com.trackit.api.notifications.uuid
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.util.UUID

data class MapRecordResponse(val id:String,val resourceId:UUID,val kind:String,val title:String,val subtitle:String?,
    val detail:String?,val city:String?,val province:String?,val latitude:Double?,val longitude:Double?,val status:String,
    val subjectUserId:UUID?,val managerId:UUID?,val assignedUserId:UUID?,val assignedUserName:String?,val locationId:UUID?,
    val locationType:String?,val locationSource:String,val hasCoordinates:Boolean)
data class MapSummary(val total:Long,val users:Long,val assets:Long,val located:Long,val unlocated:Long)
data class MapLocationResponse(val id:UUID,val name:String,val type:String,val country:String,val province:String,
    val city:String,val address:String,val postalCode:String?,val latitude:Double?,val longitude:Double?,val status:String,
    val users:Long,val assets:Long)

@Service
@Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
class MapService(private val jdbc:JdbcTemplate,private val queries:AnalyticsQueries) {
    fun list(actorId:UUID,kind:MapKind?,located:Boolean?,q:String?,subjectUserId:UUID?,locationId:UUID?,page:Int,size:Int):PageResponse<MapRecordResponse> {
        val actor=queries.actor(actorId)
        inventoryPage(page,size,"title","asc",mapOf("title" to "title"))
        val query=filtered(actor,kind,located,q,subjectUserId,locationId)
        val total=requireNotNull(jdbc.queryForObject("select count(*) from (${query.sql}) m",Long::class.java,*query.args.toTypedArray()))
        val rows=jdbc.query("select * from (${query.sql}) m order by lower(title),id limit ? offset ?",::map,*(query.args+listOf(size,page.toLong()*size)).toTypedArray())
        return PageResponse(rows,page,size,total,((total+size-1)/size).toInt())
    }
    fun summary(actorId:UUID,kind:MapKind?,located:Boolean?,q:String?,subjectUserId:UUID?):MapSummary {
        val query=filtered(queries.actor(actorId),kind,located,q,subjectUserId,null)
        return jdbc.query("select count(*) total,count(*) filter(where kind='USER') users,count(*) filter(where kind='ASSET') assets,count(*) filter(where has_coordinates) located,count(*) filter(where not has_coordinates) unlocated from (${query.sql}) m",{r,_ -> MapSummary(r.getLong("total"),r.getLong("users"),r.getLong("assets"),r.getLong("located"),r.getLong("unlocated"))},*query.args.toTypedArray()).single()
    }
    fun detail(actorId:UUID,kind:MapKind,id:UUID):MapRecordResponse {
        val source=source(queries.actor(actorId))
        return jdbc.query("select * from (${source.sql}) m where kind=? and resource_id=?",::map,*(source.args+listOf(kind.name,id)).toTypedArray()).firstOrNull() ?: missing()
    }
    fun userAssets(actorId:UUID,id:UUID,page:Int,size:Int):PageResponse<MapRecordResponse> {
        detail(actorId,MapKind.USER,id)
        return list(actorId,MapKind.ASSET,null,null,id,null,page,size)
    }
    fun location(actorId:UUID,id:UUID):MapLocationResponse {
        val actor=queries.actor(actorId);val source=source(actor)
        val allowedSite=actor.role!=com.trackit.api.identity.RoleName.MANAGER
        val sql="""select l.*,v.users,v.assets from trackit.locations l cross join (select count(*) filter(where kind='USER') users,count(*) filter(where kind='ASSET') assets from (${source.sql}) m where location_id=?) v where l.id=? and (v.users+v.assets>0 or (? and l.type in ('OFFICE','WAREHOUSE') and l.status='ACTIVE'))"""
        return jdbc.query(sql,{r,_ ->
            val valid=validCoordinates(r)
            MapLocationResponse(r.uuid("id"),r.getString("name"),r.getString("type"),r.getString("country"),r.getString("province"),r.getString("city"),r.getString("address"),r.getString("postal_code"),if(valid) r.getDouble("latitude") else null,if(valid) r.getDouble("longitude") else null,r.getString("status"),r.getLong("users"),r.getLong("assets"))
        },*(source.args+listOf(id,id,allowedSite)).toTypedArray()).firstOrNull() ?: missing()
    }
    fun locations(actorId:UUID,q:String?,located:Boolean?,page:Int,size:Int):PageResponse<MapLocationResponse> {
        val actor=queries.actor(actorId);val base=source(actor)
        inventoryPage(page,size,"name","asc",mapOf("name" to "name"))
        val args=base.args.toMutableList()
        val counts="select location_id,count(*) filter(where kind='USER') users,count(*) filter(where kind='ASSET') assets from (${base.sql}) m where location_id is not null group by location_id"
        val from="from trackit.locations l left join ($counts) v on v.location_id=l.id"
        var where="(coalesce(v.users,0)+coalesce(v.assets,0)>0"
        if(actor.role!=com.trackit.api.identity.RoleName.MANAGER) where+=" or (l.type in ('OFFICE','WAREHOUSE') and l.status='ACTIVE')"
        where+=")"
        val valid="coalesce(l.status='ACTIVE' and l.latitude between -90 and 90 and l.longitude between -180 and 180,false)"
        located?.let { where+=" and $valid=?";args.add(it) }
        inventorySearch(q)?.let { term -> where+=" and (lower(l.name) like ? escape '\\' or lower(l.address) like ? escape '\\' or lower(l.city) like ? escape '\\')";args.addAll(List(3) { term }) }
        val count=requireNotNull(jdbc.queryForObject("select count(*) $from where $where",Long::class.java,*args.toTypedArray()))
        val rows=jdbc.query("select l.*,coalesce(v.users,0) users,coalesce(v.assets,0) assets $from where $where order by lower(l.name),l.id limit ? offset ?",{r,_ ->
            val has=validCoordinates(r)
            MapLocationResponse(r.uuid("id"),r.getString("name"),r.getString("type"),r.getString("country"),r.getString("province"),r.getString("city"),r.getString("address"),r.getString("postal_code"),if(has) r.getDouble("latitude") else null,if(has) r.getDouble("longitude") else null,r.getString("status"),r.getLong("users"),r.getLong("assets"))
        },*(args+listOf(size,page.toLong()*size)).toTypedArray())
        return PageResponse(rows,page,size,count,((count+size-1)/size).toInt())
    }
    fun locationRecords(actorId:UUID,id:UUID,kind:MapKind?,page:Int,size:Int):PageResponse<MapRecordResponse> {
        location(actorId,id)
        return list(actorId,kind,null,null,null,id,page,size)
    }
    private fun filtered(actor:InventoryAccess.Actor,kind:MapKind?,located:Boolean?,q:String?,user:UUID?,location:UUID?):SqlScope {
        val base=source(actor);val args=base.args.toMutableList();var where="true"
        kind?.let { where+=" and kind=?";args.add(it.name) }
        located?.let { where+=" and has_coordinates=?";args.add(it) }
        user?.let { where+=" and subject_user_id=?";args.add(it) }
        location?.let { where+=" and location_id=?";args.add(it) }
        inventorySearch(q)?.let { term ->
            where+=" and (lower(title) like ? escape '\\' or lower(subtitle) like ? escape '\\' or lower(detail) like ? escape '\\' or lower(city) like ? escape '\\' or lower(province) like ? escape '\\')"
            args.addAll(List(5) { term })
        }
        return SqlScope("select * from (${base.sql}) m where $where",args)
    }
    private fun source(actor:InventoryAccess.Actor):SqlScope {
        val users=queries.userScope(actor);val assets=queries.assetScope(actor)
        val coordinate="l.status='ACTIVE' and l.latitude between -90 and 90 and l.longitude between -180 and 180"
        val userSql="""select 'user:'||u.id id,u.id resource_id,'USER' kind,concat_ws(' ',u.first_name,u.last_name) title,concat_ws(' · ',u.department,u.position) subtitle,l.address detail,l.city,l.province,case when $coordinate then l.latitude end latitude,case when $coordinate then l.longitude end longitude,u.status,u.id subject_user_id,u.manager_id,null::uuid assigned_user_id,null::text assigned_user_name,l.id location_id,l.type location_type,'USER_REGISTERED' location_source,coalesce($coordinate,false) has_coordinates from trackit.users u left join trackit.locations l on l.id=u.location_id where ${users.sql}"""
        val assetSql="""select 'asset:'||a.id id,a.id resource_id,'ASSET' kind,a.name title,a.asset_tag||' · '||c.name subtitle,l.address detail,l.city,l.province,case when $coordinate then l.latitude end latitude,case when $coordinate then l.longitude end longitude,a.status,u.id subject_user_id,u.manager_id,u.id assigned_user_id,case when u.id is not null then concat_ws(' ',u.first_name,u.last_name) end assigned_user_name,l.id location_id,l.type location_type,case when x.id is not null then 'USER_REGISTERED' else 'ASSET_BASE' end location_source,coalesce($coordinate,false) has_coordinates from trackit.assets a join trackit.asset_categories c on c.id=a.category_id left join trackit.asset_assignments x on x.asset_id=a.id and x.returned_at is null left join trackit.users u on u.id=x.user_id left join trackit.locations l on l.id=case when x.id is not null then u.location_id else a.location_id end where ${assets.sql}"""
        return SqlScope("$userSql union all $assetSql",users.args+assets.args)
    }
    private fun validCoordinates(r:ResultSet)=r.getString("status")=="ACTIVE" && (r.getObject("latitude") as? Number)?.toDouble()?.let { it.isFinite() && it in -90.0..90.0 }==true && (r.getObject("longitude") as? Number)?.toDouble()?.let { it.isFinite() && it in -180.0..180.0 }==true
    private fun map(r:ResultSet,row:Int)=MapRecordResponse(r.getString("id"),r.uuid("resource_id"),r.getString("kind"),r.getString("title"),r.getString("subtitle"),r.getString("detail"),r.getString("city"),r.getString("province"),r.getObject("latitude")?.let { (it as Number).toDouble() },r.getObject("longitude")?.let { (it as Number).toDouble() },r.getString("status"),r.getObject("subject_user_id",UUID::class.java),r.getObject("manager_id",UUID::class.java),r.getObject("assigned_user_id",UUID::class.java),r.getString("assigned_user_name"),r.getObject("location_id",UUID::class.java),r.getString("location_type"),r.getString("location_source"),r.getBoolean("has_coordinates"))
    private fun missing():Nothing=throw ApiFailure(404,"NOT_FOUND","Ubicación o recurso no encontrado.")
}
