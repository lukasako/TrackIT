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
import java.util.UUID

enum class NotificationType { REQUEST, SHIPMENT, ASSET, SYSTEM }
enum class NotificationFilter { ALL, UNREAD, READ }
data class NotificationResponse(val id: UUID, val recipientUserId: UUID, val type: String, val title: String,
    val message: String, val createdAt: Instant, val readAt: Instant?, val resourceType: String?, val resourceId: UUID?,
    val relatedCode: String?, val href: String?)
data class CountResponse(val count: Long)
internal fun resourceHref(type: String?): String? = when(type) {
    "ASSET" -> "/activos"; "ASSET_CATEGORY" -> "/activos"; "REQUEST" -> "/solicitudes"
    "SHIPMENT" -> "/envios"; "EMPLOYEE_LIFECYCLE" -> "/ciclo-empleado"; else -> null
}
internal fun ResultSet.uuid(name: String): UUID = getObject(name, UUID::class.java)
internal fun ResultSet.instant(name: String): Instant = getTimestamp(name).toInstant()

@Service
@Transactional(readOnly = true, isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
class NotificationService(private val jdbc: JdbcTemplate, private val access: InventoryAccess,
    private val lock: IdentityWriteLock, private val clock: Clock) {
    fun list(userId: UUID, filter: NotificationFilter, type: NotificationType?, q: String?, page: Int, size: Int): PageResponse<NotificationResponse> {
        access.actor(userId)
        inventoryPage(page, size, "createdAt", "desc", mapOf("createdAt" to "createdAt"))
        val args = mutableListOf<Any>(userId)
        var where = "user_id=?"
        if (filter != NotificationFilter.ALL) { where += " and is_read=?"; args.add(filter == NotificationFilter.READ) }
        if (type != null) { where += " and type=?"; args.add(type.name) }
        inventorySearch(q)?.let { where += " and (lower(title) like ? escape '\' or lower(message) like ? escape '\' or lower(related_code) like ? escape '\')"; args.addAll(listOf(it,it,it)) }
        val count = requireNotNull(jdbc.queryForObject("select count(*) from trackit.notifications where $where", Long::class.java, *args.toTypedArray()))
        val rows = jdbc.query("select * from trackit.notifications where $where order by created_at desc,id desc limit ? offset ?", ::map, *(args + listOf(size, page.toLong()*size)).toTypedArray())
        return PageResponse(rows,page,size,count,((count+size-1)/size).toInt())
    }
    fun detail(userId: UUID, id: UUID): NotificationResponse {
        access.actor(userId)
        return jdbc.query("select * from trackit.notifications where id=? and user_id=?", ::map, id,userId).firstOrNull() ?: missing()
    }
    fun unread(userId: UUID): CountResponse {
        access.actor(userId)
        return CountResponse(requireNotNull(jdbc.queryForObject("select count(*) from trackit.notifications where user_id=? and not is_read", Long::class.java,userId)))
    }
    @Transactional
    fun mark(userId: UUID, id: UUID, read: Boolean): NotificationResponse {
        lock.acquire(); access.actor(userId,true)
        detail(userId,id)
        jdbc.update("update trackit.notifications set is_read=?,read_at=case when ? then coalesce(read_at,greatest(created_at,?)) else null end where id=? and user_id=?", read,read,java.sql.Timestamp.from(clock.instant()),id,userId)
        return detail(userId,id)
    }
    @Transactional
    fun markAll(userId: UUID): CountResponse {
        lock.acquire(); access.actor(userId,true)
        return CountResponse(jdbc.update("update trackit.notifications set is_read=true,read_at=greatest(created_at,?) where user_id=? and not is_read",java.sql.Timestamp.from(clock.instant()),userId).toLong())
    }
    private fun map(rs: ResultSet, row: Int) = NotificationResponse(rs.uuid("id"),rs.uuid("user_id"),rs.getString("type"),rs.getString("title"),rs.getString("message"),rs.instant("created_at"),rs.getTimestamp("read_at")?.toInstant(),rs.getString("resource_type"),rs.getObject("resource_id",UUID::class.java),rs.getString("related_code"),resourceHref(rs.getString("resource_type")))
    private fun missing(): Nothing = throw ApiFailure(404,"NOT_FOUND","Notificación no encontrada.")
}
