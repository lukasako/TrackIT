package com.trackit.api.identity

import com.trackit.api.auth.AuthSessionRepository
import com.trackit.api.auth.AuthService
import com.trackit.api.exception.ApiFailure
import com.trackit.api.exception.unauthorized
import com.trackit.api.locations.Location
import com.trackit.api.locations.LocationRepository
import com.trackit.api.traceability.AuditEntityType
import com.trackit.api.traceability.AuditLog
import com.trackit.api.traceability.AuditLogRepository
import jakarta.persistence.criteria.JoinType
import jakarta.persistence.criteria.Predicate
import org.springframework.data.domain.PageRequest
import org.springframework.data.domain.Sort
import org.springframework.data.jpa.domain.Specification
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.Locale
import java.util.UUID

@Service
@Transactional(readOnly = true)
class UserManagementService(
    private val users: UserRepository,
    private val assignments: com.trackit.api.assignments.AssetAssignmentRepository,
    private val userRoles: UserRoleRepository,
    private val roles: RoleRepository,
    private val locations: LocationRepository,
    private val events: AuditLogRepository,
    private val passwords: PasswordEncoder,
    private val auth: AuthService,
    private val sessions: AuthSessionRepository,
    private val identityLock: IdentityWriteLock,
    private val accountPolicy: UserAccountPolicy,
    private val mapper: ObjectMapper,
    private val clock: Clock
) {
    private class Actor(val user: User, val role: RoleName)
    private val writers = setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)
    private val readers = writers + setOf(RoleName.HR, RoleName.MANAGER)
    private val protectedRoles = setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)

    fun list(actorId: UUID, q: String?, status: UserStatus?, role: RoleName?, page: Int, size: Int,
        sort: String, direction: String): PageResponse<UserResponse> {
        val actor = readActor(actorId)
        val result = users.findAll(scope(actor, q, status, role), pageable(page, size, sort, direction))
        val roleMap = if (result.isEmpty) emptyMap() else userRoles.findByUser_IdIn(result.content.map { it.id })
            .associate { it.user.id to it.role.name }
        return PageResponse(result.content.map { UserResponse(it, roleMap[it.id] ?: missingRole()) },
            result.number, result.size, result.totalElements, result.totalPages)
    }

    fun detail(actorId: UUID, id: UUID): UserResponse {
        val actor = readActor(actorId)
        val user = users.findOne(scope(actor, null, null, null).and { root, _, cb -> cb.equal(root.get<UUID>("id"), id) })
            .orElseThrow { notFound() }
        return response(user)
    }

    fun history(actorId: UUID, id: UUID, page: Int, size: Int): PageResponse<UserHistoryResponse> {
        val actor = readActor(actorId)
        if (actor.role !in writers) forbidden()
        if (!users.existsById(id)) throw notFound()
        pageable(page, size, "createdAt", "asc")
        val result = events.findByEntityTypeAndEntityIdOrderByCreatedAtAscIdAsc(AuditEntityType.USER, id, PageRequest.of(page, size))
        return PageResponse(result.content.map { UserHistoryResponse(it.id, it.actor.id, it.action, it.result,
            it.description, it.oldValue, it.newValue, it.createdAt) }, result.number, result.size, result.totalElements, result.totalPages)
    }

    @Transactional
    fun create(actorId: UUID, input: CreateUserInput): UserResponse {
        val actor = writeActor(actorId, allowHr = true)
        allowRole(actor, input.role)
        val id = UUID.randomUUID()
        val email = email(input.email)
        if (users.existsByEmailAndIdNot(email, id)) duplicateEmail()
        auth.validatePassword(input.password)
        val manager = manager(input.managerId, id, null)
        val location = location(input.locationId, input.location, null)
        val user = users.saveAndFlush(User(id = id, firstName = requiredText(input.firstName), lastName = requiredText(input.lastName),
            email = email, passwordHash = requireNotNull(passwords.encode(input.password)), phone = text(input.phone),
            employeeId = text(input.employeeId), department = text(input.department), position = text(input.position),
            manager = manager, location = location, createdAt = clock.instant()))
        val role = roles.findByName(input.role) ?: missingRole()
        userRoles.saveAndFlush(UserRole(user = user, role = role, createdAt = user.createdAt))
        event(actor, user, "USER_CREATED", null, mapOf("role" to input.role), "Usuario registrado.")
        return UserResponse(user, input.role)
    }

    @Transactional
    fun update(actorId: UUID, id: UUID, input: UpdateUserInput): UserResponse {
        val actor = writeActor(actorId, allowHr = true)
        val user = target(id)
        allowTarget(actor, binding(user).role.name)
        val email = email(input.email)
        if (users.existsByEmailAndIdNot(email, id)) duplicateEmail()
        val manager = manager(input.managerId, id, user.manager?.id)
        val location = location(input.locationId, input.location, user.location)
        val before = profileFields(user)
        user.firstName = requiredText(input.firstName)
        user.lastName = requiredText(input.lastName)
        user.email = email
        user.phone = text(input.phone)
        user.employeeId = text(input.employeeId)
        user.department = text(input.department)
        user.position = text(input.position)
        user.manager = manager
        user.location = location
        val after = profileFields(user)
        val changed = before.keys.filter { before[it] != after[it] }
        if (changed.isNotEmpty()) {
            user.updatedAt = maxOf(clock.instant(), user.createdAt)
            event(actor, user, "USER_UPDATED", mapOf("managerId" to before["managerId"], "locationId" to before["locationId"]),
                mapOf("fields" to changed, "managerId" to after["managerId"], "locationId" to after["locationId"]), "Datos de usuario actualizados.")
        }
        return response(user)
    }

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    fun inactivationPreview(actorId: UUID, id: UUID): UserInactivationPreview {
        val actor = readActor(actorId)
        if (actor.role !in writers && actor.role != RoleName.HR) forbidden()
        val user = users.findById(id).orElseThrow { notFound() }
        allowTarget(actor, binding(user).role.name)
        accountPolicy.preventSelfDeactivation(actorId, id, UserStatus.INACTIVE)
        return UserInactivationPreview(id, assignedAssets(id))
    }

    private fun assignedAssets(id: UUID): List<UserAssignedAssetResponse> = assignments.findByUser_IdAndReturnedAtIsNull(id)
        .sortedBy { it.asset.assetTag }.map(::UserAssignedAssetResponse)

    @Transactional
    fun changeStatus(actorId: UUID, id: UUID, input: UserStatusInput): UserStatusResponse {
        val actor = writeActor(actorId, allowHr = true)
        val user = target(id)
        val currentRole = binding(user).role.name
        allowTarget(actor, currentRole)
        if (actor.role == RoleName.HR && input.status != UserStatus.INACTIVE) forbidden()
        accountPolicy.preventSelfDeactivation(actorId, id, input.status)
        if (user.status == input.status) return UserStatusResponse(user, currentRole, assignedAssets(id))
        accountPolicy.preserveAdministrator(user, currentRole, input.status, currentRole)
        val previous = user.status
        user.status = input.status
        user.updatedAt = maxOf(clock.instant(), user.createdAt)
        event(actor, user, "USER_STATUS_CHANGED", mapOf("status" to previous), mapOf("status" to user.status), "Estado de usuario actualizado.")
        return UserStatusResponse(user, currentRole, assignedAssets(id))
    }

    @Transactional
    fun resetPassword(actorId: UUID, id: UUID, input: ResetUserPasswordInput) {
        val actor = writeActor(actorId)
        val user = target(id)
        val role = binding(user).role.name
        if (actor.role == RoleName.ADMIN) {
            if (role == RoleName.ADMIN && actorId != id) forbidden()
        } else if (role !in setOf(RoleName.HR, RoleName.MANAGER, RoleName.EMPLOYEE)) forbidden()
        auth.validatePassword(input.newPassword)
        val now = clock.instant()
        users.updatePasswordHash(user.id, requireNotNull(passwords.encode(input.newPassword)), now)
        sessions.revokeAll(user.id, now)
        event(actor, user, "USER_PASSWORD_RESET", null, null, "Contraseña restablecida y sesiones revocadas.")
    }

    @Transactional
    fun changeRole(actorId: UUID, id: UUID, input: UserRoleInput): UserResponse {
        val actor = writeActor(actorId)
        val user = target(id)
        val binding = binding(user)
        val previous = binding.role.name
        allowTarget(actor, previous)
        allowRole(actor, input.role)
        if (previous == input.role) return UserResponse(user, previous)
        accountPolicy.preserveAdministrator(user, previous, user.status, input.role)
        if (previous == RoleName.MANAGER && users.existsByManager_Id(user.id)) {
            throw ApiFailure(409, "MANAGER_HAS_REPORTS", "Reasigná los usuarios vinculados antes de cambiar el rol Manager.")
        }
        binding.role = roles.findByName(input.role) ?: missingRole()
        user.updatedAt = maxOf(clock.instant(), user.createdAt)
        event(actor, user, "USER_ROLE_CHANGED", mapOf("role" to previous), mapOf("role" to input.role), "Rol de usuario actualizado.")
        return UserResponse(user, input.role)
    }

    private fun writeActor(id: UUID, allowHr: Boolean = false): Actor {
        identityLock.acquire()
        val user = users.findLockedById(id) ?: throw unauthorized()
        if (user.status != UserStatus.ACTIVE) throw unauthorized()
        val actor = Actor(user, binding(user).role.name)
        if (actor.role !in writers && !(allowHr && actor.role == RoleName.HR)) forbidden()
        return actor
    }

    private fun readActor(id: UUID): Actor {
        val user = users.findById(id).orElse(null) ?: throw unauthorized()
        if (user.status != UserStatus.ACTIVE) throw unauthorized()
        val actor = Actor(user, binding(user).role.name)
        if (actor.role !in readers) forbidden()
        return actor
    }

    private fun scope(actor: Actor, q: String?, status: UserStatus?, role: RoleName?): Specification<User> = Specification { root, query, cb ->
        val predicates = mutableListOf<Predicate>()
        if (actor.role == RoleName.MANAGER) {
            val manager = root.join<User, User>("manager", JoinType.LEFT)
            predicates.add(cb.or(cb.equal(root.get<UUID>("id"), actor.user.id), cb.equal(manager.get<UUID>("id"), actor.user.id)))
        }
        if (status != null) predicates.add(cb.equal(root.get<UserStatus>("status"), status))
        if (role != null) {
            val subquery = requireNotNull(query).subquery(UUID::class.java)
            val binding = subquery.from(UserRole::class.java)
            subquery.select(binding.get("id")).where(cb.equal(binding.get<User>("user").get<UUID>("id"), root.get<UUID>("id")),
                cb.equal(binding.get<Role>("role").get<RoleName>("name"), role))
            predicates.add(cb.exists(subquery))
        }
        val term = q?.trim()?.lowercase(Locale.ROOT)
        if (!term.isNullOrEmpty()) {
            if (term.length > 160) throw ApiFailure(400, "INVALID_FILTER", "La búsqueda es demasiado extensa.")
            val escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            val fullName = cb.concat(cb.concat(root.get<String>("firstName"), " "), root.get<String>("lastName"))
            val expressions = listOf(fullName) + listOf("email", "employeeId", "department", "position").map { root.get<String>(it) }
            predicates.add(cb.or(*expressions.map { cb.like(cb.lower(it), "%$escaped%", '\\') }.toTypedArray()))
        }
        cb.and(*predicates.toTypedArray())
    }

    private fun pageable(page: Int, size: Int, sort: String, direction: String): PageRequest {
        if (page < 0 || size !in 1..100) throw ApiFailure(400, "INVALID_PAGE", "Usá una página desde cero y un tamaño entre 1 y 100.")
        val fields = when (sort) {
            "fullName" -> listOf("firstName", "lastName")
            "email", "createdAt", "status", "department", "position" -> listOf(sort)
            else -> throw ApiFailure(400, "INVALID_SORT", "El orden solicitado no está permitido.")
        }
        val order = when (direction.lowercase(Locale.ROOT)) {
            "asc" -> Sort.Direction.ASC
            "desc" -> Sort.Direction.DESC
            else -> throw ApiFailure(400, "INVALID_SORT", "Usá orden asc o desc.")
        }
        return PageRequest.of(page, size, Sort.by(order, *(fields + "id").toTypedArray()))
    }

    private fun manager(id: UUID?, userId: UUID, previousId: UUID?): User? {
        if (id == null) return null
        if (id == userId) throw ApiFailure(400, "INVALID_MANAGER", "Un usuario no puede ser su propio responsable.")
        val manager = users.findById(id).orElse(null)
            ?: throw ApiFailure(400, "INVALID_MANAGER", "El responsable indicado no existe.")
        if (id != previousId && (manager.status != UserStatus.ACTIVE || binding(manager).role.name != RoleName.MANAGER)) {
            throw ApiFailure(400, "INVALID_MANAGER", "Seleccioná un responsable activo con rol Manager.")
        }
        val seen = mutableSetOf<UUID>()
        var current: User? = manager
        while (current != null) {
            if (current.id == userId || !seen.add(current.id)) throw ApiFailure(409, "MANAGER_CYCLE", "La relación de responsables no puede formar un ciclo.")
            current = current.manager
        }
        return manager
    }

    private fun location(id: UUID?, input: UserLocationInput?, previous: Location?): Location? {
        if (id != null && input != null) throw ApiFailure(400, "INVALID_LOCATION", "Indicá una ubicación existente o sus datos, no ambos.")
        if (id != null) return locations.findById(id).orElseThrow { ApiFailure(400, "INVALID_LOCATION", "La ubicación no existe.") }
        if (input == null) return null
        val latitude = input.latitude
        val longitude = input.longitude
        if ((latitude == null) != (longitude == null) || (latitude != null && (!latitude.isFinite() || latitude !in -90.0..90.0)) ||
            (longitude != null && (!longitude.isFinite() || longitude !in -180.0..180.0))) {
            throw ApiFailure(400, "INVALID_LOCATION", "Las coordenadas deben ser un par válido o quedar vacías.")
        }
        val next = Location(name = text(input.name) ?: "Domicilio registrado", type = input.type,
            country = requiredText(input.country), province = requiredText(input.province), city = requiredText(input.city),
            address = requiredText(input.address), postalCode = text(input.postalCode), latitude = latitude, longitude = longitude,
            status = "ACTIVE", createdAt = clock.instant())
        if (previous != null && listOf(previous.name, previous.type, previous.country, previous.province, previous.city, previous.address,
                previous.postalCode, previous.latitude, previous.longitude) == listOf(next.name, next.type, next.country, next.province,
                next.city, next.address, next.postalCode, next.latitude, next.longitude)) return previous
        return locations.save(next)
    }

    private fun allowTarget(actor: Actor, role: RoleName) {
        if (actor.role != RoleName.ADMIN && role in protectedRoles) forbidden()
    }

    private fun allowRole(actor: Actor, role: RoleName) {
        if (actor.role != RoleName.ADMIN && role in protectedRoles) forbidden()
    }

    private fun profileFields(user: User): Map<String, Any?> = linkedMapOf("firstName" to user.firstName, "lastName" to user.lastName,
        "email" to user.email, "phone" to user.phone, "employeeId" to user.employeeId, "department" to user.department,
        "position" to user.position, "managerId" to user.manager?.id, "locationId" to user.location?.id)

    private fun event(actor: Actor, user: User, action: String, old: Any?, new: Any?, description: String) {
        events.save(AuditLog(actor = actor.user, entityType = AuditEntityType.USER, entityId = user.id, action = action,
            oldValue = old?.let(mapper::writeValueAsString), newValue = new?.let(mapper::writeValueAsString),
            result = "SUCCESS", description = description, createdAt = clock.instant()))
    }

    private fun response(user: User): UserResponse = UserResponse(user, binding(user).role.name)
    private fun binding(user: User): UserRole = userRoles.findByUser_Id(user.id) ?: missingRole()
    private fun target(id: UUID): User = users.findLockedById(id) ?: throw notFound()
    private fun email(value: String): String = requiredText(value).lowercase(Locale.ROOT)
    private fun requiredText(value: String): String = text(value) ?: throw ApiFailure(400, "VALIDATION_ERROR", "Completá los campos obligatorios.")
    private fun text(value: String?): String? {
        if (value?.any { it.isISOControl() } == true) throw ApiFailure(400, "VALIDATION_ERROR", "El texto contiene caracteres no permitidos.")
        return value?.trim()?.takeIf { it.isNotEmpty() }
    }
    private fun notFound() = ApiFailure(404, "NOT_FOUND", "Usuario no encontrado.")
    private fun missingRole(): Nothing = throw ApiFailure(409, "USER_ROLE_MISSING", "El usuario no tiene un rol válido asociado.")
    private fun forbidden(): Nothing = throw ApiFailure(403, "FORBIDDEN", "No tenés permisos para esta operación.")
    private fun duplicateEmail(): Nothing = throw ApiFailure(409, "EMAIL_EXISTS", "Ya existe un usuario con ese correo.")
}
