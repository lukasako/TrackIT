package com.trackit.api.shipments

import com.trackit.api.notifications.NotificationEvents
import com.trackit.api.assignments.*
import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.*
import com.trackit.api.inventory.*
import com.trackit.api.lifecycle.*
import com.trackit.api.locations.*
import com.trackit.api.requests.*
import com.trackit.api.traceability.AuditEntityType
import jakarta.persistence.criteria.JoinType
import jakarta.persistence.criteria.Predicate
import org.springframework.data.domain.PageRequest
import org.springframework.data.domain.Sort
import org.springframework.data.jpa.domain.Specification
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.UUID

@Service
@Transactional(readOnly = true)
class ShipmentService(private val shipments: ShipmentRepository, private val lines: ShipmentAssetRepository,
    private val receipts: ShipmentReceiptRepository, private val received: ShipmentReceiptItemRepository,
    private val lifecycleLinks: LifecycleShipmentRepository, private val lifecycles: EmployeeLifecycleRepository,
    private val lifecycleAssignments: LifecycleAssignmentRepository, private val assignments: AssetAssignmentRepository,
    private val movements: AssignmentService, private val requests: ItRequestRepository, private val assets: AssetRepository,
    private val users: UserRepository, private val locations: LocationRepository, private val access: InventoryAccess,
    private val identityLock: IdentityWriteLock, private val reservations: ShipmentReservationGuard,
    private val notifications: NotificationEvents, private val trace: InventoryTrace, private val jdbc: JdbcTemplate, private val clock: Clock) {
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun list(actorId: UUID, own: Boolean, q: String?, status: ShipmentStatus?, method: DeliveryMethod?, direction: ShipmentDirection?,
        purpose: ShipmentPurpose?, recipientId: UUID?, page: Int, size: Int): PageResponse<ShipmentSummaryResponse> {
        val actor = access.actor(actorId)
        val result = shipments.findAll(scope(actor, own, q, status, method, direction, purpose, recipientId), page(page, size))
        return summaries(result)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun detail(actorId: UUID, id: UUID, own: Boolean = false): ShipmentDetailResponse = response(read(access.actor(actorId), id, own))

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun receiptList(actorId: UUID, id: UUID, own: Boolean, page: Int, size: Int): PageResponse<ShipmentReceiptResponse> {
        read(access.actor(actorId), id, own)
        val result = receipts.findByShipment_IdOrderByReceivedAtAscIdAsc(id,
            inventoryPage(page, size, "receivedAt", "asc", mapOf("receivedAt" to "receivedAt")))
        val items = if (result.isEmpty) emptyMap() else received.findByReceipt_IdIn(result.content.map { it.id }).groupBy { it.receipt.id }
        return PageResponse(result.content.map { ShipmentReceiptResponse(it, items[it.id].orEmpty()) }, result.number, result.size, result.totalElements, result.totalPages)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun forLifecycle(actorId: UUID, id: UUID, page: Int, size: Int): PageResponse<ShipmentSummaryResponse> {
        val actor = access.actor(actorId)
        if (actor.role !in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT, RoleName.HR, RoleName.MANAGER)) forbidden()
        val lifecycle = lifecycles.findById(id).orElseThrow { ApiFailure(404, "NOT_FOUND", "Proceso no encontrado.") }
        if (actor.role == RoleName.MANAGER && lifecycle.user.manager?.id != actor.user.id) throw ApiFailure(404, "NOT_FOUND", "Proceso no encontrado.")
        val filter = scope(actor).and { root, query, cb ->
            val sq = requireNotNull(query).subquery(UUID::class.java)
            val link = sq.from(LifecycleShipment::class.java)
            sq.select(link.get("id")).where(cb.equal(link.get<Shipment>("shipment").get<UUID>("id"), root.get<UUID>("id")), cb.equal(link.get<EmployeeLifecycle>("lifecycle").get<UUID>("id"), id))
            cb.exists(sq)
        }
        return summaries(shipments.findAll(filter, page(page, size)))
    }

    fun history(actorId: UUID, id: UUID, page: Int, size: Int): PageResponse<InventoryHistoryResponse> {
        val actor = access.manager(actorId)
        read(actor, id)
        return trace.history(AuditEntityType.SHIPMENT, id, page, size)
    }

    fun sites(actorId: UUID, q: String?, page: Int, size: Int): PageResponse<ShipmentLocationResponse> {
        access.manager(actorId)
        val term = inventorySearch(q)
        val filter = Specification<Location> { root, _, cb ->
            val allowed = cb.and(cb.equal(root.get<String>("status"), "ACTIVE"), root.get<LocationType>("type").`in`(listOf(LocationType.OFFICE, LocationType.WAREHOUSE)))
            if (term == null) allowed else cb.and(allowed, cb.like(cb.lower(root.get("name")), term, '\\'))
        }
        val result = locations.findAll(filter, inventoryPage(page, size, "name", "asc", mapOf("name" to "name")))
        return PageResponse(result.content.map(::ShipmentLocationResponse), result.number, result.size, result.totalElements, result.totalPages)
    }

    @Transactional
    fun create(actorId: UUID, input: CreateShipmentInput): ShipmentDetailResponse {
        val actor = operator(actorId)
        validatePurpose(input.purpose, input.direction)
        val user = users.findLockedById(input.recipientId) ?: throw ApiFailure(400, "INVALID_RECIPIENT", "El destinatario no existe.")
        if (input.direction == ShipmentDirection.OUTBOUND && user.status != UserStatus.ACTIVE) throw ApiFailure(409, "INACTIVE_RECIPIENT", "La entrega de equipos requiere un destinatario activo.")
        val site = locations.findById(input.siteLocationId).orElseThrow { ApiFailure(400, "INVALID_SITE", "La oficina o depósito no existe.") }
        if (site.type == LocationType.HOME || (input.deliveryMethod == DeliveryMethod.OFFICE_PICKUP && site.type != LocationType.OFFICE)) throw ApiFailure(400, "INVALID_SITE", "Seleccioná una oficina para retiro presencial o una sede logística para envíos.")
        validateLocation(site)
        val home = if (input.deliveryMethod == DeliveryMethod.SHIPMENT) user.location ?: throw ApiFailure(400, "RECIPIENT_LOCATION_REQUIRED", "El destinatario necesita una ubicación registrada.") else site
        validateLocation(home)
        val origin = if (input.direction == ShipmentDirection.RETURN) home else site
        val destination = if (input.direction == ShipmentDirection.RETURN) site else home
        val ids = input.assetIds.filterNotNull()
        if (ids.isEmpty() || ids.size != input.assetIds.size || ids.size > 50 || ids.distinct().size != ids.size) throw ApiFailure(400, "INVALID_ASSETS", "Indicá entre 1 y 50 activos diferentes.")
        val selected = ids.sorted().associateWith { id -> assets.findLockedById(id) ?: throw ApiFailure(404, "ASSET_NOT_FOUND", "Activo no encontrado.") }
        selected.values.forEach { asset ->
            reservations.requireFree(asset.id)
            val assignment = assignments.findByAsset_IdAndReturnedAtIsNull(asset.id)
            if (input.direction == ShipmentDirection.OUTBOUND) {
                if (asset.status != AssetStatus.ACTIVE || assignment != null) throw ApiFailure(409, "ASSET_UNAVAILABLE", "Uno de los activos no está disponible para entrega.")
                if (asset.location.id != site.id) throw ApiFailure(400, "INVALID_ORIGIN", "Todos los activos deben tener su ubicación base en la sede seleccionada.")
            } else if (assignment?.user?.id != user.id) throw ApiFailure(409, "INVALID_RETURN_ASSET", "El activo no tiene una asignación abierta al usuario de devolución.")
        }
        val request = input.requestId?.let { request(it, user.id, input.purpose) }
        val lifecycle = input.lifecycleId?.let { lifecycle(it, user.id, input.purpose, input.direction) }
        val tracking = tracking(input.deliveryMethod, input.trackingNumber)
        val number = requireNotNull(jdbc.queryForObject("select nextval('trackit.shipment_code_sequence')", Long::class.java))
        val created = now()
        val shipment = shipments.saveAndFlush(Shipment(code = "ENV-${created.atZone(ZoneOffset.UTC).year}-${number.toString().padStart(4, '0')}",
            deliveryMethod = input.deliveryMethod, direction = input.direction, purpose = input.purpose, user = user, createdBy = actor.user,
            origin = origin, destination = destination, request = request, trackingNumber = tracking, expectedDeliveryDate = input.expectedDeliveryDate,
            comments = inventoryText(input.notes, true), createdAt = created))
        lines.saveAllAndFlush(ids.map { ShipmentAsset(shipment = shipment, asset = requireNotNull(selected[it]), createdAt = created) })
        if (lifecycle != null) {
            lifecycleLinks.saveAndFlush(LifecycleShipment(lifecycle = lifecycle, shipment = shipment))
            trace.record(actor, AuditEntityType.EMPLOYEE_LIFECYCLE, lifecycle.id, "LIFECYCLE_SHIPMENT_LINKED", null, mapOf("shipmentId" to shipment.id))
        }
        event(actor, shipment, "SHIPMENT_CREATED", null, mapOf("status" to shipment.status, "direction" to shipment.direction, "recipientId" to user.id, "assetIds" to ids, "requestId" to request?.id))
        return response(shipment)
    }

    @Transactional
    fun update(actorId: UUID, id: UUID, input: UpdateShipmentInput): ShipmentDetailResponse {
        val actor = operator(actorId)
        val shipment = locked(id)
        if (shipment.status in terminal) closed()
        val tracking = tracking(shipment.deliveryMethod, input.trackingNumber)
        val notes = inventoryText(input.notes, true)
        val fields = listOfNotNull("trackingNumber".takeIf { tracking != shipment.trackingNumber }, "expectedDeliveryDate".takeIf { input.expectedDeliveryDate != shipment.expectedDeliveryDate }, "notes".takeIf { notes != shipment.comments })
        if (fields.isNotEmpty()) {
            shipment.trackingNumber = tracking
            shipment.expectedDeliveryDate = input.expectedDeliveryDate
            shipment.comments = notes
            shipment.updatedAt = changedAt(shipment)
            event(actor, shipment, "SHIPMENT_UPDATED", null, mapOf("fields" to fields))
        }
        return response(shipment)
    }

    @Transactional
    fun state(actorId: UUID, id: UUID, input: ShipmentStateInput): ShipmentDetailResponse {
        val actor = operator(actorId)
        val shipment = locked(id)
        if (input.status == shipment.status) return response(shipment)
        val allowed = when (shipment.status) {
            ShipmentStatus.PENDING -> setOf(ShipmentStatus.APPROVED, ShipmentStatus.CANCELLED)
            ShipmentStatus.APPROVED -> setOf(ShipmentStatus.PREPARING, ShipmentStatus.CANCELLED)
            ShipmentStatus.PREPARING -> if (shipment.deliveryMethod == DeliveryMethod.SHIPMENT) setOf(ShipmentStatus.IN_TRANSIT, ShipmentStatus.CANCELLED) else setOf(ShipmentStatus.CANCELLED)
            else -> emptySet()
        }
        if (input.status !in allowed) throw ApiFailure(409, "INVALID_TRANSITION", "El estado no admite esa transición. La entrega se registra mediante recepciones reales.")
        if (input.status != ShipmentStatus.CANCELLED) {
            if (shipment.direction == ShipmentDirection.OUTBOUND && shipment.user.status != UserStatus.ACTIVE) throw ApiFailure(409, "INACTIVE_RECIPIENT", "El destinatario debe estar activo para la entrega.")
            shipment.request?.let { request(it.id, shipment.user.id, shipment.purpose) }
        }
        val previous = shipment.status
        shipment.status = input.status
        shipment.updatedAt = changedAt(shipment)
        event(actor, shipment, "SHIPMENT_STATUS_CHANGED", mapOf("status" to previous), mapOf("status" to shipment.status))
        return response(shipment)
    }

    @Transactional
    fun receive(actorId: UUID, id: UUID, input: CreateReceiptInput): ShipmentReceiptResponse {
        val actor = operator(actorId)
        val shipment = locked(id)
        val ready = shipment.status == ShipmentStatus.PARTIALLY_DELIVERED ||
            (shipment.deliveryMethod == DeliveryMethod.OFFICE_PICKUP && shipment.status == ShipmentStatus.PREPARING) ||
            (shipment.deliveryMethod == DeliveryMethod.SHIPMENT && shipment.status == ShipmentStatus.IN_TRANSIT)
        if (!ready) throw ApiFailure(409, "SHIPMENT_NOT_RECEIVABLE", "El envío no está listo para registrar una recepción.")
        val requested = input.items.filterNotNull()
        if (requested.isEmpty() || requested.size != input.items.size || requested.size > 50 || requested.map { it.shipmentAssetId }.distinct().size != requested.size) throw ApiFailure(400, "INVALID_RECEIPT", "Confirmá entre 1 y 50 renglones diferentes del envío.")
        val allLines = lines.findByShipment_IdOrderByCreatedAtAscIdAsc(id)
        val byId = allLines.associateBy { it.id }
        val done = received.findByShipmentId(id).map { it.shipmentAsset.id }.toSet()
        if (requested.any { it.shipmentAssetId !in byId }) throw ApiFailure(400, "INVALID_SHIPMENT_ASSET", "Uno de los renglones no pertenece al envío.")
        if (requested.any { it.shipmentAssetId in done }) throw ApiFailure(409, "ALREADY_RECEIVED", "Uno de los equipos ya tiene recepción registrada.")
        val selected = requested.associate { it.shipmentAssetId to requireNotNull(byId[it.shipmentAssetId]) }
        selected.values.sortedBy { it.asset.id }.forEach { assets.findLockedById(it.asset.id) ?: throw ApiFailure(404, "ASSET_NOT_FOUND", "Activo no encontrado.") }
        val contexts = lifecycleLinks.findByShipment_Id(id).map { it.lifecycle }
        if (contexts.any { it.status != LifecycleStatus.IN_PROGRESS }) throw ApiFailure(409, "PROCESS_CLOSED", "El proceso vinculado no está en curso.")
        shipment.request?.let { request(it.id, shipment.user.id, shipment.purpose) }
        if (shipment.direction == ShipmentDirection.OUTBOUND && shipment.user.status != UserStatus.ACTIVE) throw ApiFailure(409, "INACTIVE_RECIPIENT", "No se puede asignar equipamiento a un destinatario inactivo.")
        val previous = shipment.status
        val receipt = receipts.saveAndFlush(ShipmentReceipt(shipment = shipment, receivedAt = changedAt(shipment), recordedBy = actor.user, notes = inventoryText(input.notes, true)))
        val receiptItems = requested.map { ShipmentReceiptItem(receipt = receipt, shipmentId = id, shipmentAsset = requireNotNull(selected[it.shipmentAssetId]), condition = it.condition, notes = inventoryText(it.notes, true)) }
        received.saveAllAndFlush(receiptItems)
        val movementIds = receiptItems.map { item ->
            val asset = item.shipmentAsset.asset
            val assignmentId = if (shipment.direction == ShipmentDirection.OUTBOUND) {
                if (asset.status != AssetStatus.ACTIVE || assignments.findByAsset_IdAndReturnedAtIsNull(asset.id) != null) throw ApiFailure(409, "ASSET_UNAVAILABLE", "El activo ya no está disponible para asignar.")
                val oldCondition = asset.condition
                asset.condition = item.condition
                if (oldCondition != item.condition) trace.record(actor, AuditEntityType.ASSET, asset.id, "ASSET_RECEIPT_CONDITION_CHANGED", mapOf("condition" to oldCondition), mapOf("condition" to asset.condition, "receiptId" to receipt.id))
                movements.create(actorId, CreateAssignmentInput(asset.id, shipment.user.id, "Recepción de ${shipment.code}.")).id
            } else {
                val assignment = assignments.findByAsset_IdAndReturnedAtIsNull(asset.id) ?: throw ApiFailure(409, "INVALID_RETURN_ASSET", "El activo ya no tiene una asignación abierta.")
                if (assignment.user.id != shipment.user.id) throw ApiFailure(409, "INVALID_RETURN_ASSET", "La asignación de devolución ya no corresponde al destinatario.")
                movements.returnAsset(actorId, assignment.id, ReturnAssignmentInput(item.condition, item.notes, shipment.destination.id)).id
            }
            contexts.forEach { lifecycle ->
                if (lifecycleAssignments.findByLifecycle_IdAndAssignment_Id(lifecycle.id, assignmentId) == null) {
                    lifecycleAssignments.saveAndFlush(LifecycleAssignment(lifecycle = lifecycle, assignment = assignments.findById(assignmentId).orElseThrow()))
                }
            }
            assignmentId
        }
        val count = done.size + receiptItems.size
        shipment.status = if (count == allLines.size) ShipmentStatus.DELIVERED else ShipmentStatus.PARTIALLY_DELIVERED
        shipment.deliveredAt = if (shipment.status == ShipmentStatus.DELIVERED) receipt.receivedAt else null
        shipment.updatedAt = receipt.receivedAt
        event(actor, shipment, "SHIPMENT_RECEIVED", mapOf("status" to previous), mapOf("status" to shipment.status, "receiptId" to receipt.id, "receivedCount" to count, "assignmentIds" to movementIds))
        contexts.forEach { trace.record(actor, AuditEntityType.EMPLOYEE_LIFECYCLE, it.id, "LIFECYCLE_SHIPMENT_RECEIVED", null, mapOf("shipmentId" to id, "receiptId" to receipt.id, "assignmentIds" to movementIds)) }
        return ShipmentReceiptResponse(receipt, receiptItems)
    }

    private fun request(id: UUID, userId: UUID, purpose: ShipmentPurpose): ItRequest {
        val request = requests.findById(id).orElseThrow { ApiFailure(400, "INVALID_REQUEST", "La solicitud no existe.") }
        val expected = if (purpose == ShipmentPurpose.ASSET_CHANGE) RequestType.ASSET_CHANGE else RequestType.NEW_ASSET
        if (purpose !in setOf(ShipmentPurpose.ASSET_CHANGE, ShipmentPurpose.NEW_ASSET, ShipmentPurpose.EXTRA_ASSET) || request.type != expected || request.requestedBy.id != userId) throw ApiFailure(400, "INVALID_REQUEST", "La solicitud no coincide con el destinatario o la finalidad.")
        if (request.status !in setOf(RequestStatus.APPROVED, RequestStatus.IN_PROGRESS, RequestStatus.WAITING_USER)) throw ApiFailure(409, "REQUEST_NOT_APPROVED", "La solicitud debe estar aprobada y en gestión para vincular logística.")
        return request
    }
    private fun lifecycle(id: UUID, userId: UUID, purpose: ShipmentPurpose, direction: ShipmentDirection): EmployeeLifecycle {
        val lifecycle = lifecycles.findById(id).orElseThrow { ApiFailure(400, "INVALID_LIFECYCLE", "El proceso no existe.") }
        val expected = if (direction == ShipmentDirection.RETURN) LifecycleType.OFFBOARDING else LifecycleType.ONBOARDING
        val expectedPurpose = if (expected == LifecycleType.ONBOARDING) ShipmentPurpose.ONBOARDING else ShipmentPurpose.OFFBOARDING
        if (lifecycle.user.id != userId || lifecycle.type != expected || purpose != expectedPurpose) throw ApiFailure(400, "INVALID_LIFECYCLE", "El proceso no coincide con el destinatario o la finalidad.")
        if (lifecycle.status != LifecycleStatus.IN_PROGRESS) throw ApiFailure(409, "PROCESS_CLOSED", "El proceso debe estar en curso.")
        return lifecycle
    }
    private fun validatePurpose(purpose: ShipmentPurpose, direction: ShipmentDirection) {
        if ((purpose == ShipmentPurpose.OFFBOARDING && direction != ShipmentDirection.RETURN) || (purpose in setOf(ShipmentPurpose.ONBOARDING, ShipmentPurpose.NEW_ASSET, ShipmentPurpose.EXTRA_ASSET) && direction != ShipmentDirection.OUTBOUND)) throw ApiFailure(400, "INVALID_DIRECTION", "La dirección no corresponde a la finalidad del envío.")
    }
    private fun validateLocation(location: Location) {
        if (location.status != "ACTIVE" || listOf(location.name, location.country, location.province, location.city, location.address).any { it.isBlank() }) throw ApiFailure(400, "INVALID_LOCATION", "La ubicación registrada debe estar activa y completa.")
    }
    private fun tracking(method: DeliveryMethod, value: String?): String? = inventoryText(value).also {
        if (method == DeliveryMethod.OFFICE_PICKUP && it != null) throw ApiFailure(400, "INVALID_TRACKING", "El retiro por oficina no utiliza seguimiento de transportista.")
    }
    private fun operator(id: UUID): InventoryAccess.Actor { identityLock.acquire(); return access.manager(id, true) }
    private fun event(actor: InventoryAccess.Actor, shipment: Shipment, action: String, before: Any?, after: Any?) {
        trace.record(actor, AuditEntityType.SHIPMENT, shipment.id, action, before, after)
        notifications.shipment(actor.user.id,shipment)
    }
    private fun locked(id: UUID): Shipment = shipments.findLockedById(id) ?: throw notFound()
    private fun read(actor: InventoryAccess.Actor, id: UUID, own: Boolean = false): Shipment = shipments.findOne(scope(actor, own).and { root, _, cb -> cb.equal(root.get<UUID>("id"), id) }).orElseThrow { notFound() }
    private fun response(shipment: Shipment) = ShipmentDetailResponse(shipment, lines.findByShipment_IdOrderByCreatedAtAscIdAsc(shipment.id), received.findByShipmentId(shipment.id), lifecycleLinks.findByShipment_Id(shipment.id))
    private fun summaries(result: org.springframework.data.domain.Page<Shipment>): PageResponse<ShipmentSummaryResponse> {
        val ids = result.content.map { it.id }
        val grouped = if (ids.isEmpty()) emptyMap() else lines.findByShipment_IdIn(ids).groupBy { it.shipment.id }
        val done = if (ids.isEmpty()) emptySet() else received.findByShipmentIdIn(ids).map { it.shipmentAsset.id }.toSet()
        return PageResponse(result.content.map { ShipmentSummaryResponse(it, grouped[it.id].orEmpty(), done) }, result.number, result.size, result.totalElements, result.totalPages)
    }
    private fun scope(actor: InventoryAccess.Actor, own: Boolean = false, q: String? = null, status: ShipmentStatus? = null,
        method: DeliveryMethod? = null, direction: ShipmentDirection? = null, purpose: ShipmentPurpose? = null, recipientId: UUID? = null): Specification<Shipment> {
        val term = inventorySearch(q)
        return Specification { root, _, cb ->
            val filters = mutableListOf<Predicate>()
            val user = root.join<Shipment, User>("user", JoinType.INNER)
            if (own || actor.role !in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT, RoleName.HR)) {
                val self = cb.equal(user.get<UUID>("id"), actor.user.id)
                filters.add(if (!own && actor.role == RoleName.MANAGER) cb.or(self, cb.equal(user.join<User, User>("manager", JoinType.LEFT).get<UUID>("id"), actor.user.id)) else self)
            }
            if (status != null) filters.add(cb.equal(root.get<ShipmentStatus>("status"), status))
            if (method != null) filters.add(cb.equal(root.get<DeliveryMethod>("deliveryMethod"), method))
            if (direction != null) filters.add(cb.equal(root.get<ShipmentDirection>("direction"), direction))
            if (purpose != null) filters.add(cb.equal(root.get<ShipmentPurpose>("purpose"), purpose))
            if (recipientId != null) filters.add(cb.equal(user.get<UUID>("id"), recipientId))
            if (term != null) {
                val fullName = cb.concat(cb.concat(user.get<String>("firstName"), " "), user.get<String>("lastName"))
                val expressions = listOf(root.get<String>("code"), root.get<String>("trackingNumber"), fullName, user.get<String>("email"), root.get<Location>("destination").get<String>("address"))
                filters.add(cb.or(*expressions.map { cb.like(cb.lower(it), term, '\\') }.toTypedArray()))
            }
            cb.and(*filters.toTypedArray())
        }
    }
    private fun page(page: Int, size: Int) = inventoryPage(page, size, "createdAt", "desc", mapOf("createdAt" to "createdAt"))
    private fun changedAt(shipment: Shipment): Instant = maxOf(now(), shipment.updatedAt)
    private fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)
    private fun forbidden(): Nothing = throw ApiFailure(403, "FORBIDDEN", "No tenés permisos para esta operación logística.")
    private fun closed(): Nothing = throw ApiFailure(409, "SHIPMENT_CLOSED", "El envío ya está entregado o cancelado.")
    private fun notFound() = ApiFailure(404, "NOT_FOUND", "Envío no encontrado.")
    private val terminal = setOf(ShipmentStatus.DELIVERED, ShipmentStatus.CANCELLED)
}
