package com.trackit.api.inventory

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.PageResponse
import com.trackit.api.traceability.AuditEntityType
import org.springframework.data.jpa.domain.Specification
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.Locale
import java.util.UUID

@Service
@Transactional(readOnly = true)
class AssetCategoryService(private val categories: AssetCategoryRepository, private val access: InventoryAccess,
    private val trace: InventoryTrace, private val clock: Clock) {
    fun list(actorId: UUID, q: String?, page: Int, size: Int): PageResponse<AssetCategoryResponse> {
        access.manager(actorId)
        val term = inventorySearch(q)
        val spec = Specification<AssetCategory> { root, _, cb ->
            if (term == null) cb.conjunction() else cb.or(cb.like(cb.lower(root.get("name")), term, '\\'),
                cb.like(cb.lower(root.get("description")), term, '\\'))
        }
        val result = categories.findAll(spec, inventoryPage(page, size, "name", "asc", mapOf("name" to "name")))
        return PageResponse(result.content.map(::AssetCategoryResponse), result.number, result.size, result.totalElements, result.totalPages)
    }

    fun detail(actorId: UUID, id: UUID): AssetCategoryResponse {
        access.manager(actorId)
        return AssetCategoryResponse(categories.findById(id).orElseThrow { notFound() })
    }

    @Transactional
    fun create(actorId: UUID, input: AssetCategoryInput): AssetCategoryResponse {
        val actor = access.manager(actorId, true)
        val id = UUID.randomUUID()
        val name = name(input.name, id)
        val category = categories.saveAndFlush(AssetCategory(id = id, name = name,
            description = inventoryText(input.description, true), createdAt = clock.instant()))
        trace.record(actor, AuditEntityType.ASSET_CATEGORY, category.id, "CATEGORY_CREATED", null, mapOf("fields" to listOf("name", "description")))
        return AssetCategoryResponse(category)
    }

    @Transactional
    fun update(actorId: UUID, id: UUID, input: AssetCategoryInput): AssetCategoryResponse {
        val actor = access.manager(actorId, true)
        val category = categories.findLockedById(id) ?: throw notFound()
        val name = name(input.name, id)
        val description = inventoryText(input.description, true)
        val fields = listOfNotNull("name".takeIf { name != category.name }, "description".takeIf { description != category.description })
        if (fields.isNotEmpty()) {
            category.name = name
            category.description = description
            trace.record(actor, AuditEntityType.ASSET_CATEGORY, id, "CATEGORY_UPDATED", null, mapOf("fields" to fields))
        }
        return AssetCategoryResponse(category)
    }

    fun history(actorId: UUID, id: UUID, page: Int, size: Int): PageResponse<InventoryHistoryResponse> {
        access.manager(actorId)
        if (!categories.existsById(id)) throw notFound()
        return trace.history(AuditEntityType.ASSET_CATEGORY, id, page, size)
    }

    private fun name(value: String, id: UUID): String {
        val name = inventoryRequired(value)
        if (name.length !in 2..60) throw ApiFailure(400, "VALIDATION_ERROR", "El nombre de categoría debe tener entre 2 y 60 caracteres.")
        if (categories.existsName(name.lowercase(Locale.ROOT), id)) throw ApiFailure(409, "CATEGORY_EXISTS", "Ya existe una categoría con ese nombre.")
        return name
    }

    private fun notFound() = ApiFailure(404, "NOT_FOUND", "Categoría no encontrada.")
}
