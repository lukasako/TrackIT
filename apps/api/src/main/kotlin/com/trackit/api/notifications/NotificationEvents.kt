package com.trackit.api.notifications

import com.trackit.api.mail.EmailQueue
import com.trackit.api.requests.*
import com.trackit.api.shipments.Shipment
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

@Component
@Transactional(propagation = Propagation.MANDATORY)
class NotificationEvents(private val jdbc: JdbcTemplate,private val email:EmailQueue) {
    fun operators(): List<UUID> = jdbc.query("select u.id from trackit.users u join trackit.user_roles ur on ur.user_id=u.id join trackit.roles r on r.id=ur.role_id where u.status='ACTIVE' and r.name in ('ADMIN','IT_SUPPORT')", { rs,_ -> rs.uuid("id") })
    fun request(actor: UUID, request: ItRequest, action: String) {
        val targets = mutableSetOf(request.requestedBy.id)
        request.assignedTo?.id?.let(targets::add)
        if (action == "REQUEST_CREATED" || action == "REQUEST_APPROVED" || action == "REQUEST_APPROVAL_REQUESTED") {
            if (request.status == RequestStatus.PENDING_APPROVAL) request.approvalManager?.id?.let(targets::add) else targets.addAll(operators())
        }
        if (action == "REQUEST_APPROVED" || action == "REQUEST_REJECTED") request.approvalRequestedBy?.id?.let(targets::add)
        if (action == "REQUEST_COMMENT_ADDED") request.requestedBy.manager?.id?.let(targets::add)
        targets.remove(actor)
        targets.forEach { user ->
            val canRead = jdbc.queryForObject("select exists(select 1 from trackit.users u join trackit.user_roles ur on ur.user_id=u.id join trackit.roles r on r.id=ur.role_id where u.id=? and u.status='ACTIVE' and (u.id=? or r.name in ('ADMIN','IT_SUPPORT') or (r.name='MANAGER' and u.id=?)))",Boolean::class.java,user,request.requestedBy.id,request.requestedBy.manager?.id) == true
            if (canRead) emit(user,"REQUEST","Novedades de tu solicitud","La solicitud ${request.code} tiene una actualización.","REQUEST",request.id,request.code,true)
        }
    }
    fun shipment(actor: UUID, shipment: Shipment) {
        (setOf(shipment.user.id,shipment.createdBy.id)-actor).forEach {
            emit(it,"SHIPMENT","Actualización de envío","El envío ${shipment.code} tiene una actualización.","SHIPMENT",shipment.id,shipment.code,true)
        }
    }
    fun asset(actor: UUID, user: UUID, assetId: UUID, code: String, returned: Boolean) {
        if (actor != user) emit(user,"ASSET",if(returned) "Devolución registrada" else "Asignación registrada","Se registró un movimiento del activo $code.","ASSET",assetId,code,true)
    }
    fun assetUnavailable(user: UUID, assetId: UUID, code: String, lost: Boolean) {
        val state = if (lost) "perdido" else "inactivo"
        emit(user, "ASSET", "Asignación finalizada", "El activo $code se marcó como $state y ya no está asignado a tu cuenta.", "ASSET", assetId, code, true)
    }
    fun lifecycle(actor:UUID,userId:UUID,id:UUID) {
        val targets=operators().toMutableSet()
        targets.addAll(jdbc.query("select u.id from trackit.users u join trackit.user_roles ur on ur.user_id=u.id join trackit.roles r on r.id=ur.role_id where u.status='ACTIVE' and (r.name='HR' or (r.name='MANAGER' and u.id=(select manager_id from trackit.users where id=?)))",{r,_ -> r.uuid("id")},userId))
        (targets-actor).forEach { emit(it,"SYSTEM","Actualización de proceso de empleado","Un proceso de empleado tiene una actualización.","EMPLOYEE_LIFECYCLE",id,"Proceso",true) }
    }
    fun emit(user: UUID, type: String, title: String, message: String, resourceType: String, resourceId: UUID, code: String, sendEmail:Boolean=false) {
        val id=UUID.randomUUID()
        val count=jdbc.update("insert into trackit.notifications (id,user_id,title,message,type,created_at,resource_type,resource_id,related_code) select ?,id,?,?,?,now(),?,?,? from trackit.users where id=? and status='ACTIVE'",id,title,message,type,resourceType,resourceId,code,user)
        if(count==0) return
        if(sendEmail) email.enqueue(id)
        jdbc.update("insert into trackit.push_deliveries (id,notification_id,device_id,device_revision,status,next_attempt_at,created_at) select gen_random_uuid(),?,d.id,d.revision,'PENDING',now(),now() from trackit.device_tokens d join trackit.auth_sessions s on s.id=d.session_id where d.user_id=? and d.enabled and s.user_id=d.user_id and s.revoked_at is null and s.expires_at>now() and s.client_type='MOBILE'",id,user)
    }
}
