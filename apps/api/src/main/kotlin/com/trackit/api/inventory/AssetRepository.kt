package com.trackit.api.inventory

import jakarta.persistence.LockModeType
import java.util.UUID
import org.springframework.data.domain.Page
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.domain.Specification
import org.springframework.data.jpa.repository.EntityGraph
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.JpaSpecificationExecutor
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param

interface AssetRepository : JpaRepository<Asset, UUID>, JpaSpecificationExecutor<Asset> {
    @EntityGraph(attributePaths = ["category", "location"])
    override fun findAll(spec: Specification<Asset>, pageable: Pageable): Page<Asset>

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Asset a where a.id = :id")
    fun findLockedById(@Param("id") id: UUID): Asset?

    @Query("select count(a) > 0 from Asset a where lower(trim(a.serialNumber)) = :serial and a.id <> :id")
    fun existsSerial(@Param("serial") serial: String, @Param("id") id: UUID): Boolean
}
