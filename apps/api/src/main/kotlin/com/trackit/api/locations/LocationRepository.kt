package com.trackit.api.locations

import java.util.UUID
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.JpaSpecificationExecutor

interface LocationRepository : JpaRepository<Location, UUID>, JpaSpecificationExecutor<Location>
