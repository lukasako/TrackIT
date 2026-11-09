package com.trackit.api.assignments

import java.util.UUID
import org.springframework.data.domain.Page
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.EntityGraph

interface AssetAssignmentRepository : JpaRepository<AssetAssignment, UUID> {
    @EntityGraph(attributePaths = ["user"])
    fun findByAsset_IdInAndReturnedAtIsNull(assetIds: Collection<UUID>): List<AssetAssignment>

    fun findByAsset_IdAndReturnedAtIsNull(assetId: UUID): AssetAssignment?
    fun findByUser_IdAndReturnedAtIsNull(userId: UUID, pageable: Pageable): Page<AssetAssignment>
}
