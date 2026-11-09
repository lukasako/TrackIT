package com.trackit.api.locations

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant
import java.util.UUID

enum class LocationType { OFFICE, WAREHOUSE, HOME }

@Entity
@Table(name = "locations")
class Location(
    @Id val id: UUID = UUID.randomUUID(),
    @Column(nullable = false, length = 160) val name: String,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) val type: LocationType,
    @Column(nullable = false, length = 80) val country: String,
    @Column(nullable = false, length = 80) val province: String,
    @Column(nullable = false, length = 80) val city: String,
    @Column(nullable = false, length = 160) val address: String,
    @Column(name = "postal_code", length = 20) val postalCode: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
    @Column(nullable = false, length = 32) val status: String,
    @Column(name = "created_at", nullable = false) val createdAt: Instant = Instant.now()
)
