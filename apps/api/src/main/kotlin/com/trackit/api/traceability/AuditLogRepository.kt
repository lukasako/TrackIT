package com.trackit.api.traceability

import java.util.UUID
import org.springframework.data.domain.Page
import org.springframework.data.domain.Pageable
import org.springframework.data.repository.Repository

interface AuditLogRepository : Repository<AuditLog, UUID> {
    fun save(event: AuditLog): AuditLog
    fun findByEntityTypeAndEntityIdOrderByCreatedAtAscIdAsc(
        entityType: AuditEntityType,
        entityId: UUID,
        pageable: Pageable
    ): Page<AuditLog>
}
