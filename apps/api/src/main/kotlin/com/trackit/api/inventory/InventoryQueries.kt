package com.trackit.api.inventory

import com.trackit.api.exception.ApiFailure
import org.springframework.data.domain.PageRequest
import org.springframework.data.domain.Sort
import java.util.Locale

internal fun inventoryPage(page: Int, size: Int, sort: String, direction: String, allowed: Map<String, String>): PageRequest {
    if (page < 0 || size !in 1..100) throw ApiFailure(400, "INVALID_PAGE", "Usá una página desde cero y un tamaño entre 1 y 100.")
    val field = allowed[sort] ?: throw ApiFailure(400, "INVALID_SORT", "El orden solicitado no está permitido.")
    val order = when (direction.lowercase(Locale.ROOT)) {
        "asc" -> Sort.Direction.ASC
        "desc" -> Sort.Direction.DESC
        else -> throw ApiFailure(400, "INVALID_SORT", "Usá orden asc o desc.")
    }
    return PageRequest.of(page, size, Sort.by(order, field, "id"))
}

internal fun inventoryText(value: String?, multiline: Boolean = false): String? {
    if (value?.any { it.isISOControl() && !(multiline && it in listOf('\n', '\r', '\t')) } == true) {
        throw ApiFailure(400, "VALIDATION_ERROR", "El texto contiene caracteres no permitidos.")
    }
    return value?.trim()?.takeIf { it.isNotEmpty() }
}

internal fun inventoryRequired(value: String): String = inventoryText(value)
    ?: throw ApiFailure(400, "VALIDATION_ERROR", "Completá los campos obligatorios.")

internal fun inventorySearch(value: String?): String? {
    val term = inventoryText(value)?.lowercase(Locale.ROOT) ?: return null
    if (term.length > 160) throw ApiFailure(400, "INVALID_FILTER", "La búsqueda es demasiado extensa.")
    return "%${term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")}%"
}
