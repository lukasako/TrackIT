package com.trackit.api.inventory

import com.trackit.api.locations.LocationType
import jakarta.validation.Valid
import jakarta.validation.constraints.DecimalMax
import jakarta.validation.constraints.DecimalMin
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class AssetLocationInput(
    @field:NotBlank @field:Size(max = 160) val name: String,
    @field:NotBlank @field:Size(max = 80) val country: String,
    @field:NotBlank @field:Size(max = 80) val province: String,
    @field:NotBlank @field:Size(max = 80) val city: String,
    @field:NotBlank @field:Size(max = 160) val address: String,
    val type: LocationType = LocationType.OFFICE,
    @field:Size(max = 20) val postalCode: String? = null,
    @field:DecimalMin("-90") @field:DecimalMax("90") val latitude: Double? = null,
    @field:DecimalMin("-180") @field:DecimalMax("180") val longitude: Double? = null
)

class AssetInput(
    @field:NotBlank @field:Size(max = 120) val name: String,
    @field:NotBlank @field:Size(max = 120) val model: String,
    val categoryId: UUID,
    val condition: AssetCondition,
    val status: AssetStatus,
    @field:Size(max = 100) val serialNumber: String? = null,
    @field:Size(max = 40) val ram: String? = null,
    @field:Size(max = 60) val storage: String? = null,
    @field:Size(max = 1000) val notes: String? = null,
    val renewalDate: LocalDate? = null,
    val locationId: UUID? = null,
    @field:Valid val location: AssetLocationInput? = null
)

class AssetStateInput(val status: AssetStatus? = null, val condition: AssetCondition? = null)

class AssetCategoryInput(
    @field:NotBlank @field:Size(min = 2, max = 60) val name: String,
    @field:Size(max = 240) val description: String? = null
)

class AssetCategoryStatusInput(@field:NotNull val active: Boolean?)

class AssetCategoryResponse(category: AssetCategory) {
    val minimumStock: Int = category.minimumStock
    val active: Boolean = category.active
    val updatedAt: Instant = category.updatedAt
    val id: UUID = category.id
    val name: String = category.name
    val description: String? = category.description
    val createdAt: Instant = category.createdAt
}

class ClosedAssetAssignment(val userId: UUID, val userName: String)

class AssetResponse(asset: Asset, val assignedUserId: UUID?, val closedAssignment: ClosedAssetAssignment? = null) {
    val id: UUID = asset.id
    val code: String = asset.assetTag
    val name: String = asset.name
    val model: String = asset.model
    val categoryId: UUID = asset.category.id
    val category: String = asset.category.name
    val serialNumber: String? = asset.serialNumber
    val ram: String? = asset.ram
    val storage: String? = asset.storage
    val status: AssetStatus = asset.status
    val condition: AssetCondition = asset.condition
    val notes: String? = asset.comments
    val renewalDate: LocalDate? = asset.renewalDate
    val locationId: UUID = asset.location.id
    val location: String = asset.location.name
    val createdAt: Instant = asset.createdAt
    val updatedAt: Instant = asset.updatedAt
}

class InventoryHistoryResponse(
    val id: UUID,
    val actorId: UUID,
    val action: String,
    val result: String,
    val description: String?,
    val oldValue: String?,
    val newValue: String?,
    val createdAt: Instant
)

class PersonalAssetResponse(asset: Asset, val assignedAt: Instant) {
    val id: UUID = asset.id
    val code: String = asset.assetTag
    val name: String = asset.name
    val model: String = asset.model
    val category: String = asset.category.name
    val serialNumber: String? = asset.serialNumber
    val ram: String? = asset.ram
    val storage: String? = asset.storage
    val status: AssetStatus = asset.status
    val condition: AssetCondition = asset.condition
}
