package com.trackit.api.inventory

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

enum class DocumentType { INVOICE, PHOTO, WARRANTY, OTHER }

@Entity
@Table(name = "asset_documents")
class AssetDocument(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "asset_id", nullable = false) val asset: Asset,
    @Column(name = "file_name", nullable = false, length = 255) var fileName: String,
    @Column(name = "file_url", nullable = false, columnDefinition = "text") var fileUrl: String,
    @Enumerated(EnumType.STRING)
    @Column(name = "document_type", nullable = false, length = 32) var documentType: DocumentType,
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "uploaded_by_user_id", nullable = false) val uploadedBy: User,
    @Column(name = "created_at", nullable = false) val createdAt: Instant = Instant.now(),
    @Column(columnDefinition = "text") var comments: String? = null
)
