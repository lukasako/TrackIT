package com.trackit.api.traceability

import com.trackit.api.identity.User
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.FetchType
import jakarta.persistence.Id
import jakarta.persistence.JoinColumn
import jakarta.persistence.ManyToOne
import jakarta.persistence.Table
import java.time.Instant
import java.util.UUID

enum class AuditEntityType { USER, ASSET, ASSET_CATEGORY, REQUEST, SHIPMENT, EMPLOYEE_LIFECYCLE }

@Entity
@Table(name = "audit_logs")
class AuditLog(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false) val actor: User,
    @Enumerated(EnumType.STRING)
    @Column(name = "entity_type", nullable = false, length = 32) val entityType: AuditEntityType,
    @Column(name = "entity_id", nullable = false) val entityId: UUID,
    @Column(nullable = false, length = 80) val action: String,
    @Column(name = "old_value", columnDefinition = "text") val oldValue: String? = null,
    @Column(name = "new_value", columnDefinition = "text") val newValue: String? = null,
    @Column(nullable = false, length = 32) val result: String,
    @Column(columnDefinition = "text") val description: String? = null,
    @Column(name = "created_at", nullable = false) val createdAt: Instant = Instant.now()
)
