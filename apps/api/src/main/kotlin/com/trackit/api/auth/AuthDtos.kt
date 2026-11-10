package com.trackit.api.auth

import com.fasterxml.jackson.annotation.JsonInclude
import com.trackit.api.identity.RoleName
import com.trackit.api.identity.User
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

class LoginInput(
    @field:NotBlank @field:Email @field:Size(max = 160) val email: String,
    @field:NotBlank @field:Size(max = 72) val password: String,
    val clientType: ClientType = ClientType.WEB
)

class RefreshInput(@field:Size(max = 128) val refreshToken: String? = null)

class PasswordInput(
    @field:NotBlank @field:Size(max = 72) val currentPassword: String,
    @field:NotBlank @field:Size(min = 8, max = 72) val newPassword: String
)

class ProfileResponse(user: User, val role: RoleName) {
    val id: UUID = user.id
    val firstName: String = user.firstName
    val lastName: String = user.lastName
    val fullName: String = "${user.firstName} ${user.lastName}"
    val email: String = user.email
    val phone: String? = user.phone
    val employeeId: String? = user.employeeId
    val department: String? = user.department
    val position: String? = user.position
    val managerId: UUID? = user.manager?.id
    val locationId: UUID? = user.location?.id
    val roles: List<RoleName> = listOf(role)
}

@JsonInclude(JsonInclude.Include.NON_NULL)
class TokenResponse(val accessToken: String, val expiresIn: Long, val user: ProfileResponse, val refreshToken: String?) {
    val tokenType: String = "Bearer"
}

class SessionResponse(val id: UUID, val clientType: ClientType, val createdAt: Instant, val expiresAt: Instant)

class IssuedTokens(val response: TokenResponse, val rawRefreshToken: String, val clientType: ClientType, val sessionExpiresAt: Instant)
