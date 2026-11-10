package com.trackit.api.requests

import com.trackit.api.identity.User
import jakarta.persistence.*
import java.time.Instant
import java.util.UUID

@Entity
@Table(name = "request_comments")
class RequestComment(
    @Id val id: UUID = UUID.randomUUID(),
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "request_id", nullable = false) val request: ItRequest,
    @ManyToOne(fetch = FetchType.LAZY, optional = false) @JoinColumn(name = "user_id", nullable = false) val author: User,
    @Column(nullable = false, columnDefinition = "text") val message: String,
    @Column(name = "created_at", nullable = false) val createdAt: Instant
)
