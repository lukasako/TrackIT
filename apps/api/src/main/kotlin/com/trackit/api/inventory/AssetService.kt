package com.trackit.api.inventory

import com.trackit.api.shipments.ShipmentReservationGuard
import com.trackit.api.assignments.AssetAssignment
import com.trackit.api.assignments.AssignmentClosureReason
import com.trackit.api.notifications.NotificationEvents
import com.trackit.api.assignments.AssetAssignmentRepository
import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.IdentityWriteLock
import com.trackit.api.identity.PageResponse
import com.trackit.api.identity.RoleName
import com.trackit.api.identity.User
import com.trackit.api.locations.Location
import com.trackit.api.locations.LocationRepository
import com.trackit.api.traceability.AuditEntityType
import jakarta.persistence.criteria.Predicate
import org.springframework.data.jpa.domain.Specification
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.annotation.Isolation
import java.time.Clock
import java.util.Locale
import java.util.UUID

@Service
@Transactional(readOnly = true)
class AssetService(private val assets: AssetRepository, private val categories: AssetCategoryRepository,
    private val locations: LocationRepository, private val assignments: AssetAssignmentRepository,
    private val notifications: NotificationEvents, private val renewalManager: AssetRenewalManager, private val identityLock: IdentityWriteLock, private val access: InventoryAccess, private val reservations: ShipmentReservationGuard, private val trace: InventoryTrace, private val jdbc: JdbcTemplate, private val clock: Clock) {
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun list(actorId: UUID, q: String?, categoryId: UUID?, status: AssetStatus?, condition: AssetCondition?,
        assigned: Boolean?, page: Int, size: Int, sort: String, direction: String): PageResponse<AssetResponse> {
        val actor = access.reader(actorId)
        val result = assets.findAll(spec(actor, false, q, categoryId, status, condition, assigned), page(page, size, sort, direction))
        val owners = currentAssignments(result.content)
        return PageResponse(result.content.map { AssetResponse(it, owners[it.id]?.user?.id) }, result.number, result.size, result.totalElements, result.totalPages)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun detail(actorId: UUID, id: UUID): AssetResponse {
        val actor = access.reader(actorId)
        val asset = assets.findOne(spec(actor).and { root, _, cb -> cb.equal(root.get<UUID>("id"), id) }).orElseThrow { notFound() }
        return response(asset)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun mine(actorId: UUID, page: Int, size: Int): PageResponse<PersonalAssetResponse> {
        val actor = access.actor(actorId)
        val result = assets.findAll(spec(actor, true), page(page, size, "code", "asc"))
        val current = currentAssignments(result.content)
        return PageResponse(result.content.map { PersonalAssetResponse(it, requireNotNull(current[it.id]).assignedAt) },
            result.number, result.size, result.totalElements, result.totalPages)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun mineDetail(actorId: UUID, id: UUID): PersonalAssetResponse {
        val actor = access.actor(actorId)
        val asset = assets.findOne(spec(actor, true).and { root, _, cb -> cb.equal(root.get<UUID>("id"), id) }).orElseThrow { notFound() }
        return PersonalAssetResponse(asset, assignments.findByAsset_IdAndReturnedAtIsNull(id)?.assignedAt ?: throw notFound())
    }

    @Transactional
    fun create(actorId: UUID, input: AssetInput): AssetResponse {
        identityLock.acquire()
        val actor = access.manager(actorId, true)
        val id = UUID.randomUUID()
        val category = category(input.categoryId)
        val serial = serial(input.serialNumber, id)
        val location = location(input.locationId, input.location, null)
        val number = requireNotNull(jdbc.queryForObject("select nextval('trackit.asset_code_sequence')", Long::class.java))
        val asset = assets.saveAndFlush(Asset(id = id, assetTag = "AST-${number.toString().padStart(4, '0')}",
            name = inventoryRequired(input.name), model = inventoryRequired(input.model), category = category,
            location = location, condition = input.condition, status = input.status, serialNumber = serial,
            ram = inventoryText(input.ram), storage = inventoryText(input.storage), comments = inventoryText(input.notes, true),
            createdAt = clock.instant()))
        trace.record(actor, AuditEntityType.ASSET, id, "ASSET_CREATED", null, metadata(asset))
        renewalManager.setFromAsset(actor, asset, input.renewalDate)
        return AssetResponse(asset, null)
    }

    @Transactional
    fun update(actorId: UUID, id: UUID, input: AssetInput): AssetResponse {
        identityLock.acquire()
        val actor = access.manager(actorId, true)
        val asset = assets.findLockedById(id) ?: throw notFound()
        val category = category(input.categoryId, asset.category.id)
        val serial = serial(input.serialNumber, id)
        val location = location(input.locationId, input.location, asset.location)
        if (location.id != asset.location.id || input.status != AssetStatus.ACTIVE) reservations.requireFree(asset.id)
        val before = fields(asset)
        val previous = metadata(asset)
        asset.name = inventoryRequired(input.name)
        asset.model = inventoryRequired(input.model)
        asset.serialNumber = serial
        asset.ram = inventoryText(input.ram)
        asset.storage = inventoryText(input.storage)
        asset.comments = inventoryText(input.notes, true)
        asset.category = category
        asset.location = location
        asset.status = input.status
        asset.condition = input.condition
        val closed = closeUnavailableAssignment(actor, asset)
        val after = fields(asset) + ("renewalDate" to input.renewalDate)
        val changed = before.keys.filter { before[it] != after[it] }
        if (changed.isNotEmpty()) {
            asset.updatedAt = maxOf(clock.instant(), asset.createdAt)
        }
        assets.flush()
        renewalManager.setFromAsset(actor, asset, input.renewalDate)
        if (changed.isNotEmpty()) trace.record(actor, AuditEntityType.ASSET, id, "ASSET_UPDATED", previous, metadata(asset) + ("fields" to changed))
        return response(asset, closed)
    }

    @Transactional
    fun state(actorId: UUID, id: UUID, input: AssetStateInput): AssetResponse {
        identityLock.acquire()
        val actor = access.manager(actorId, true)
        if (input.status == null && input.condition == null) throw ApiFailure(400, "INVALID_STATE", "Indicá estado operativo o condición física.")
        val asset = assets.findLockedById(id) ?: throw notFound()
        if (input.status != null && input.status != AssetStatus.ACTIVE) reservations.requireFree(asset.id)
        val previous = metadata(asset)
        val changed = (input.status != null && input.status != asset.status) || (input.condition != null && input.condition != asset.condition)
        if (changed) {
            input.status?.let { asset.status = it }
            input.condition?.let { asset.condition = it }
            asset.updatedAt = maxOf(clock.instant(), asset.createdAt)
            trace.record(actor, AuditEntityType.ASSET, id, "ASSET_STATE_CHANGED", previous, metadata(asset))
        }
        val closed = closeUnavailableAssignment(actor, asset)
        return response(asset, closed)
    }

    private fun closeUnavailableAssignment(actor: InventoryAccess.Actor, asset: Asset): ClosedAssetAssignment? {
        if (asset.status == AssetStatus.ACTIVE) return null
        val assignment = assignments.findByAsset_IdAndReturnedAtIsNull(asset.id) ?: return null
        reservations.requireFree(asset.id)
        val now = clock.instant()
        if (now < assignment.assignedAt) throw ApiFailure(409, "ASSIGNMENT_TIMELINE_CONFLICT", "La fecha del servidor es anterior a la asignación.")
        asset.updatedAt = maxOf(now, asset.updatedAt)
        assignment.returnedAt = now
        assignment.returnedBy = actor.user
        assignment.closureReason = if (asset.status == AssetStatus.LOST) AssignmentClosureReason.ASSET_LOST else AssignmentClosureReason.ASSET_INACTIVE
        assignment.returnComments = if (asset.status == AssetStatus.LOST) "Asignación cerrada por pérdida del activo. No registra una devolución física." else "Asignación cerrada por inactivación del activo. No registra una devolución física."
        assignments.saveAndFlush(assignment)
        trace.record(actor, AuditEntityType.ASSET, asset.id, "ASSET_ASSIGNMENT_CLOSED",
            mapOf("assignmentId" to assignment.id, "userId" to assignment.user.id),
            mapOf("assignmentId" to assignment.id, "reason" to assignment.closureReason, "status" to asset.status))
        notifications.assetUnavailable(assignment.user.id, asset.id, asset.assetTag, asset.status == AssetStatus.LOST)
        return ClosedAssetAssignment(assignment.user.id, "${assignment.user.firstName} ${assignment.user.lastName}")
    }

    fun history(actorId: UUID, id: UUID, page: Int, size: Int): PageResponse<InventoryHistoryResponse> {
        access.manager(actorId)
        if (!assets.existsById(id)) throw notFound()
        return trace.history(AuditEntityType.ASSET, id, page, size)
    }

    private fun spec(actor: InventoryAccess.Actor, own: Boolean = false, q: String? = null, categoryId: UUID? = null,
        status: AssetStatus? = null, condition: AssetCondition? = null, assigned: Boolean? = null): Specification<Asset> {
        val term = inventorySearch(q)
        return Specification { root, query, cb ->
            val conditions = mutableListOf<Predicate>()
            if (categoryId != null) conditions.add(cb.equal(root.get<AssetCategory>("category").get<UUID>("id"), categoryId))
            if (status != null) conditions.add(cb.equal(root.get<AssetStatus>("status"), status))
            if (condition != null) conditions.add(cb.equal(root.get<AssetCondition>("condition"), condition))
            val team = !own && actor.role == RoleName.MANAGER
            fun openAssignment(scoped: Boolean): Predicate {
                val sq = requireNotNull(query).subquery(UUID::class.java)
                val assignment = sq.from(AssetAssignment::class.java)
                val restrictions = mutableListOf(cb.equal(assignment.get<Asset>("asset").get<UUID>("id"), root.get<UUID>("id")), cb.isNull(assignment.get<Any>("returnedAt")))
                if (scoped && own) restrictions.add(cb.equal(assignment.get<User>("user").get<UUID>("id"), actor.user.id))
                if (scoped && team) restrictions.add(cb.equal(assignment.get<User>("user").get<User>("manager").get<UUID>("id"), actor.user.id))
                sq.select(assignment.get("id")).where(*restrictions.toTypedArray())
                return cb.exists(sq)
            }
            if (own || team) conditions.add(openAssignment(true))
            if (assigned != null) conditions.add(if (assigned) openAssignment(false) else cb.not(openAssignment(false)))
            if (term != null) {
                val expressions = listOf("assetTag", "name", "model", "serialNumber").map { root.get<String>(it) } +
                    listOf(root.get<AssetCategory>("category").get<String>("name"), root.get<Location>("location").get<String>("name"))
                conditions.add(cb.or(*expressions.map { cb.like(cb.lower(it), term, '\\') }.toTypedArray()))
            }
            cb.and(*conditions.toTypedArray())
        }
    }

    private fun category(id: UUID, previousId: UUID? = null): AssetCategory {
        val category = categories.findLockedById(id) ?: throw ApiFailure(400, "INVALID_CATEGORY", "La categoría indicada no existe.")
        if (!category.active && category.id != previousId) throw ApiFailure(400, "INACTIVE_CATEGORY", "Seleccioná una categoría activa para nuevas vinculaciones.")
        return category
    }

    private fun serial(value: String?, id: UUID): String? = inventoryText(value)?.also {
        if (assets.existsSerial(it.lowercase(Locale.ROOT), id)) throw ApiFailure(409, "SERIAL_EXISTS", "Ese número de serie ya está registrado.")
    }

    private fun location(id: UUID?, input: AssetLocationInput?, previous: Location?): Location {
        if ((id == null) == (input == null)) throw ApiFailure(400, "INVALID_LOCATION", "Indicá una ubicación existente o sus datos completos.")
        if (id != null) {
            val location = locations.findById(id).orElseThrow { ApiFailure(400, "INVALID_LOCATION", "La ubicación indicada no existe.") }
            if (location.id != previous?.id && location.status != "ACTIVE") throw ApiFailure(400, "INVALID_LOCATION", "La ubicación indicada no está activa.")
            return location
        }
        val data = requireNotNull(input)
        val lat = data.latitude
        val lon = data.longitude
        if ((lat == null) != (lon == null) || (lat != null && (!lat.isFinite() || lat !in -90.0..90.0)) ||
            (lon != null && (!lon.isFinite() || lon !in -180.0..180.0))) throw ApiFailure(400, "INVALID_LOCATION", "Las coordenadas deben ser un par válido o quedar vacías.")
        val next = Location(name = inventoryRequired(data.name), type = data.type, country = inventoryRequired(data.country),
            province = inventoryRequired(data.province), city = inventoryRequired(data.city), address = inventoryRequired(data.address),
            postalCode = inventoryText(data.postalCode), latitude = lat, longitude = lon, status = "ACTIVE", createdAt = clock.instant())
        if (previous != null && locationFields(previous) == locationFields(next)) return previous
        return locations.save(next)
    }

    private fun locationFields(it: Location): List<Any?> = listOf(it.name, it.type, it.country, it.province, it.city, it.address, it.postalCode, it.latitude, it.longitude)
    private fun currentAssignments(content: List<Asset>): Map<UUID, AssetAssignment> = if (content.isEmpty()) emptyMap()
        else assignments.findByAsset_IdInAndReturnedAtIsNull(content.map { it.id }).associateBy { it.asset.id }
    private fun response(asset: Asset, closed: ClosedAssetAssignment? = null) = AssetResponse(asset, assignments.findByAsset_IdAndReturnedAtIsNull(asset.id)?.user?.id, closed)
    private fun page(page: Int, size: Int, sort: String, direction: String) = inventoryPage(page, size, sort, direction,
        mapOf("code" to "assetTag", "name" to "name", "createdAt" to "createdAt", "updatedAt" to "updatedAt", "renewalDate" to "renewalDate", "status" to "status", "condition" to "condition"))
    private fun metadata(it: Asset): Map<String, Any?> = mapOf("code" to it.assetTag, "status" to it.status, "condition" to it.condition,
        "categoryId" to it.category.id, "locationId" to it.location.id, "renewalDate" to it.renewalDate)
    private fun fields(it: Asset): Map<String, Any?> = metadata(it) + mapOf("name" to it.name, "model" to it.model,
        "serialNumber" to it.serialNumber, "ram" to it.ram, "storage" to it.storage, "notes" to it.comments)
    private fun notFound() = ApiFailure(404, "NOT_FOUND", "Activo no encontrado.")
}
