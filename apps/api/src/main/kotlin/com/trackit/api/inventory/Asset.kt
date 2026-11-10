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
    @Column(nullable = false, length = 120) var name: String,
    @Column(nullable = false, length = 120) var model: String,
    @Column(name = "serial_number", length = 100) var serialNumber: String? = null,
    @Column(length = 40) var ram: String? = null,
    @Column(length = 60) var storage: String? = null,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) var status: AssetStatus = AssetStatus.ACTIVE,
    @Enumerated(EnumType.STRING) @Column(nullable = false, length = 32) var condition: AssetCondition,
    @Column(columnDefinition = "text") var comments: String? = null,
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "category_id", nullable = false) var category: AssetCategory,
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "location_id", nullable = false) var location: Location,
    @Column(name = "created_at", nullable = false) val createdAt: Instant = Instant.now(),
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = createdAt
) {
    @Column(name = "renewal_date", insertable = false, updatable = false)
    val renewalDate: LocalDate? = null
}
