package com.trackit.api.requests

import com.trackit.api.inventory.AssetCategory
import jakarta.persistence.*
import java.util.UUID

@Entity
@Table(name = "request_items")
class RequestItem(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "request_id", nullable = false) val request: ItRequest,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "category_id", nullable = false) val category: AssetCategory,
    @Column(nullable = false, columnDefinition = "text") val description: String,
    @Column(nullable = false) val quantity: Int,
    @Column(nullable = false) val position: Int
)
