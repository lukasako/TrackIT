package com.trackit.api.identity

import io.swagger.v3.oas.annotations.security.SecurityRequirement
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.security.core.Authentication
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

class RoleResponse(val id: UUID, val name: RoleName, val description: String?, val assignable: Boolean)

@RestController
@SecurityRequirement(name = "bearerAuth")
@RequestMapping("/api/v1/roles")
class RoleController(private val repository: RoleRepository) {
    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'IT_SUPPORT', 'HR')")
    fun roles(authentication: Authentication): List<RoleResponse> {
        val admin = authentication.authorities.any { it.authority == "ROLE_ADMIN" }
        return repository.findAll().sortedBy { it.name.name }
            .map { RoleResponse(it.id, it.name, it.description, admin || it.name !in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)) }
    }
}
