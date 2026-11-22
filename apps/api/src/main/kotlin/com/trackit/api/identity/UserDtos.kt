package com.trackit.api.identity

import com.trackit.api.locations.Location
import com.trackit.api.locations.LocationType
import jakarta.validation.Valid
import jakarta.validation.constraints.DecimalMax
import jakarta.validation.constraints.DecimalMin
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

class UserLocationInput(
    @field:NotBlank @field:Size(max = 80) val country: String,
    @field:NotBlank @field:Size(max = 80) val province: String,
    @field:NotBlank @field:Size(max = 80) val city: String,
    @field:NotBlank @field:Size(max = 160) val address: String,
    @field:Size(max = 160) val name: String? = null,
    val type: LocationType = LocationType.HOME,
    @field:Size(max = 20) val postalCode: String? = null,
    @field:DecimalMin("-90") @field:DecimalMax("90") val latitude: Double? = null,
    @field:DecimalMin("-180") @field:DecimalMax("180") val longitude: Double? = null
)

class CreateUserInput(
    @field:NotBlank @field:Size(max = 100) val firstName: String,
    @field:NotBlank @field:Size(max = 100) val lastName: String,
    @field:NotBlank @field:Email @field:Size(max = 160) val email: String,
    @field:NotBlank @field:Size(min = 8, max = 72) val password: String,
    val role: RoleName,
    @field:Size(max = 40) val phone: String? = null,
    @field:Size(max = 80) val employeeId: String? = null,
    @field:Size(max = 80) val department: String? = null,
    @field:Size(max = 100) val position: String? = null,
    val managerId: UUID? = null,
    val locationId: UUID? = null,
    @field:Valid val location: UserLocationInput? = null
)

class UpdateUserInput(
    @field:NotBlank @field:Size(max = 100) val firstName: String,
    @field:NotBlank @field:Size(max = 100) val lastName: String,
    @field:NotBlank @field:Email @field:Size(max = 160) val email: String,
    @field:Size(max = 40) val phone: String? = null,
    @field:Size(max = 80) val employeeId: String? = null,
    @field:Size(max = 80) val department: String? = null,
    @field:Size(max = 100) val position: String? = null,
    val managerId: UUID? = null,
    val locationId: UUID? = null,
    @field:Valid val location: UserLocationInput? = null
)

class ResetUserPasswordInput(@field:NotBlank @field:Size(min = 8, max = 72) val newPassword: String)

class UserStatusInput(val status: UserStatus)
class UserRoleInput(val role: RoleName)

class UserLocationResponse(location: Location) {
    val id: UUID = location.id
    val name: String = location.name
    val type: LocationType = location.type
    val country: String = location.country
    val province: String = location.province
    val city: String = location.city
    val address: String = location.address
    val postalCode: String? = location.postalCode
    val latitude: Double? = location.latitude
    val longitude: Double? = location.longitude
}

open class UserResponse(user: User, val role: RoleName) {
    val id: UUID = user.id
    val firstName: String = user.firstName
    val lastName: String = user.lastName
    val fullName: String = "${user.firstName} ${user.lastName}"
    val email: String = user.email
    val phone: String? = user.phone
    val employeeId: String? = user.employeeId
    val department: String? = user.department
    val position: String? = user.position
    val status: UserStatus = user.status
    val managerId: UUID? = user.manager?.id
    val location: UserLocationResponse? = user.location?.let(::UserLocationResponse)
    val roles: List<RoleName> = listOf(role)
    val createdAt: Instant = user.createdAt
    val updatedAt: Instant = user.updatedAt
}

class PageResponse<T>(val items: List<T>, val page: Int, val size: Int, val totalElements: Long, val totalPages: Int)

class UserHistoryResponse(
    val id: UUID,
    val actorId: UUID,
    val action: String,
    val result: String,
    val description: String?,
    val oldValue: String?,
    val newValue: String?,
    val createdAt: Instant
)

class UserAssignedAssetResponse(assignment: com.trackit.api.assignments.AssetAssignment) {
    val id = assignment.asset.id
    val code = assignment.asset.assetTag
    val name = assignment.asset.name
    val model = assignment.asset.model
    val serialNumber = assignment.asset.serialNumber
    val category = assignment.asset.category.name
    val status = assignment.asset.status
    val condition = assignment.asset.condition
    val assignedAt = assignment.assignedAt
}
class UserInactivationPreview(val userId: UUID, val assignedAssets: List<UserAssignedAssetResponse>)
class UserStatusResponse(user: User, role: RoleName, val assignedAssets: List<UserAssignedAssetResponse>) : UserResponse(user, role)
