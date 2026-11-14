package com.trackit.api

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.RoleName
import com.trackit.api.identity.User
import com.trackit.api.identity.UserAccountPolicy
import com.trackit.api.identity.UserRoleRepository
import com.trackit.api.identity.UserStatus
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.util.UUID

class UserAccountPolicyTest {
    private val roles = mock(UserRoleRepository::class.java)
    private val policy = UserAccountPolicy(roles)
    private val administrator = User(
        id = UUID.fromString("00000000-0000-0000-0000-000000000001"),
        firstName = "Admin", lastName = "Prueba",
        email = "admin@example.invalid", passwordHash = "unused-test-hash",
        status = UserStatus.ACTIVE
    )

    @Test
    fun `allows deactivation when another active administrator remains`() {
        `when`(roles.countOtherUsersWithRole(
            administrator.id, UserStatus.ACTIVE, RoleName.ADMIN
        )).thenReturn(1L)

        assertDoesNotThrow {
            policy.preserveAdministrator(
                administrator, RoleName.ADMIN, UserStatus.INACTIVE, RoleName.ADMIN
            )
        }

        verify(roles).countOtherUsersWithRole(
            administrator.id, UserStatus.ACTIVE, RoleName.ADMIN
        )
    }

    @Test
    fun `rejects deactivation of the last active administrator`() {
        `when`(roles.countOtherUsersWithRole(
            administrator.id, UserStatus.ACTIVE, RoleName.ADMIN
        )).thenReturn(0L)

        val failure = assertThrows(ApiFailure::class.java) {
            policy.preserveAdministrator(
                administrator, RoleName.ADMIN, UserStatus.INACTIVE, RoleName.ADMIN
            )
        }

        assertThat(failure.status).isEqualTo(409)
        assertThat(failure.code).isEqualTo("LAST_ACTIVE_ADMIN")
        assertThat(failure.message)
            .isEqualTo("Debe permanecer al menos un administrador activo.")
        verify(roles).countOtherUsersWithRole(
            administrator.id, UserStatus.ACTIVE, RoleName.ADMIN
        )
    }
}
