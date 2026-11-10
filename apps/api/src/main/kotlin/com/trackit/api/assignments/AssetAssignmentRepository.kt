package com.trackit.api.assignments

import jakarta.persistence.LockModeType
import java.util.UUID
import org.springframework.data.jpa.domain.Specification
import org.springframework.data.jpa.repository.JpaSpecificationExecutor
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import org.springframework.data.domain.Page
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.EntityGraph

interface AssetAssignmentRepository : JpaRepository<AssetAssignment, UUID>, JpaSpecificationExecutor<AssetAssignment> {
    @EntityGraph(attributePaths = ["asset", "user", "assignedBy", "returnedBy"])
    override fun findAll(spec: Specification<AssetAssignment>, pageable: Pageable): Page<AssetAssignment>

    @Query("select a.asset.id from AssetAssignment a where a.id = :id")
    fun findAssetId(@Param("id") id: UUID): UUID?

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from AssetAssignment a where a.id = :id")
    fun findLockedById(@Param("id") id: UUID): AssetAssignment?

    @Query("select max(a.returnedAt) from AssetAssignment a where a.asset.id = :assetId")
    fun latestReturn(@Param("assetId") assetId: UUID): java.time.Instant?

    @EntityGraph(attributePaths = ["user"])
    fun findByAsset_IdInAndReturnedAtIsNull(assetIds: Collection<UUID>): List<AssetAssignment>

    fun findByAsset_IdAndReturnedAtIsNull(assetId: UUID): AssetAssignment?
    fun findByUser_IdAndReturnedAtGreaterThanEqual(userId: UUID, returnedAt: java.time.Instant): List<AssetAssignment>
    fun countByUser_IdAndReturnedAtIsNull(userId: UUID): Long
    fun findByUser_IdAndReturnedAtIsNull(userId: UUID): List<AssetAssignment>
    fun findByUser_IdAndReturnedAtIsNull(userId: UUID, pageable: Pageable): Page<AssetAssignment>
}
