package com.trackit.api.inventory

import com.trackit.api.locations.Location
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.FetchType
import jakarta.persistence.Id
import jakarta.persistence.JoinColumn
import jakarta.persistence.ManyToOne
import jakarta.persistence.Table
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

enum class AssetStatus { ACTIVE, INACTIVE, LOST }
enum class AssetCondition { NEW, GOOD, FAIR, POOR }

@Entity
@Table(name = "assets")
class Asset(
    @Id val id: UUID = UUID.randomUUID(),
    @Column(name = "asset_tag", nullable = false, unique = true, length = 80) val assetTag: String,
    @Column(nullable = false, length = 120) val name: String,
    @Column(nullable = false, length = 120) val model: String,
    @Column(name = "serial_number", length = 100) val serialNumber: String? = null,
    @Column(name = "renewal_date") val renewalDate: LocalDate? = null,
    @Column(length = 40) val ram: String? = null,
    @Column(length = 60) val storage: String? = null,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) val status: AssetStatus = AssetStatus.ACTIVE,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) val condition: AssetCondition,
    @Column(columnDefinition = "text") val comments: String? = null,
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "category_id", nullable = false) val category: AssetCategory,
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "location_id", nullable = false) val location: Location,
    @Column(name = "created_at", nullable = false) val createdAt: Instant = Instant.now(),
    @Column(name = "updated_at", nullable = false) val updatedAt: Instant = createdAt
)
