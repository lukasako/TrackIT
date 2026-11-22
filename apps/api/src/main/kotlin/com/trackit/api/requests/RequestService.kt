package com.trackit.api.requests

import com.trackit.api.notifications.NotificationEvents
import com.trackit.api.shipments.ShipmentReservationGuard
import com.trackit.api.assignments.AssetAssignment
import com.trackit.api.identity.*
import com.trackit.api.inventory.*
import com.trackit.api.exception.ApiFailure
import com.trackit.api.traceability.AuditEntityType
import jakarta.persistence.criteria.Predicate
import jakarta.persistence.criteria.JoinType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.data.domain.PageRequest
import org.springframework.data.jpa.domain.Specification
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

@Service
@Transactional(readOnly = true)
class RequestService(private val requests: ItRequestRepository, private val references: RequestAssetRepository,
    private val comments: RequestCommentRepository, private val items: RequestItemRepository, private val categories: AssetCategoryRepository,
    private val assets: AssetRepository, private val users: UserRepository, private val jdbc: JdbcTemplate,
    private val roles: UserRoleRepository, private val access: RequestAccess, private val identityLock: IdentityWriteLock,
    private val notifications: NotificationEvents, private val trace: InventoryTrace, private val shipmentGuard: ShipmentReservationGuard, private val clock: Clock) {
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun list(actorId: UUID, own: Boolean, q: String?, type: RequestType?, status: RequestStatus?, requesterId: UUID?,
        assignedToId: UUID?, priority: RequestPriority?, page: Int, size: Int, sort: String, direction: String): PageResponse<RequestSummaryResponse> {
        val actor = access.actor(actorId)
        val result = requests.findAll(access.scope(actor, own, q, type, status, requesterId, assignedToId, priority),
            inventoryPage(page, size, sort, direction, mapOf("createdAt" to "createdAt", "updatedAt" to "updatedAt", "status" to "status", "code" to "code")))
        return PageResponse(result.content.map { RequestSummaryResponse(it, actor, access) }, result.number, result.size, result.totalElements, result.totalPages)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun detail(actorId: UUID, id: UUID, own: Boolean = false): RequestDetailResponse {
        val actor = access.actor(actorId)
        return response(read(actor, id, own), actor)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun comments(actorId: UUID, id: UUID, own: Boolean, page: Int, size: Int): PageResponse<RequestCommentResponse> {
        read(access.actor(actorId), id, own)
        inventoryPage(page, size, "createdAt", "asc", mapOf("createdAt" to "createdAt"))
        val result = comments.findByRequest_IdOrderByCreatedAtAscIdAsc(id, PageRequest.of(page, size))
        return PageResponse(result.content.map(::RequestCommentResponse), result.number, result.size, result.totalElements, result.totalPages)
    }

    fun history(actorId: UUID, id: UUID, page: Int, size: Int): PageResponse<InventoryHistoryResponse> {
        val actor = access.actor(actorId)
        requireOperator(actor)
        read(actor, id)
        return trace.history(AuditEntityType.REQUEST, id, page, size)
    }

    @Transactional
    fun create(actorId: UUID, input: CreateRequestInput, ownAssets: Boolean = false): RequestDetailResponse {
        val actor = writer(actorId)
        val manager = if (input.type in RequestFlow.assetTypes) manager(actor.user) else null
        val ids = assetIds(input.assetIds)
        if (input.type == RequestType.ASSET_CHANGE && ids.isEmpty()) throw ApiFailure(400, "MISSING_ASSETS", "Indicá el activo o los activos que querés cambiar.")
        val visible = ids.map { visibleAsset(actor, it, ownAssets) }
        val requested = validateItems(input)
        val number = requireNotNull(jdbc.queryForObject("select nextval('trackit.request_code_sequence')", Long::class.java))
        val request = requests.saveAndFlush(ItRequest(code = "SOL-${number.toString().padStart(4, '0')}", priority = input.priority, title = inventoryRequired(input.title), description = requiredBody(input.description),
            type = input.type, status = if (manager == null) RequestStatus.SUBMITTED else RequestStatus.PENDING_APPROVAL,
            requestedBy = actor.user, approvalManager = manager, createdAt = now()))
        references.saveAll(visible.map { RequestAsset(request = request, asset = it, createdAt = request.createdAt) })
        items.saveAll(requested.mapIndexed { index, item -> RequestItem(request = request, category = item.category,
            description = item.description, quantity = item.quantity, position = index) })
        event(actor, request, "REQUEST_CREATED", null, mapOf("status" to request.status, "type" to request.type, "requesterId" to actor.user.id, "code" to request.code, "priority" to request.priority, "approvalManagerId" to manager?.id, "itemCount" to requested.size))
        return response(request, actor)
    }

    @Transactional
    fun requestApproval(actorId: UUID, id: UUID, input: RequestApprovalInput): RequestDetailResponse {
        val actor = writer(actorId)
        requireOperator(actor)
        val request = locked(actor, id)
        if (!access.canRequestApproval(actor, request)) throw ApiFailure(409, "APPROVAL_NOT_ALLOWED", "Esta solicitud no admite otra petición de aprobación.")
        if (request.requestedBy.status != UserStatus.ACTIVE) throw ApiFailure(409, "INACTIVE_REQUESTER", "El solicitante debe estar activo.")
        val manager = manager(request.requestedBy)
        val reason = requiredBody(input.reason)
        val previous = request.status
        request.approvalRequestedBy = actor.user
        request.approvalManager = manager
        request.status = RequestStatus.PENDING_APPROVAL
        request.updatedAt = changedAt(request)
        comments.saveAndFlush(RequestComment(request = request, author = actor.user, message = reason, createdAt = request.updatedAt))
        event(actor, request, "REQUEST_APPROVAL_REQUESTED", mapOf("status" to previous), mapOf("status" to request.status, "approvalManagerId" to manager.id, "approvalRequestedById" to actor.user.id))
        return response(request, actor)
    }

    @Transactional
    fun decide(actorId: UUID, id: UUID, input: RequestDecisionInput): RequestDetailResponse {
        val actor = writer(actorId)
        if (actor.role != RoleName.MANAGER) forbidden()
        val request = locked(actor, id)
        if (request.requestedBy.id == actor.user.id) forbidden()
        if (request.requestedBy.manager?.id != actor.user.id) forbidden()
        if (!request.requiresApproval() || request.status != RequestStatus.PENDING_APPROVAL) throw ApiFailure(409, "DECISION_NOT_PENDING", "La solicitud no está pendiente de aprobación.")
        val approved = input.approved ?: throw ApiFailure(400, "VALIDATION_ERROR", "Indicá la decisión.")
        val reason = inventoryText(input.reason, true)
        if (!approved && reason == null) throw ApiFailure(400, "REJECTION_REASON_REQUIRED", "Indicá el motivo del rechazo.")
        if (approved && request.requestedBy.status != UserStatus.ACTIVE) throw ApiFailure(409, "INACTIVE_REQUESTER", "No se puede aprobar una solicitud para un usuario inactivo.")
        if (request.approvalManager?.id != actor.user.id) {
            val previousManager = request.approvalManager?.id
            request.approvalManager = actor.user
            event(actor, request, "REQUEST_APPROVAL_MANAGER_CHANGED", mapOf("approvalManagerId" to previousManager), mapOf("approvalManagerId" to actor.user.id))
        }
        request.rejectionReason = if (approved) null else reason
        val previous = request.status
        request.status = if (approved) RequestStatus.APPROVED else RequestStatus.REJECTED
        val now = changedAt(request)
        if (approved) {
            request.approvedBy = actor.user
            request.approvalDate = now
        }
        request.updatedAt = now
        if (reason != null) comments.saveAndFlush(RequestComment(request = request, author = actor.user, message = reason, createdAt = now))
        event(actor, request, if (approved) "REQUEST_APPROVED" else "REQUEST_REJECTED", mapOf("status" to previous), mapOf("status" to request.status))
        return response(request, actor)
    }

    @Transactional
    fun state(actorId: UUID, id: UUID, input: RequestStateInput): RequestDetailResponse {
        val actor = writer(actorId)
        requireOperator(actor)
        val request = locked(actor, id)
        if (input.status == request.status) return response(request, actor)
        if (input.status !in RequestFlow.workTransitions[request.status].orEmpty()) throw ApiFailure(409, "INVALID_TRANSITION", "La transición no está permitida para el estado actual.")
        if (input.status in setOf(RequestStatus.RESOLVED, RequestStatus.CLOSED)) shipmentGuard.requireNoOpenForRequest(id)
        val previous = request.status
        val previousAgent = request.assignedTo?.id
        request.status = input.status
        val now = changedAt(request)
        request.updatedAt = now
        if (input.status == RequestStatus.RESOLVED) request.resolvedAt = now
        if (input.status == RequestStatus.IN_PROGRESS) {
            request.resolvedAt = null
            if (request.assignedTo?.let { eligibleAgent(it) } != true) request.assignedTo = actor.user
        }
        event(actor, request, "REQUEST_STATUS_CHANGED", mapOf("status" to previous, "assignedToId" to previousAgent), mapOf("status" to request.status, "assignedToId" to request.assignedTo?.id))
        return response(request, actor)
    }

    @Transactional
    fun cancel(actorId: UUID, id: UUID): RequestDetailResponse {
        val actor = writer(actorId)
        val request = locked(actor, id)
        if (request.requestedBy.id != actor.user.id) forbidden()
        if (request.status == RequestStatus.CANCELLED) return response(request, actor)
        if (request.status !in RequestFlow.cancellable) throw ApiFailure(409, "INVALID_TRANSITION", "Solo podés cancelar una solicitud propia antes de comenzar su gestión.")
        shipmentGuard.requireNoFulfillmentForCancellation(id)
        val previous = request.status
        request.status = RequestStatus.CANCELLED
        request.updatedAt = changedAt(request)
        event(actor, request, "REQUEST_CANCELLED", mapOf("status" to previous), mapOf("status" to request.status))
        return response(request, actor)
    }

    @Transactional
    fun assign(actorId: UUID, id: UUID, input: RequestAssigneeInput): RequestDetailResponse {
        val actor = writer(actorId)
        requireOperator(actor)
        val request = locked(actor, id)
        if (request.status !in RequestFlow.assignable) throw ApiFailure(409, "REQUEST_NOT_ASSIGNABLE", "La solicitud no admite asignación operativa en su estado actual.")
        val agent = users.findLockedById(input.assignedToId) ?: throw ApiFailure(400, "INVALID_AGENT", "El responsable indicado no existe.")
        if (!eligibleAgent(agent)) throw ApiFailure(400, "INVALID_AGENT", "Seleccioná un ADMIN o Soporte IT activo.")
        if (request.assignedTo?.id != agent.id) {
            val previous = request.assignedTo?.id
            request.assignedTo = agent
            request.updatedAt = changedAt(request)
            event(actor, request, "REQUEST_ASSIGNEE_CHANGED", mapOf("assignedToId" to previous), mapOf("assignedToId" to agent.id))
        }
        return response(request, actor)
    }

    @Transactional
    fun comment(actorId: UUID, id: UUID, input: RequestCommentInput, own: Boolean = false): RequestCommentResponse {
        val actor = writer(actorId)
        val request = locked(actor, id)
        access.requireRead(actor, request, own)
        if (request.status in RequestFlow.terminal) throw ApiFailure(409, "REQUEST_CLOSED", "La solicitud no admite nuevos comentarios.")
        val comment = comments.saveAndFlush(RequestComment(request = request, author = actor.user, message = requiredBody(input.body), createdAt = changedAt(request)))
        request.updatedAt = comment.createdAt
        event(actor, request, "REQUEST_COMMENT_ADDED", null, mapOf("commentId" to comment.id))
        return RequestCommentResponse(comment)
    }

    fun itemCategories(actorId: UUID, q: String?, page: Int, size: Int): PageResponse<RequestCategoryResponse> {
        access.actor(actorId)
        val term = inventorySearch(q)
        val spec = Specification<AssetCategory> { root, _, cb ->
            val active = cb.isTrue(root.get("active"))
            if (term == null) active else cb.and(active, cb.like(cb.lower(root.get("name")), term, '\\'))
        }
        val result = categories.findAll(spec, inventoryPage(page, size, "name", "asc", mapOf("name" to "name")))
        return PageResponse(result.content.map(::RequestCategoryResponse), result.number, result.size, result.totalElements, result.totalPages)
    }

    private class ValidItem(val category: AssetCategory, val description: String, val quantity: Int)
    private fun validateItems(input: CreateRequestInput): List<ValidItem> {
        if (input.requestedItems.size > 50 || input.requestedItems.any { it == null }) throw ApiFailure(400, "INVALID_ITEMS", "Indicá hasta 50 artículos válidos.")
        if (input.type !in RequestFlow.assetTypes && input.requestedItems.isNotEmpty()) throw ApiFailure(400, "INVALID_ITEMS", "Las necesidades de equipamiento requieren una solicitud de activos con aprobación.")
        if (input.type == RequestType.NEW_ASSET && input.requestedItems.isEmpty()) throw ApiFailure(400, "MISSING_ITEMS", "Agregá al menos un artículo solicitado.")
        val requested = input.requestedItems.filterNotNull()
        val selected = requested.map { it.categoryId }.distinct().sorted().associateWith { id ->
            val category = categories.findLockedById(id) ?: throw ApiFailure(400, "INVALID_CATEGORY", "La categoría solicitada no existe.")
            if (!category.active) throw ApiFailure(400, "INACTIVE_CATEGORY", "Seleccioná una categoría activa para la solicitud.")
            category
        }
        return requested.map {
            if (it.quantity !in 1..20) throw ApiFailure(400, "INVALID_QUANTITY", "La cantidad por artículo debe estar entre 1 y 20.")
            ValidItem(requireNotNull(selected[it.categoryId]), requiredBody(it.description), it.quantity)
        }
    }

    private fun writer(id: UUID): InventoryAccess.Actor {
        identityLock.acquire()
        return access.actor(id, true)
    }
    private fun read(actor: InventoryAccess.Actor, id: UUID, own: Boolean = false): ItRequest = requests.findOne(access.scope(actor, own).and { root, _, cb -> cb.equal(root.get<UUID>("id"), id) }).orElseThrow { notFound() }
    private fun locked(actor: InventoryAccess.Actor, id: UUID): ItRequest {
        val request = requests.findLockedById(id) ?: throw notFound()
        access.requireRead(actor, request)
        return request
    }
    private fun response(request: ItRequest, actor: InventoryAccess.Actor): RequestDetailResponse = RequestDetailResponse(request, actor, access,
        references.findByRequest_IdOrderByCreatedAtAscIdAsc(request.id), items.findByRequest_IdOrderByPositionAsc(request.id), comments.countByRequest_Id(request.id))
    private fun requiredBody(value: String): String = inventoryText(value, true) ?: throw ApiFailure(400, "VALIDATION_ERROR", "Completá el texto requerido.")
    private fun manager(user: User): User {
        val manager = user.manager ?: throw ApiFailure(409, "MANAGER_REQUIRED", "Tu cuenta necesita un responsable para solicitar equipamiento.")
        if (manager.id == user.id || manager.status != UserStatus.ACTIVE || roles.findByUser_Id(manager.id)?.role?.name != RoleName.MANAGER) {
            throw ApiFailure(409, "INVALID_MANAGER", "Tu responsable debe estar activo y tener rol Manager.")
        }
        return manager
    }
    private fun eligibleAgent(user: User): Boolean = user.status == UserStatus.ACTIVE && roles.findByUser_Id(user.id)?.role?.name in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)
    private fun assetIds(input: List<UUID?>): List<UUID> {
        if (input.size > 50 || input.any { it == null } || input.distinct().size != input.size) throw ApiFailure(400, "INVALID_ASSETS", "Indicá hasta 50 activos diferentes con identificadores válidos.")
        return input.filterNotNull()
    }
    private fun visibleAsset(actor: InventoryAccess.Actor, id: UUID, own: Boolean = false): Asset {
        val spec = Specification<Asset> { root, query, cb ->
            val predicates = mutableListOf<Predicate>(cb.equal(root.get<UUID>("id"), id))
            if (own || (!access.operator(actor) && actor.role != RoleName.HR)) {
                val sq = requireNotNull(query).subquery(UUID::class.java)
                val assignment = sq.from(AssetAssignment::class.java)
                val recipient = assignment.join<AssetAssignment, User>("user", JoinType.INNER)
                var scope: Predicate = cb.equal(recipient.get<UUID>("id"), actor.user.id)
                if (!own && actor.role == RoleName.MANAGER) scope = cb.or(scope, cb.equal(recipient.join<User, User>("manager", JoinType.LEFT).get<UUID>("id"), actor.user.id))
                sq.select(assignment.get("id")).where(cb.equal(assignment.get<Asset>("asset").get<UUID>("id"), id), cb.isNull(assignment.get<Instant>("returnedAt")), scope)
                predicates.add(cb.exists(sq))
            }
            cb.and(*predicates.toTypedArray())
        }
        return assets.findOne(spec).orElseThrow { ApiFailure(404, "ASSET_NOT_FOUND", "Activo no disponible dentro de tu alcance.") }
    }
    private fun requireOperator(actor: InventoryAccess.Actor) { if (!access.operator(actor)) forbidden() }
    private fun event(actor: InventoryAccess.Actor, request: ItRequest, action: String, old: Any?, new: Any?) {
        trace.record(actor, AuditEntityType.REQUEST, request.id, action, old, new)
        if(action != "REQUEST_APPROVAL_MANAGER_CHANGED") notifications.request(actor.user.id,request,action)
    }
    private fun changedAt(request: ItRequest): Instant = maxOf(now(), request.updatedAt)
    private fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)
    private fun notFound() = ApiFailure(404, "NOT_FOUND", "Solicitud no encontrada.")
    private fun forbidden(): Nothing = throw ApiFailure(403, "FORBIDDEN", "No tenés permisos para esta acción de la solicitud.")
}
