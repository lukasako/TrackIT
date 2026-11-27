package com.trackit.api

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.PersonNames
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

class PersonNamesTest {
    @ParameterizedTest
    @ValueSource(strings = ["María José", "Muñoz", "李 明", "अनिता", "Jose\u0301", "  Ana  María  "])
    fun `real names support accented and international letters`(value: String) {
        assertThat(PersonNames.required(value, "El nombre")).isNotBlank()
    }

    @ParameterizedTest
    @ValueSource(strings = ["Lucas2", "Ana-María", "O’Connor", "José!", "Juan\nPérez", "Ana\n", "Ana\r", "Ana\u2028", "\u0301Ana", "🙂", "\u200BJuan", "\tAna", "", "   "])
    fun `numbers symbols invisible characters and empty names are rejected`(value: String) {
        assertThatThrownBy { PersonNames.required(value, "El apellido") }
            .isInstanceOf(ApiFailure::class.java).hasMessageContaining("El apellido solo admite letras y espacios")
    }

    @Test
    fun `normalization keeps accents and enforces the length limit`() {
        assertThat(PersonNames.required(" Jose\u0301 ", "El nombre")).isEqualTo("José")
        assertThat(PersonNames.required("A".repeat(100), "El nombre")).hasSize(100)
        assertThatThrownBy { PersonNames.required("A".repeat(101), "El nombre") }.isInstanceOf(ApiFailure::class.java)
    }
}
