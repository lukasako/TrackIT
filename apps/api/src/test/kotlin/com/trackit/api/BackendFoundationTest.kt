package com.trackit.api

import com.trackit.api.identity.RoleName
import com.trackit.api.identity.RoleRepository
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Assertions.assertThrows
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.beans.factory.annotation.Value
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.JdbcTemplate
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.UUID
import java.sql.SQLException

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class BackendFoundationTest {
    @Autowired
    lateinit var roles: RoleRepository

    @Autowired
    lateinit var jdbc: JdbcTemplate

    @Autowired
    lateinit var flyway: Flyway

    @Value("\${local.server.port}")
    var port: Int = 0

    private val client = HttpClient.newHttpClient()

    @Test
    fun `migration persists exactly the five approved roles in PostgreSQL`() {
        assertThat(roles.findAll().map { it.name }).containsExactlyInAnyOrder(*RoleName.entries.toTypedArray())
        assertThat(roles.findByName(RoleName.EMPLOYEE)?.id)
            .isEqualTo(UUID.fromString("00000000-0000-0000-0000-000000000005"))
        assertThat(jdbc.queryForObject("select current_user", String::class.java)).isEqualTo("trackit_app")
        assertThat(jdbc.queryForObject("select version()", String::class.java)).startsWith("PostgreSQL 17.")
    }

    @Test
    fun `migration history validates and a second migration run applies nothing`() {
        assertThat(flyway.validateWithResult().validationSuccessful).isTrue()
        assertThat(flyway.migrate().migrationsExecuted).isZero()
    }

    @Test
    fun `database rejects duplicate and unsupported role names`() {
        val duplicate = assertThrows(DataAccessException::class.java) {
            jdbc.update("insert into trackit.roles (id, name) values (?, ?)", UUID.randomUUID(), "ADMIN")
        }
        assertThat((duplicate.mostSpecificCause as SQLException).sqlState).isEqualTo("23505")
        val unsupported = assertThrows(DataAccessException::class.java) {
            jdbc.update("insert into trackit.roles (id, name) values (?, ?)", UUID.randomUUID(), "SUPER_ADMIN")
        }
        assertThat((unsupported.mostSpecificCause as SQLException).sqlState).isEqualTo("23514")
    }

    @Test
    fun `runtime account cannot create tables or modify migration history`() {
        assertThatThrownBy {
            jdbc.execute("create table trackit.unauthorized_table (id uuid primary key)")
        }.isInstanceOf(DataAccessException::class.java)
        assertThatThrownBy {
            jdbc.update("delete from trackit.flyway_schema_history")
        }.isInstanceOf(DataAccessException::class.java)
        assertThat(jdbc.queryForObject("select rolsuper from pg_roles where rolname = current_user", Boolean::class.java))
            .isFalse()
    }

    @Test
    fun `health endpoints expose status without database details`() {
        for (path in listOf("/actuator/health", "/actuator/health/liveness", "/actuator/health/readiness")) {
            val response = get(path)
            assertThat(response.statusCode()).isEqualTo(200)
            assertThat(response.body()).contains("\"status\":\"UP\"")
                .doesNotContain("components", "jdbc:", "password", "trackit_app")
            assertThat(response.headers().firstValue("set-cookie")).isEmpty()
        }
    }

    @Test
    fun `business and management routes remain closed without authentication`() {
        for (path in listOf("/api/v1/users", "/api/v1/assets", "/actuator/env", "/actuator/health/db")) {
            val response = get(path)
            assertThat(response.statusCode()).isEqualTo(401)
            assertThat(response.headers().firstValue("location")).isEmpty()
            assertThat(response.body()).doesNotContain("Exception", "jdbc:", "password", "stackTrace")
        }
    }

    private fun get(path: String): HttpResponse<String> = client.send(
        HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).GET().build(),
        HttpResponse.BodyHandlers.ofString()
    )
}
