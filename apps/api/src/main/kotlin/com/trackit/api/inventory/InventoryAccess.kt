package com.trackit.api.inventory

import com.trackit.api.exception.ApiFailure
import com.trackit.api.exception.unauthorized
import com.trackit.api.identity.RoleName
import com.trackit.api.identity.User
import com.trackit.api.identity.UserRepository
import com.trackit.api.identity.UserRoleRepository
import com.trackit.api.identity.UserStatus
import org.springframework.stereotype.Component
import java.util.UUID

@Component
class InventoryAccess(private val users: UserRepository, private val roles: UserRoleRepository) {
    class Actor(val user: User, val role: RoleName)

    fun actor(id: UUID, write: Boolean = false): Actor {
        val user = if (write) users.findLockedById(id) else users.findById(id).orElse(null)
        if (user == null || user.status != UserStatus.ACTIVE) throw unauthorized()
        val role = roles.findByUser_Id(id)?.role?.name ?: throw unauthorized()
        return Actor(user, role)
    }

    fun reader(id: UUID): Actor = actor(id).also {
        if (it.role !in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT, RoleName.HR, RoleName.MANAGER)) {
            throw ApiFailure(403, "FORBIDDEN", "No tenés permisos para consultar inventario.")
        }
    }

    fun manager(id: UUID, write: Boolean = false): Actor = actor(id, write).also {
        if (it.role !in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)) throw ApiFailure(403, "FORBIDDEN", "No tenés permisos para gestionar inventario.")
    }
}
