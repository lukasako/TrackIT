package com.trackit.api.shipments

import com.trackit.api.inventory.AssetCondition
import com.trackit.api.locations.Location
import com.trackit.api.locations.LocationType
import jakarta.validation.Valid
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class CreateShipmentInput(
    val recipientId: UUID, val deliveryMethod: DeliveryMethod, val direction: ShipmentDirection, val purpose: ShipmentPurpose,
    val siteLocationId: UUID,
    @field:NotEmpty @field:Size(max = 50) val assetIds: List<UUID?>,
    val requestId: UUID? = null, val lifecycleId: UUID? = null,
    val expectedDeliveryDate: LocalDate? = null,
    @field:Size(max = 160) val trackingNumber: String? = null,
    @field:Size(max = 1000) val notes: String? = null
)
class UpdateShipmentInput(val expectedDeliveryDate: LocalDate? = null,
    @field:Size(max = 160) val trackingNumber: String? = null, @field:Size(max = 1000) val notes: String? = null)
class ShipmentStateInput(val status: ShipmentStatus)
class ReceiptItemInput(val shipmentAssetId: UUID, val condition: AssetCondition, @field:Size(max = 1000) val notes: String? = null)
class CreateReceiptInput(@field:NotEmpty @field:Size(max = 50) @field:Valid val items: List<ReceiptItemInput?>,
    @field:Size(max = 1000) val notes: String? = null)

class ShipmentLocationResponse(location: Location) {
    val id: UUID = location.id
    val name: String = location.name
    val type: LocationType = location.type
    val country: String = location.country
    val province: String = location.province
    val city: String = location.city
    val address: String = location.address
    val postalCode: String? = location.postalCode
}
open class ShipmentSummaryResponse(shipment: Shipment, lines: List<ShipmentAsset>, receivedIds: Set<UUID>) {
    val id: UUID = shipment.id
    val code: String = shipment.code
    val recipientId: UUID = shipment.user.id
    val recipientName: String = "${shipment.user.firstName} ${shipment.user.lastName}"
    val createdByUserId: UUID = shipment.createdBy.id
    val purpose: ShipmentPurpose = shipment.purpose
    val direction: ShipmentDirection = shipment.direction
    val deliveryMethod: DeliveryMethod = shipment.deliveryMethod
    val status: ShipmentStatus = shipment.status
    val originLocationId: UUID = shipment.origin.id
    val destinationLocationId: UUID = shipment.destination.id
    val destination: String = listOf(shipment.destination.name, shipment.destination.address, shipment.destination.city, shipment.destination.province).joinToString(", ")
    val requestId: UUID? = shipment.request?.id
    val assetIds: List<UUID> = lines.map { it.asset.id }
    val assetCount: Int = lines.size
    val receivedAssetCount: Int = lines.count { it.id in receivedIds }
    val pendingAssetCount: Int = assetCount - receivedAssetCount
    val expectedDeliveryDate: LocalDate? = shipment.expectedDeliveryDate
    val trackingNumber: String? = shipment.trackingNumber
    val notes: String? = shipment.comments
    val createdAt: Instant = shipment.createdAt
    val updatedAt: Instant = shipment.updatedAt
    val deliveredAt: Instant? = shipment.deliveredAt
}
class ShipmentLineResponse(line: ShipmentAsset, received: ShipmentReceiptItem?) {
    val id: UUID = line.id
    val assetId: UUID = line.asset.id
    val code: String = line.asset.assetTag
    val name: String = line.asset.name
    val model: String = line.asset.model
    val received: Boolean = received != null
    val receivedCondition: AssetCondition? = received?.condition
    val receiptId: UUID? = received?.receipt?.id
}
class ShipmentDetailResponse(shipment: Shipment, lines: List<ShipmentAsset>, received: List<ShipmentReceiptItem>, links: List<LifecycleShipment>) :
    ShipmentSummaryResponse(shipment, lines, received.map { it.shipmentAsset.id }.toSet()) {
    val origin: ShipmentLocationResponse = ShipmentLocationResponse(shipment.origin)
    val destinationLocation: ShipmentLocationResponse = ShipmentLocationResponse(shipment.destination)
    val assets: List<ShipmentLineResponse> = lines.map { line -> ShipmentLineResponse(line, received.find { it.shipmentAsset.id == line.id }) }
    val lifecycleIds: List<UUID> = links.map { it.lifecycle.id }
}
class ReceiptItemResponse(item: ShipmentReceiptItem) {
    val id: UUID = item.id
    val shipmentAssetId: UUID = item.shipmentAsset.id
    val assetId: UUID = item.shipmentAsset.asset.id
    val condition: AssetCondition = item.condition
    val notes: String? = item.notes
}
class ShipmentReceiptResponse(receipt: ShipmentReceipt, items: List<ShipmentReceiptItem>) {
    val id: UUID = receipt.id
    val shipmentId: UUID = receipt.shipment.id
    val receivedAt: Instant = receipt.receivedAt
    val recordedByUserId: UUID = receipt.recordedBy.id
    val notes: String? = receipt.notes
    val items: List<ReceiptItemResponse> = items.map(::ReceiptItemResponse)
}
