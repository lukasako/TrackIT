package com.trackit.api.inventory

import jakarta.persistence.LockModeType
import java.util.UUID
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.JpaSpecificationExecutor
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param

interface AssetCategoryRepository : JpaRepository<AssetCategory, UUID>, JpaSpecificationExecutor<AssetCategory> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from AssetCategory c where c.id = :id")
    fun findLockedById(@Param("id") id: UUID): AssetCategory?

    @Query("select count(c) > 0 from AssetCategory c where lower(trim(c.name)) = :name and c.id <> :id")
    fun existsName(@Param("name") name: String, @Param("id") id: UUID): Boolean
}
