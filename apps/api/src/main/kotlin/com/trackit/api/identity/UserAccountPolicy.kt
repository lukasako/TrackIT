package com.trackit.api.identity

import com.trackit.api.exception.ApiFailure
import org.springframework.stereotype.Component
import java.util.UUID

@Component
class UserAccountPolicy(private val roles: UserRoleRepository) {
    fun preventSelfDeactivation(actorId: UUID, targetId: UUID, nextStatus: UserStatus) {
        if (actorId == targetId && nextStatus == UserStatus.INACTIVE) {
            throw ApiFailure(409, "SELF_DEACTIVATION", "No podés inactivar tu propia cuenta.")
        }
    }

    fun preserveAdministrator(user: User, previousRole: RoleName, nextStatus: UserStatus, nextRole: RoleName) {
        if (user.status == UserStatus.ACTIVE && previousRole == RoleName.ADMIN &&
            (nextStatus != UserStatus.ACTIVE || nextRole != RoleName.ADMIN) &&
            roles.countOtherUsersWithRole(user.id, UserStatus.ACTIVE, RoleName.ADMIN) == 0L) {
            throw ApiFailure(409, "LAST_ACTIVE_ADMIN", "Debe permanecer al menos un administrador activo.")
        }
    }
}
