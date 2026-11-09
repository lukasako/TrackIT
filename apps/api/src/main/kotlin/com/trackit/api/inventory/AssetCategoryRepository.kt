package com.trackit.api.inventory

import java.util.UUID
import org.springframework.data.jpa.repository.JpaRepository

interface AssetCategoryRepository : JpaRepository<AssetCategory, UUID>
