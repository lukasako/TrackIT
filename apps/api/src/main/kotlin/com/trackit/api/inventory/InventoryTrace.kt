package com.trackit.api.inventory

import com.trackit.api.identity.PageResponse
import com.trackit.api.traceability.AuditEntityType
import com.trackit.api.traceability.AuditLog
import com.trackit.api.traceability.AuditLogRepository
import org.springframework.data.domain.PageRequest
import org.springframework.stereotype.Component
import tools.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

@Component
class InventoryTrace(private val events: AuditLogRepository, private val mapper: ObjectMapper, private val clock: Clock) {
    fun record(actor: InventoryAccess.Actor, type: AuditEntityType, id: UUID, action: String, before: Any?, after: Any?) {
        events.save(AuditLog(actor = actor.user, entityType = type, entityId = id, action = action,
            oldValue = before?.let(mapper::writeValueAsString), newValue = after?.let(mapper::writeValueAsString),
            result = "SUCCESS", createdAt = clock.instant()))
    }

    fun history(type: AuditEntityType, id: UUID, page: Int, size: Int): PageResponse<InventoryHistoryResponse> {
        inventoryPage(page, size, "createdAt", "asc", mapOf("createdAt" to "createdAt"))
        val result = events.findByEntityTypeAndEntityIdOrderByCreatedAtAscIdAsc(type, id, PageRequest.of(page, size))
        return PageResponse(result.content.map { InventoryHistoryResponse(it.id, it.actor.id, it.action, it.result,
            it.description, it.oldValue, it.newValue, it.createdAt) }, result.number, result.size, result.totalElements, result.totalPages)
    }
}
