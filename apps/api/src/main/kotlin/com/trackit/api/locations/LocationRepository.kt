package com.trackit.api.locations

import java.util.UUID
import org.springframework.data.jpa.repository.JpaRepository

interface LocationRepository : JpaRepository<Location, UUID>
