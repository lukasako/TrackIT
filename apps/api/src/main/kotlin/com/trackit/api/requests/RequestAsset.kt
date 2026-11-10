package com.trackit.api.requests

import com.trackit.api.inventory.Asset
import jakarta.persistence.*
import java.time.Instant
import java.util.UUID

@Entity
@Table(name = "request_assets")
class RequestAsset(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "request_id", nullable = false) val request: ItRequest,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "asset_id", nullable = false) val asset: Asset,
    @Column(name = "created_at", nullable = false) val createdAt: Instant
)
