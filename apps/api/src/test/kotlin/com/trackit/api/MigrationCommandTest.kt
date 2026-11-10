package com.trackit.api

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class MigrationCommandTest {
    @Test
    fun `migration fails closed when credentials are missing`() {
        assertThat(MigrationCommand.execute(emptyMap())).isEqualTo(2)
        assertThat(MigrationCommand.execute(mapOf("DB_URL" to "jdbc:postgresql://localhost/trackit"))).isEqualTo(2)
    }

    @Test
    fun `migration accepts only PostgreSQL`() {
        assertThat(MigrationCommand.execute(mapOf("DB_URL" to "jdbc:h2:mem:test", "DB_MIGRATOR_PASSWORD" to "test-only"))).isEqualTo(2)
    }
}
