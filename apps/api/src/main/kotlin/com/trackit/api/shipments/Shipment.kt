package com.trackit.api.shipments

import com.trackit.api.identity.User
import com.trackit.api.locations.Location
import com.trackit.api.requests.ItRequest
import jakarta.persistence.*
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

enum class DeliveryMethod { SHIPMENT, OFFICE_PICKUP }
enum class ShipmentDirection { OUTBOUND, RETURN }
enum class ShipmentPurpose { ONBOARDING, ASSET_CHANGE, NEW_ASSET, EXTRA_ASSET, OFFBOARDING }
enum class ShipmentStatus { PENDING, APPROVED, PREPARING, IN_TRANSIT, PARTIALLY_DELIVERED, DELIVERED, CANCELLED }

@Entity
@Table(name = "shipments")
class Shipment(
    @Id val id: UUID = UUID.randomUUID(),
    @Column(nullable = false, unique = true, length = 80) val code: String,
    @Enumerated(EnumType.STRING) @Column(name = "delivery_method", nullable = false, length = 32) val deliveryMethod: DeliveryMethod,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) var status: ShipmentStatus = ShipmentStatus.PENDING,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) val direction: ShipmentDirection,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) val purpose: ShipmentPurpose,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "user_id", nullable = false) val user: User,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "created_by_user_id", nullable = false) val createdBy: User,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "origin_location_id", nullable = false) val origin: Location,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "destination_location_id", nullable = false) val destination: Location,
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "request_id") val request: ItRequest? = null,
    @Column(name = "tracking_number", length = 160) var trackingNumber: String? = null,
    @Column(name = "expected_delivery_date") var expectedDeliveryDate: LocalDate? = null,
    @Column(name = "delivered_at") var deliveredAt: Instant? = null,
    @Column(columnDefinition = "text") var comments: String? = null,
    @Column(name = "created_at", nullable = false) val createdAt: Instant,
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = createdAt
)
