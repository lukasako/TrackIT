package com.trackit.api.lifecycle

import com.trackit.api.inventory.AssetCategory
import jakarta.persistence.*
import java.util.UUID

@Entity
@Table(name = "lifecycle_asset_requirements")
class LifecycleAssetRequirement(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "lifecycle_id", nullable = false) val lifecycle: EmployeeLifecycle,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "category_id", nullable = false) val category: AssetCategory,
    @Column(nullable = false) var quantity: Int,
    @Column(columnDefinition = "text") var description: String? = null
)
