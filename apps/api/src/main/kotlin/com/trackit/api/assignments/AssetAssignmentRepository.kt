package com.trackit.api.assignments

import java.util.UUID
import org.springframework.data.domain.Page
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository

interface AssetAssignmentRepository : JpaRepository<AssetAssignment, UUID> {
    fun findByAsset_IdAndReturnedAtIsNull(assetId: UUID): AssetAssignment?
    fun findByUser_IdAndReturnedAtIsNull(userId: UUID, pageable: Pageable): Page<AssetAssignment>
}
