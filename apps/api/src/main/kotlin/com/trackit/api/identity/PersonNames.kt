package com.trackit.api.identity

import com.trackit.api.exception.ApiFailure
import java.text.Normalizer

object PersonNames {
    private val letters = Regex("(?:\\p{L}\\p{M}*)+(?: +(?:\\p{L}\\p{M}*)+)*")

    fun required(value: String, field: String): String {
        val normalized = Normalizer.normalize(value.trim(' '), Normalizer.Form.NFC)
        if (normalized.length !in 1..100 || !letters.matches(normalized)) {
            throw ApiFailure(400, "INVALID_PERSON_NAME", "$field solo admite letras y espacios, sin números ni símbolos. Se permiten tildes y letras de otros idiomas. Máximo 100 caracteres.")
        }
        return normalized
    }
}
