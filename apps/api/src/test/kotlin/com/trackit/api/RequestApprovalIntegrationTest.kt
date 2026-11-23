package com.trackit.api

import com.trackit.api.identity.RoleName
import org.assertj.core.api.Assertions.assertThat
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.EnumSource
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.annotation.DirtiesContext
import org.springframework.security.crypto.password.PasswordEncoder
import tools.jackson.databind.ObjectMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = ["spring.application.name=trackit-approval-tests"])
class RequestApprovalIntegrationTest {
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    lateinit var securityRateLimits: com.trackit.api.security.RateLimits

    @Autowired lateinit var jdbc: JdbcTemplate
    @Autowired lateinit var mapper: ObjectMapper
    @Autowired lateinit var passwords: PasswordEncoder
    @Autowired lateinit var flyway: Flyway
    @Value("\${local.server.port}") var port: Int = 0

    private val client = HttpClient.newHttpClient()
    private val users = mutableSetOf<UUID>()
    private val locations = mutableSetOf<UUID>()
    private val assets = mutableSetOf<UUID>()
    private val categories = mutableSetOf<UUID>()
    private val requestIds = mutableSetOf<UUID>()
    private val tokens = mutableMapOf<UUID, String>()

    @AfterEach
    fun cleanup() {
        flyway.configuration.dataSource.connection.use { connection ->
            fun delete(sql: String, ids: Collection<UUID>) {
                ids.forEach { id -> connection.prepareStatement(sql).use { it.setObject(1, id); it.executeUpdate() } }
            }
            delete("delete from trackit.notifications where user_id = ?", users)
            delete("delete from trackit.device_tokens where user_id = ?", users)
            delete("delete from trackit.asset_renewals where recorded_by_user_id = ?", users)
            delete("delete from trackit.auth_refresh_tokens where session_id in (select id from trackit.auth_sessions where user_id = ?)", users)
            delete("delete from trackit.auth_sessions where user_id = ?", users)
            delete("delete from trackit.audit_logs where user_id = ?", users)
            delete("delete from trackit.request_items where request_id = ?", requestIds)
            delete("delete from trackit.request_comments where request_id = ?", requestIds)
            delete("delete from trackit.request_assets where request_id = ?", requestIds)
            delete("delete from trackit.requests where id = ?", requestIds)
            delete("delete from trackit.asset_assignments where asset_id = ?", assets)
            delete("delete from trackit.assets where id = ?", assets)
            delete("delete from trackit.asset_categories where id = ?", categories)
            delete("update trackit.users set manager_id = null where id = ?", users)
            delete("delete from trackit.user_roles where user_id = ?", users)
            delete("delete from trackit.users where id = ?", users)
            delete("delete from trackit.locations where id = ?", locations)
        }
    }

