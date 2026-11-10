package com.trackit.api.shipments

import com.trackit.api.identity.User
import com.trackit.api.inventory.Asset
import com.trackit.api.inventory.AssetCondition
import com.trackit.api.lifecycle.EmployeeLifecycle
import jakarta.persistence.*
import java.time.Instant
import java.util.UUID

@Entity
@Table(name = "shipment_assets")
class ShipmentAsset(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "shipment_id", nullable = false) val shipment: Shipment,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "asset_id", nullable = false) val asset: Asset,
    @Column(name = "created_at", nullable = false) val createdAt: Instant
)

@Entity
@Table(name = "shipment_receipts")
class ShipmentReceipt(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "shipment_id", nullable = false) val shipment: Shipment,
    @Column(name = "received_at", nullable = false) val receivedAt: Instant,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "recorded_by_user_id", nullable = false) val recordedBy: User,
    @Column(columnDefinition = "text") val notes: String? = null
)

@Entity
@Table(name = "shipment_receipt_items")
class ShipmentReceiptItem(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "receipt_id", nullable = false) val receipt: ShipmentReceipt,
    @Column(name = "shipment_id", nullable = false) val shipmentId: UUID,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "shipment_asset_id", nullable = false) val shipmentAsset: ShipmentAsset,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) val condition: AssetCondition,
    @Column(columnDefinition = "text") val notes: String? = null
)

@Entity
@Table(name = "lifecycle_shipments")
class LifecycleShipment(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "lifecycle_id", nullable = false) val lifecycle: EmployeeLifecycle,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "shipment_id", nullable = false) val shipment: Shipment
)
