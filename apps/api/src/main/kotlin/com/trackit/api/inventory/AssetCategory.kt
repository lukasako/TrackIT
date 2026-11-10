package com.trackit.api.inventory

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant
import java.util.UUID

@Entity
@Table(name = "asset_categories")
class AssetCategory(
    @Id val id: UUID = UUID.randomUUID(),
    @Column(nullable = false, length = 120) var name: String,
    @Column(columnDefinition = "text") var description: String? = null,
    @Column(name = "created_at", nullable = false) val createdAt: Instant = Instant.now(),
    @Column(nullable = false) var active: Boolean = true,
    @Column(name = "updated_at", nullable = false) var updatedAt: Instant = createdAt,
    @Column(name = "minimum_stock", nullable = false) var minimumStock: Int = 0
)