    @ParameterizedTest
    @ValueSource(strings = ["SUPPORT", "ACCESS_REQUEST"])
    fun `operators request approval and only the current manager can resume treatment`(type: String) {
        val manager = fixture(RoleName.MANAGER)
        val nextManager = fixture(RoleName.MANAGER)
        val employee = fixture(RoleName.EMPLOYEE, manager.id)
        val support = fixture(RoleName.IT_SUPPORT)
        val admin = fixture(RoleName.ADMIN)
        val id = json(create(employee, type))["id"] as String
        assertThat(state(support, id, "IN_PROGRESS").statusCode()).isEqualTo(200)
        val path = "/api/v1/requests/$id/approval-request"
        assertThat(request("POST", path, mapOf("reason" to "Necesita autorización"), employee).statusCode()).isEqualTo(403)
        assertThat(request("POST", path, mapOf("reason" to " "), support).statusCode()).isEqualTo(400)
        val result = request("POST", path, mapOf("reason" to "Acceso sensible"), support)
        assertThat(result.statusCode()).isEqualTo(200)
        assertThat(json(result)["status"]).isEqualTo("PENDING_APPROVAL")
        assertThat(json(result)["approvalRequired"]).isEqualTo(true)
        assertThat(json(result)["allowedActions"] as List<*>).doesNotContain("START", "RESOLVE", "ASSIGN")
        assertThat(state(admin, id, "RESOLVED").statusCode()).isEqualTo(409)
        assertThat(request("POST", path, mapOf("reason" to "Duplicado"), admin).statusCode()).isEqualTo(409)
        assertThat(jdbc.queryForObject("select count(*) from trackit.notifications where user_id=? and resource_id=?", Long::class.java, manager.id, UUID.fromString(id))).isGreaterThan(0)
        jdbc.update("update trackit.users set manager_id=? where id=?", nextManager.id, employee.id)
        assertThat(decide(manager, id, true).statusCode()).isIn(403, 404)
        assertThat(decide(admin, id, true).statusCode()).isEqualTo(403)
        assertThat(decide(nextManager, id, true).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select count(*) from trackit.notifications where user_id=? and resource_id=?", Long::class.java, employee.id, UUID.fromString(id))).isGreaterThan(1)
        assertThat(jdbc.queryForObject("select count(*) from trackit.notifications where user_id=? and resource_id=?", Long::class.java, support.id, UUID.fromString(id))).isGreaterThan(0)
        assertThat(state(support, id, "IN_PROGRESS").statusCode()).isEqualTo(200)
        assertThat(state(support, id, "RESOLVED").statusCode()).isEqualTo(200)
        assertThat(state(support, id, "CLOSED").statusCode()).isEqualTo(200)
    }

    @Test
    fun `optional rejection is terminal and missing manager leaves no partial approval request`() {
        val admin = fixture(RoleName.ADMIN)
        val manager = fixture(RoleName.MANAGER)
        val employee = fixture(RoleName.EMPLOYEE)
        val id = json(create(employee, "ACCESS_REQUEST"))["id"] as String
        val path = "/api/v1/requests/$id/approval-request"
        assertThat(request("POST", path, mapOf("reason" to "Revisar acceso"), admin).statusCode()).isEqualTo(409)
        assertThat(json(request("GET", "/api/v1/requests/$id", actor=admin))["status"]).isEqualTo("SUBMITTED")
        jdbc.update("update trackit.users set manager_id=? where id=?", manager.id, employee.id)
        val results = concurrently(listOf({ request("POST", path, mapOf("reason" to "Revisar acceso"), admin) }, { request("POST", path, mapOf("reason" to "Revisar acceso"), admin) }))
        assertThat(results.map { it.statusCode() }).containsExactlyInAnyOrder(200,409)
        assertThat(decide(manager, id, false).statusCode()).isEqualTo(400)
        assertThat(decide(manager, id, false, "No autorizado").statusCode()).isEqualTo(200)
        val detail = json(request("GET", "/api/v1/requests/$id", actor=employee))
        assertThat(detail["status"]).isEqualTo("REJECTED")
        assertThat(detail["rejectionReason"]).isEqualTo("No autorizado")
        assertThat(state(admin,id,"IN_PROGRESS").statusCode()).isEqualTo(409)
        assertThat(comment(employee,id,"Otro").statusCode()).isEqualTo(409)
        assertThat(jdbc.queryForObject("select count(*) from trackit.notifications where user_id=? and resource_id=?", Long::class.java, admin.id, UUID.fromString(id))).isGreaterThan(0)
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where entity_id=? and action='REQUEST_APPROVAL_REQUESTED'", Long::class.java, UUID.fromString(id))).isEqualTo(1)
    }

    private fun create(actor: Person, type: String = "SUPPORT", extra: Map<String, Any?> = emptyMap()): HttpResponse<String> = request("POST", "/api/v1/requests", input(type) + extra, actor).also { if (it.statusCode() == 201) record(it) }
    private fun input(type: String = "SUPPORT"): Map<String, Any?> = mapOf("type" to type, "title" to "Solicitud de prueba", "description" to "Descripción de prueba") +
        if (type == "NEW_ASSET") mapOf("requestedItems" to listOf(item(category()))) else emptyMap()
    private fun item(categoryId: UUID, quantity: Any = 1, description: String = "Equipo de prueba"): Map<String, Any?> =
        mapOf("categoryId" to categoryId, "description" to description, "quantity" to quantity)
    private fun category(): UUID {
        val id = UUID.randomUUID().also(categories::add)
        jdbc.update("insert into trackit.asset_categories (id,name,created_at) values (?,?,now())", id, "Test-$id")
        return id
    }
    private fun record(response: HttpResponse<String>) { requestIds.add(UUID.fromString(json(response)["id"] as String)) }
    private fun decide(actor: Person, id: String, approved: Boolean, reason: String? = null): HttpResponse<String> = request("POST", "/api/v1/requests/$id/decision", mapOf("approved" to approved, "reason" to reason), actor)
    private fun state(actor: Person, id: String, status: String): HttpResponse<String> = request("PUT", "/api/v1/requests/$id/status", mapOf("status" to status), actor)
    private fun comment(actor: Person, id: String, body: String): HttpResponse<String> = request("POST", "/api/v1/requests/$id/comments", mapOf("body" to body), actor)
    private fun fixture(role: RoleName, managerId: UUID? = null): Person {
        val id = UUID.randomUUID().also(users::add)
        val email = "request-$id@example.invalid"
        val password = "Test!9a-${UUID.randomUUID()}"
        jdbc.update("insert into trackit.users (id,first_name,last_name,email,password_hash,status,manager_id,created_at,updated_at) values (?,'Test','User',?,?,'ACTIVE',?,now(),now())", id, email, passwords.encode(password), managerId)
        jdbc.update("insert into trackit.user_roles (id,user_id,role_id,created_at) select ?,?,id,now() from trackit.roles where name=?", UUID.randomUUID(), id, role.name)
        return Person(id, email, password)
    }
    private fun asset(owner: Person): UUID {
        val id = UUID.randomUUID().also(assets::add)
        val category = UUID.randomUUID().also(categories::add)
        val location = UUID.randomUUID().also(locations::add)
        jdbc.update("insert into trackit.locations (id,name,type,country,province,city,address,status,created_at) values (?,'Test base','WAREHOUSE','Test','Test','Test','Test address','ACTIVE',now())", location)
        jdbc.update("insert into trackit.asset_categories (id,name,created_at) values (?,?,now())", category, "Test-$category")
        jdbc.update("insert into trackit.assets (id,asset_tag,name,model,status,condition,category_id,location_id,created_at,updated_at) values (?,?,'Test','Test','ACTIVE','GOOD',?,?,now(),now())", id, "Test-$id", category, location)
        jdbc.update("insert into trackit.asset_assignments (id,asset_id,user_id,assigned_by_user_id,assigned_at,assigned_condition,created_at) values (?,?,?,?,now(),'GOOD',now())", UUID.randomUUID(), id, owner.id, owner.id)
        return id
    }
    private fun token(person: Person): String = tokens.getOrPut(person.id) {
        val response = request("POST", "/api/v1/auth/login", mapOf("email" to person.email, "password" to person.password, "clientType" to "MOBILE"))
        check(response.statusCode() == 200) { "No se pudo autenticar el fixture: ${response.statusCode()}" }
        json(response)["accessToken"] as String
    }
    private fun request(method: String, path: String, body: Any? = null, actor: Person? = null): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).timeout(Duration.ofSeconds(25))
        actor?.let { builder.header("Authorization", "Bearer ${token(it)}") }
        if (body != null) builder.header("Content-Type", "application/json")
        builder.method(method, if (body == null) HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
        return client.send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }
    private fun json(response: HttpResponse<String>): Map<*, *> = mapper.readValue(response.body(), Map::class.java)
    private fun items(response: HttpResponse<String>): List<Map<*, *>> {
        assertThat(response.statusCode()).isEqualTo(200)
        @Suppress("UNCHECKED_CAST")
        return json(response)["items"] as List<Map<*, *>>
    }
    private fun concurrently(operations: List<() -> HttpResponse<String>>): List<HttpResponse<String>> {
        val ready = CountDownLatch(operations.size)
        val executor = Executors.newFixedThreadPool(operations.size)
        try {
            return operations.map { operation -> executor.submit<HttpResponse<String>> {
                ready.countDown()
                check(ready.await(10, TimeUnit.SECONDS))
                operation()
            } }.map { it.get(30, TimeUnit.SECONDS) }
        } finally { executor.shutdownNow() }
    }
    private class Person(val id: UUID, val email: String, val password: String)
}
