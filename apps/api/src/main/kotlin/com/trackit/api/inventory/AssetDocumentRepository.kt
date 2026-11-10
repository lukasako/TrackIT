package com.trackit.api.inventory

import java.util.UUID
import org.springframework.data.jpa.repository.JpaRepository

interface AssetDocumentRepository : JpaRepository<AssetDocument, UUID> {
    fun findByAsset_IdOrderByCreatedAtAscIdAsc(assetId: UUID, pageable: org.springframework.data.domain.Pageable): org.springframework.data.domain.Page<AssetDocument>
    fun findByIdAndAsset_Id(id: UUID, assetId: UUID): AssetDocument?
    fun existsByAsset_IdAndFileUrl(assetId: UUID, fileUrl: String): Boolean
    fun existsByAsset_IdAndFileUrlAndIdNot(assetId: UUID, fileUrl: String, id: UUID): Boolean
}
