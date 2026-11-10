package com.trackit.api.requests

import jakarta.persistence.LockModeType
import org.springframework.data.domain.Page
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.domain.Specification
import org.springframework.data.jpa.repository.*
import org.springframework.data.repository.query.Param
import java.util.UUID

interface ItRequestRepository : JpaRepository<ItRequest, UUID>, JpaSpecificationExecutor<ItRequest> {
    @EntityGraph(attributePaths = ["requestedBy", "requestedBy.manager", "approvedBy", "assignedTo", "approvalManager"])
    override fun findAll(spec: Specification<ItRequest>, pageable: Pageable): Page<ItRequest>
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from ItRequest r where r.id = :id")
    fun findLockedById(@Param("id") id: UUID): ItRequest?
}

interface RequestAssetRepository : JpaRepository<RequestAsset, UUID> {
    @EntityGraph(attributePaths = ["asset"])
    fun findByRequest_IdOrderByCreatedAtAscIdAsc(requestId: UUID): List<RequestAsset>
}

interface RequestCommentRepository : JpaRepository<RequestComment, UUID> {
    fun countByRequest_Id(requestId: UUID): Long
    @EntityGraph(attributePaths = ["author"])
    fun findByRequest_IdOrderByCreatedAtAscIdAsc(requestId: UUID, pageable: Pageable): Page<RequestComment>
}

interface RequestItemRepository : JpaRepository<RequestItem, UUID> {
    @EntityGraph(attributePaths = ["category"])
    fun findByRequest_IdOrderByPositionAsc(requestId: UUID): List<RequestItem>
}
