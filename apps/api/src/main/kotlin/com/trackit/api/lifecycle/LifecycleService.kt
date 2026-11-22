package com.trackit.api.lifecycle

import com.trackit.api.notifications.NotificationEvents
import com.trackit.api.assignments.AssetAssignment
import com.trackit.api.assignments.AssetAssignmentRepository
import com.trackit.api.shipments.ShipmentReservationGuard
import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.*
import com.trackit.api.inventory.*
import com.trackit.api.traceability.AuditEntityType
import jakarta.persistence.criteria.Predicate
import org.springframework.data.domain.PageRequest
import org.springframework.data.domain.Sort
import org.springframework.data.jpa.domain.Specification
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID

@Service
@Transactional(readOnly = true)
class LifecycleService(private val lifecycles: EmployeeLifecycleRepository, private val tasks: LifecycleTaskRepository,
    private val requirements: LifecycleAssetRequirementRepository, private val links: LifecycleAssignmentRepository,
    private val assignments: AssetAssignmentRepository, private val users: UserRepository, private val roles: UserRoleRepository,
    private val categories: AssetCategoryRepository, private val access: InventoryAccess, private val identityLock: IdentityWriteLock,
    private val recovery: OffboardingRecoveryService, private val notifications: NotificationEvents, private val accountPolicy: UserAccountPolicy, private val shipmentGuard: ShipmentReservationGuard, private val trace: InventoryTrace, private val clock: Clock) {
    private val coordinators = setOf(RoleName.ADMIN, RoleName.HR, RoleName.IT_SUPPORT)
    private val hrTasks = setOf("account", "orientation", "date", "documentation", "confirmation")
    private val supportTasks = setOf("access", "equipment", "delivery", "assets")
    private val managerTasks = setOf("account", "orientation", "date")

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun list(actorId: UUID, q: String?, type: LifecycleType?, status: LifecycleStatus?, userId: UUID?, page: Int, size: Int): PageResponse<LifecycleSummaryResponse> {
        val actor = actor(actorId)
        val result = lifecycles.findAll(scope(actor, q, type, status, userId), inventoryPage(page, size, "createdAt", "desc", mapOf("createdAt" to "createdAt")))
        val grouped = if (result.isEmpty) emptyMap() else tasks.findByLifecycle_IdIn(result.content.map { it.id }).groupBy { it.lifecycle.id }
        return PageResponse(result.content.map { LifecycleSummaryResponse(it, grouped[it.id].orEmpty()) }, result.number, result.size, result.totalElements, result.totalPages)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun detail(actorId: UUID, id: UUID): LifecycleDetailResponse = response(read(actor(actorId), id))

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun linked(actorId: UUID, id: UUID, page: Int, size: Int): PageResponse<LifecycleAssignmentResponse> {
        read(actor(actorId), id)
        inventoryPage(page, size, "id", "asc", mapOf("id" to "id"))
        val result = links.findByLifecycle_Id(id, PageRequest.of(page, size, Sort.by("assignment.assignedAt", "id")))
        return PageResponse(result.content.map { LifecycleAssignmentResponse(it.assignment, it.id, it) }, result.number, result.size, result.totalElements, result.totalPages)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun pending(actorId: UUID, id: UUID, page: Int, size: Int): PageResponse<LifecycleAssignmentResponse> {
        val lifecycle = read(actor(actorId), id)
        inventoryPage(page, size, "id", "asc", mapOf("id" to "id"))
        if (lifecycle.type != LifecycleType.OFFBOARDING || lifecycle.status == LifecycleStatus.COMPLETED) return PageResponse(emptyList(), page, size, 0, 0)
        val result = recovery.pending(lifecycle).sortedWith(compareBy({ it.assignedAt }, { it.id }))
        val linked = links.findByLifecycle_Id(id).associateBy { it.assignment.id }
        val offset = (page.toLong() * size).coerceAtMost(result.size.toLong()).toInt()
        return PageResponse(result.drop(offset).take(size).map { LifecycleAssignmentResponse(it, linked[it.id]?.id, linked[it.id]) }, page, size,
            result.size.toLong(), if (result.isEmpty()) 0 else (result.size + size - 1) / size)
    }

    fun history(actorId: UUID, id: UUID, page: Int, size: Int): PageResponse<InventoryHistoryResponse> {
        val actor = actor(actorId)
        if (actor.role !in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)) forbidden()
        read(actor, id)
        return trace.history(AuditEntityType.EMPLOYEE_LIFECYCLE, id, page, size)
    }

    @Transactional
    fun create(actorId: UUID, input: CreateLifecycleInput): LifecycleDetailResponse {
        val actor = actor(actorId, true, true)
        val employee = users.findLockedById(input.userId) ?: throw ApiFailure(400, "INVALID_EMPLOYEE", "La persona indicada no existe.")
        eligible(employee, input.type)
        dates(input.startDate, input.targetDate)
        val id = UUID.randomUUID()
        ensureUnique(employee.id, input.type, id)
        if (input.type == LifecycleType.OFFBOARDING && input.requirements.isNotEmpty()) throw ApiFailure(400, "INVALID_REQUIREMENTS", "El egreso recupera las asignaciones reales del empleado.")
        val lifecycle = lifecycles.saveAndFlush(EmployeeLifecycle(id = id, user = employee, type = input.type,
            startDate = input.startDate, targetDate = input.targetDate, notes = inventoryText(input.notes, true), createdBy = actor.user, createdAt = now()))
        tasks.saveAll(lifecycleTaskDefaults(input.type).mapIndexed { index, definition -> LifecycleTask(lifecycle = lifecycle,
            code = definition.code, title = definition.title, description = definition.description, required = definition.required, position = index) })
        if (input.type == LifecycleType.ONBOARDING) replaceRequirements(lifecycle, input.requirements)
        if (input.type == LifecycleType.OFFBOARDING) syncOffboarding(lifecycle)
        event(actor, lifecycle, "LIFECYCLE_CREATED", null, mapOf("type" to lifecycle.type, "userId" to employee.id, "status" to lifecycle.status))
        return response(lifecycle)
    }

    @Transactional
    fun update(actorId: UUID, id: UUID, input: UpdateLifecycleInput): LifecycleDetailResponse {
        val actor = actor(actorId, true, true)
        val lifecycle = locked(actor, id)
        inProgress(lifecycle)
        dates(input.startDate, input.targetDate)
        val notes = inventoryText(input.notes, true)
        val changed = listOfNotNull("startDate".takeIf { lifecycle.startDate != input.startDate },
            "targetDate".takeIf { lifecycle.targetDate != input.targetDate }, "notes".takeIf { lifecycle.notes != notes })
        if (changed.isNotEmpty()) {
            lifecycle.startDate = input.startDate
            lifecycle.targetDate = input.targetDate
            lifecycle.notes = notes
            lifecycle.updatedAt = changedAt(lifecycle)
            event(actor, lifecycle, "LIFECYCLE_UPDATED", null, mapOf("fields" to changed))
        }
        return response(lifecycle)
    }

    @Transactional
    fun setRequirements(actorId: UUID, id: UUID, input: LifecycleRequirementsInput): LifecycleDetailResponse {
        val actor = actor(actorId, true, true)
        val lifecycle = locked(actor, id)
        inProgress(lifecycle)
        if (lifecycle.type != LifecycleType.ONBOARDING) throw ApiFailure(409, "INVALID_REQUIREMENTS", "Las necesidades de equipamiento se definen en la incorporación.")
        val before = requirementValues(id)
        if (replaceRequirements(lifecycle, input.items)) {
            lifecycle.updatedAt = changedAt(lifecycle)
            event(actor, lifecycle, "LIFECYCLE_REQUIREMENTS_CHANGED", before, requirementValues(id))
        }
        return response(lifecycle)
    }

    @Transactional
    fun task(actorId: UUID, id: UUID, taskId: UUID, input: LifecycleTaskInput): LifecycleDetailResponse {
        val actor = actor(actorId, true)
        val lifecycle = locked(actor, id)
        inProgress(lifecycle)
        val task = tasks.findByIdAndLifecycle_Id(taskId, id) ?: throw ApiFailure(404, "NOT_FOUND", "Tarea no encontrada en este proceso.")
        val allowed = when (actor.role) {
            RoleName.ADMIN -> true
            RoleName.HR -> task.code in hrTasks
            RoleName.IT_SUPPORT -> task.code in supportTasks
            RoleName.MANAGER -> task.code in managerTasks
            else -> false
        }
        if (!allowed) forbidden()
        val completed = input.completed ?: throw ApiFailure(400, "VALIDATION_ERROR", "Indicá si la tarea está completada.")
        if (completed && lifecycle.type == LifecycleType.OFFBOARDING && task.code == "assets") {
            ensureRecovered(lifecycle)
            syncOffboarding(lifecycle)
        }
        if (completed && lifecycle.type == LifecycleType.ONBOARDING && task.code == "delivery") ensureEquipped(lifecycle)
        if (task.completed != completed) {
            val previous = task.completed
            task.completed = completed
            task.completedBy = if (completed) actor.user else null
            task.completedAt = if (completed) changedAt(lifecycle) else null
            lifecycle.updatedAt = changedAt(lifecycle)
            event(actor, lifecycle, "LIFECYCLE_TASK_CHANGED", mapOf("taskId" to task.id, "completed" to previous), mapOf("taskId" to task.id, "code" to task.code, "completed" to completed))
        }
        return response(lifecycle)
    }

    @Transactional
    fun link(actorId: UUID, id: UUID, assignmentId: UUID): LifecycleAssignmentResponse {
        val actor = actor(actorId, true, true)
        if (actor.role !in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)) forbidden()
        val lifecycle = locked(actor, id)
        inProgress(lifecycle)
        val assignment = assignments.findById(assignmentId).orElseThrow { ApiFailure(404, "NOT_FOUND", "Asignación no encontrada.") }
        if (assignment.user.id != lifecycle.user.id) throw ApiFailure(400, "ASSIGNMENT_EMPLOYEE_MISMATCH", "La asignación corresponde a otra persona.")
        val existing = links.findByLifecycle_IdAndAssignment_Id(id, assignmentId)
        if (existing != null) return LifecycleAssignmentResponse(assignment, existing.id)
        if (lifecycle.type == LifecycleType.ONBOARDING && assignment.returnedAt != null) throw ApiFailure(409, "ASSIGNMENT_CLOSED", "Vinculá una asignación vigente para la entrega.")
        if (lifecycle.type == LifecycleType.OFFBOARDING && assignment.returnedAt?.let { it < lifecycle.createdAt } == true) throw ApiFailure(409, "ASSIGNMENT_OUTSIDE_PROCESS", "La devolución es anterior al proceso.")
        val link = links.saveAndFlush(LifecycleAssignment(lifecycle = lifecycle, assignment = assignment))
        lifecycle.updatedAt = changedAt(lifecycle)
        event(actor, lifecycle, "LIFECYCLE_ASSIGNMENT_LINKED", null, mapOf("assignmentId" to assignmentId))
        return LifecycleAssignmentResponse(assignment, link.id)
    }

    @Transactional
    fun resolve(actorId: UUID, id: UUID, assignmentId: UUID, input: LifecycleResolutionInput): LifecycleDetailResponse {
        val actor = actor(actorId, true, true)
        if (actor.role !in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)) forbidden()
        val lifecycle = locked(actor, id)
        inProgress(lifecycle)
        if (lifecycle.type != LifecycleType.OFFBOARDING) throw ApiFailure(409, "INVALID_PROCESS_TYPE", "La recepción o pérdida documentada corresponde a un egreso.")
        recovery.resolve(actor, lifecycle, assignmentId, input)
        lifecycle.updatedAt = changedAt(lifecycle)
        return response(lifecycle)
    }

    @Transactional
    fun complete(actorId: UUID, id: UUID): LifecycleDetailResponse {
        val actor = actor(actorId, true, true)
        val lifecycle = locked(actor, id)
        if (lifecycle.status == LifecycleStatus.COMPLETED) return response(lifecycle)
        inProgress(lifecycle)
        shipmentGuard.requireNoOpenForLifecycle(id)
        val employee = users.findLockedById(lifecycle.user.id) ?: throw ApiFailure(409, "INVALID_EMPLOYEE", "La persona ya no está disponible.")
        eligible(employee, lifecycle.type)
        val checklist = tasks.findByLifecycle_IdOrderByPositionAscIdAsc(id)
        if (checklist.any { it.required && !it.completed }) throw ApiFailure(409, "PENDING_REQUIRED_TASKS", "Completá todas las tareas obligatorias antes de cerrar el proceso.")
        if (lifecycle.type == LifecycleType.ONBOARDING) {
            ensureEquipped(lifecycle)
            if (requirements.findByLifecycle_Id(id).isNotEmpty() && checklist.none { it.code == "delivery" && it.completed }) {
                throw ApiFailure(409, "PENDING_DELIVERY", "Confirmá la entrega del equipamiento requerido.")
            }
        } else {
            ensureRecovered(lifecycle)
            deactivate(actor, lifecycle, employee)
            syncOffboarding(lifecycle)
        }
        lifecycle.status = LifecycleStatus.COMPLETED
        lifecycle.updatedAt = changedAt(lifecycle)
        lifecycle.completedAt = lifecycle.updatedAt
        event(actor, lifecycle, "LIFECYCLE_COMPLETED", mapOf("status" to LifecycleStatus.IN_PROGRESS), mapOf("status" to lifecycle.status))
        return response(lifecycle)
    }

    @Transactional
    fun cancel(actorId: UUID, id: UUID): LifecycleDetailResponse {
        val actor = actor(actorId, true, true)
        val lifecycle = locked(actor, id)
        if (lifecycle.status == LifecycleStatus.CANCELLED) return response(lifecycle)
        inProgress(lifecycle)
        shipmentGuard.requireNoOpenForLifecycle(id)
        lifecycle.status = LifecycleStatus.CANCELLED
        lifecycle.updatedAt = changedAt(lifecycle)
        event(actor, lifecycle, "LIFECYCLE_CANCELLED", mapOf("status" to LifecycleStatus.IN_PROGRESS), mapOf("status" to lifecycle.status))
        return response(lifecycle)
    }

    @Transactional
    fun reactivate(actorId: UUID, id: UUID): LifecycleDetailResponse {
        val actor = actor(actorId, true, true)
        val lifecycle = locked(actor, id)
        if (lifecycle.status == LifecycleStatus.IN_PROGRESS) return response(lifecycle)
        if (lifecycle.status != LifecycleStatus.CANCELLED) throw ApiFailure(409, "PROCESS_CLOSED", "Un proceso completado conserva su cierre.")
        eligible(lifecycle.user, lifecycle.type)
        ensureUnique(lifecycle.user.id, lifecycle.type, id)
        lifecycle.status = LifecycleStatus.IN_PROGRESS
        lifecycle.updatedAt = changedAt(lifecycle)
        event(actor, lifecycle, "LIFECYCLE_REACTIVATED", mapOf("status" to LifecycleStatus.CANCELLED), mapOf("status" to lifecycle.status))
        return response(lifecycle)
    }

    private fun actor(id: UUID, write: Boolean = false, coordinate: Boolean = false): InventoryAccess.Actor {
        if (write) identityLock.acquire()
        val actor = access.actor(id, write)
        if (actor.role !in coordinators && actor.role != RoleName.MANAGER) forbidden()
        if (coordinate && actor.role !in coordinators) forbidden()
        return actor
    }
    private fun read(actor: InventoryAccess.Actor, id: UUID): EmployeeLifecycle = lifecycles.findOne(scope(actor).and { root, _, cb -> cb.equal(root.get<UUID>("id"), id) }).orElseThrow { notFound() }
    private fun locked(actor: InventoryAccess.Actor, id: UUID): EmployeeLifecycle {
        val lifecycle = lifecycles.findLockedById(id) ?: throw notFound()
        if (actor.role == RoleName.MANAGER && lifecycle.user.manager?.id != actor.user.id) throw notFound()
        return lifecycle
    }
    private fun scope(actor: InventoryAccess.Actor, q: String? = null, type: LifecycleType? = null, status: LifecycleStatus? = null, userId: UUID? = null): Specification<EmployeeLifecycle> {
        val term = inventorySearch(q)
        return Specification { root, _, cb ->
            val conditions = mutableListOf<Predicate>()
            val user = root.get<User>("user")
            if (actor.role == RoleName.MANAGER) conditions.add(cb.equal(user.get<User>("manager").get<UUID>("id"), actor.user.id))
            if (type != null) conditions.add(cb.equal(root.get<LifecycleType>("type"), type))
            if (status != null) conditions.add(cb.equal(root.get<LifecycleStatus>("status"), status))
            if (userId != null) conditions.add(cb.equal(user.get<UUID>("id"), userId))
            if (term != null) {
                val name = cb.concat(cb.concat(user.get<String>("firstName"), " "), user.get<String>("lastName"))
                conditions.add(cb.or(*listOf(name, user.get<String>("email"), root.get<String>("notes")).map { cb.like(cb.lower(it), term, '\\') }.toTypedArray()))
            }
            cb.and(*conditions.toTypedArray())
        }
    }
    private fun response(lifecycle: EmployeeLifecycle): LifecycleDetailResponse = LifecycleDetailResponse(lifecycle,
        tasks.findByLifecycle_IdOrderByPositionAscIdAsc(lifecycle.id), requirements.findByLifecycle_Id(lifecycle.id),
        fulfillment(lifecycle.id), if (lifecycle.type == LifecycleType.OFFBOARDING && lifecycle.status != LifecycleStatus.COMPLETED) recovery.pending(lifecycle).size.toLong() else 0, links.countByLifecycle_Id(lifecycle.id),
        links.findByLifecycle_Id(lifecycle.id).count { it.recoveryOutcome == RecoveryOutcome.LOSS_ACCEPTED }.toLong())
    private fun fulfillment(id: UUID): Map<UUID, Long> = links.fulfillment(id, AssetStatus.ACTIVE).associate { it.categoryId to it.quantity }
    private fun ensureEquipped(lifecycle: EmployeeLifecycle) {
        shipmentGuard.requireNoOpenForLifecycle(lifecycle.id)
        val fulfilled = fulfillment(lifecycle.id)
        if (requirements.findByLifecycle_Id(lifecycle.id).any { (fulfilled[it.category.id] ?: 0) < it.quantity }) {
            throw ApiFailure(409, "PENDING_EQUIPMENT", "Las asignaciones vinculadas y vigentes no cubren el equipamiento requerido.")
        }
    }
    private fun ensureRecovered(lifecycle: EmployeeLifecycle) {
        shipmentGuard.requireNoOpenForUser(lifecycle.user.id)
        if (recovery.pending(lifecycle).isNotEmpty()) throw ApiFailure(409, "OUTSTANDING_ASSETS", "Registrá todas las devoluciones o documentá las pérdidas pendientes antes de completar la recuperación o cerrar el egreso.")
    }
    private fun eligible(user: User, type: LifecycleType) {
        if (type == LifecycleType.ONBOARDING && user.status != UserStatus.ACTIVE) throw ApiFailure(409, "INACTIVE_EMPLOYEE", "La incorporación requiere un usuario activo.")
    }
    private fun ensureUnique(userId: UUID, type: LifecycleType, id: UUID) {
        if (lifecycles.existsByUser_IdAndTypeAndStatusAndIdNot(userId, type, LifecycleStatus.IN_PROGRESS, id)) throw ApiFailure(409, "PROCESS_ALREADY_OPEN", "Ya existe un proceso de ese tipo en curso para la persona.")
    }
    private fun inProgress(lifecycle: EmployeeLifecycle) {
        if (lifecycle.status != LifecycleStatus.IN_PROGRESS) throw ApiFailure(409, "PROCESS_CLOSED", "Solo se pueden modificar procesos en curso.")
    }
    private fun dates(start: LocalDate, target: LocalDate) {
        if (target < start) throw ApiFailure(400, "INVALID_DATES", "La fecha objetivo debe ser igual o posterior al inicio.")
    }
    private fun deactivate(actor: InventoryAccess.Actor, lifecycle: EmployeeLifecycle, user: User) {
        val role = roles.findByUser_Id(user.id)?.role?.name ?: throw ApiFailure(409, "USER_ROLE_MISSING", "La persona no tiene un rol válido.")
        if (actor.role != RoleName.ADMIN && role in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)) forbidden()
        accountPolicy.preventSelfDeactivation(actor.user.id, user.id, UserStatus.INACTIVE)
        accountPolicy.preserveAdministrator(user, role, UserStatus.INACTIVE, role)
        if (user.status != UserStatus.INACTIVE) {
            val previous = user.status
            user.status = UserStatus.INACTIVE
            user.updatedAt = maxOf(now(), user.updatedAt)
            trace.record(actor, AuditEntityType.USER, user.id, "USER_STATUS_CHANGED", mapOf("status" to previous), mapOf("status" to user.status, "lifecycleId" to lifecycle.id))
        }
    }
    private fun syncOffboarding(lifecycle: EmployeeLifecycle) {
        recovery.sync(lifecycle)
    }

    private fun replaceRequirements(lifecycle: EmployeeLifecycle, input: List<LifecycleRequirementInput?>): Boolean {
        if (input.size > 50 || input.any { it == null }) throw ApiFailure(400, "INVALID_REQUIREMENTS", "Indicá hasta 50 categorías válidas.")
        val items = input.filterNotNull()
        if (items.map { it.categoryId }.distinct().size != items.size || items.any { it.quantity !in 1..100 }) throw ApiFailure(400, "INVALID_REQUIREMENTS", "Usá categorías diferentes y cantidades entre 1 y 100.")
        val existing = requirements.findByLifecycle_Id(lifecycle.id).associateBy { it.category.id }
        var changed = false
        for (item in items.sortedBy { it.categoryId }) {
            val previous = existing[item.categoryId]
            val description = inventoryText(item.description, true)
            if (previous == null) {
                val category = categories.findLockedById(item.categoryId) ?: throw ApiFailure(400, "INVALID_CATEGORY", "La categoría requerida no existe.")
                if (!category.active) throw ApiFailure(400, "INACTIVE_CATEGORY", "Seleccioná una categoría activa para nuevas necesidades.")
                requirements.saveAndFlush(LifecycleAssetRequirement(lifecycle = lifecycle, category = category, quantity = item.quantity, description = description))
                changed = true
            } else if (previous.quantity != item.quantity || previous.description != description) {
                previous.quantity = item.quantity
                previous.description = description
                changed = true
            }
        }
        existing.filterKeys { id -> items.none { it.categoryId == id } }.values.forEach { requirements.delete(it); changed = true }
        requirements.flush()
        return changed
    }
    private fun requirementValues(id: UUID): List<Map<String, Any>> = requirements.findByLifecycle_Id(id).sortedBy { it.category.id }.map { mapOf("categoryId" to it.category.id, "quantity" to it.quantity) }
    private fun event(actor: InventoryAccess.Actor, lifecycle: EmployeeLifecycle, action: String, before: Any?, after: Any?) {
        trace.record(actor, AuditEntityType.EMPLOYEE_LIFECYCLE, lifecycle.id, action, before, after)
        if(action in setOf("LIFECYCLE_CREATED","LIFECYCLE_COMPLETED","LIFECYCLE_CANCELLED")) notifications.lifecycle(actor.user.id,lifecycle.user.id,lifecycle.id)
    }
    private fun changedAt(lifecycle: EmployeeLifecycle): Instant = maxOf(now(), lifecycle.updatedAt)
    private fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)
    private fun forbidden(): Nothing = throw ApiFailure(403, "FORBIDDEN", "No tenés permisos para esta acción del proceso.")
    private fun notFound() = ApiFailure(404, "NOT_FOUND", "Proceso no encontrado.")
}
