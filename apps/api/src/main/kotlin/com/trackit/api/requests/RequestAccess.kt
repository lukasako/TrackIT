package com.trackit.api.requests

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.RoleName
import com.trackit.api.identity.User
import com.trackit.api.inventory.InventoryAccess
import com.trackit.api.inventory.inventorySearch
import jakarta.persistence.criteria.JoinType
import jakarta.persistence.criteria.Predicate
import org.springframework.data.jpa.domain.Specification
import org.springframework.stereotype.Component
import java.util.UUID

@Component
class RequestAccess(private val access: InventoryAccess) {
    fun actor(id: UUID, write: Boolean = false): InventoryAccess.Actor = access.actor(id, write)
    fun operator(actor: InventoryAccess.Actor): Boolean = actor.role in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)
    fun canRead(actor: InventoryAccess.Actor, request: ItRequest, own: Boolean = false): Boolean =
        request.requestedBy.id == actor.user.id || (!own && (operator(actor) ||
            (actor.role == RoleName.MANAGER && request.requestedBy.manager?.id == actor.user.id)))
    fun requireRead(actor: InventoryAccess.Actor, request: ItRequest, own: Boolean = false) {
        if (!canRead(actor, request, own)) throw ApiFailure(404, "NOT_FOUND", "Solicitud no encontrada.")
    }
    fun canDecide(actor: InventoryAccess.Actor, request: ItRequest): Boolean = actor.role == RoleName.MANAGER &&
        request.requiresApproval() && request.status == RequestStatus.PENDING_APPROVAL &&
        request.requestedBy.id != actor.user.id && request.requestedBy.manager?.id == actor.user.id

    fun canRequestApproval(actor: InventoryAccess.Actor, request: ItRequest): Boolean = operator(actor) &&
        request.type in RequestFlow.optionalApprovalTypes && request.approvalRequestedBy == null &&
        request.status in RequestFlow.approvalRequestStatuses

    fun scope(actor: InventoryAccess.Actor, own: Boolean = false, q: String? = null, type: RequestType? = null,
        status: RequestStatus? = null, requesterId: UUID? = null, assignedToId: UUID? = null, priority: RequestPriority? = null): Specification<ItRequest> {
        val term = inventorySearch(q)
        return Specification { root, _, cb ->
            val filters = mutableListOf<Predicate>()
            val requester = root.join<ItRequest, User>("requestedBy", JoinType.INNER)
            if (own || !operator(actor)) {
                val self = cb.equal(requester.get<UUID>("id"), actor.user.id)
                filters.add(if (!own && actor.role == RoleName.MANAGER) {
                    val manager = requester.join<User, User>("manager", JoinType.LEFT)
                    cb.or(self, cb.equal(manager.get<UUID>("id"), actor.user.id))
                } else self)
            }
            if (type != null) filters.add(cb.equal(root.get<RequestType>("type"), type))
            if (priority != null) filters.add(cb.equal(root.get<RequestPriority>("priority"), priority))
            if (status != null) filters.add(cb.equal(root.get<RequestStatus>("status"), status))
            if (requesterId != null) filters.add(cb.equal(requester.get<UUID>("id"), requesterId))
            if (assignedToId != null) filters.add(cb.equal(root.get<User>("assignedTo").get<UUID>("id"), assignedToId))
            if (term != null) {
                val name = cb.concat(cb.concat(requester.get<String>("firstName"), " "), requester.get<String>("lastName"))
                filters.add(cb.or(*listOf(root.get<String>("code"), root.get<String>("title"), root.get<String>("description"), requester.get<String>("email"), name)
                    .map { cb.like(cb.lower(it), term, '\\') }.toTypedArray()))
            }
            cb.and(*filters.toTypedArray())
        }
    }
}
