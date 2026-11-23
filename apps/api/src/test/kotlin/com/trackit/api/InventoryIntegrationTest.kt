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

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = ["spring.application.name=trackit-inventory-tests"])
class InventoryIntegrationTest {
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
    @ValueSource(strings = ["ADMIN", "IT_SUPPORT"])
    fun `inventory operators create edit and trace categories and assets`(role: String) {
        val actor = fixture(RoleName.valueOf(role))
        val category = category(actor)
        val created = createAsset(actor, category)
        assertThat(created.statusCode()).isEqualTo(201)
        val body = json(created)
        val id = UUID.fromString(body["id"] as String)
        val code = body["code"] as String
        assertThat(code).matches("AST-[0-9]{4,}")
        assertThat(created.headers().firstValue("location").orElse("")).isEqualTo("/api/v1/assets/$id")
        assertThat(body["assignedUserId"]).isNull()
        assertThat(body["condition"]).isEqualTo("GOOD")
        val updated = request("PUT", "/api/v1/assets/$id", input(category) + mapOf("name" to "Updated asset", "locationId" to body["locationId"]) - "location", actor)
        assertThat(updated.statusCode()).isEqualTo(200)
        assertThat(json(updated)["code"]).isEqualTo(code)
        assertThat(request("PUT", "/api/v1/assets/$id/state", mapOf("status" to "LOST"), actor).statusCode()).isEqualTo(200)
        assertThat(json(request("GET", "/api/v1/assets/$id", actor = actor))["condition"]).isEqualTo("GOOD")
        val history = items(request("GET", "/api/v1/assets/$id/history", actor = actor))
        assertThat(history.map { it["action"] }).containsExactly("ASSET_CREATED", "ASSET_UPDATED", "ASSET_STATE_CHANGED")
        assertThat(history.map { it["actorId"] }.toSet()).isEqualTo(setOf(actor.id.toString()))
        val renamed = "Renamed ${UUID.randomUUID()}"
        assertThat(request("PUT", "/api/v1/asset-categories/$category", mapOf("name" to renamed), actor).statusCode()).isEqualTo(200)
        assertThat(json(request("GET", "/api/v1/assets/$id", actor = actor))["category"]).isEqualTo(renamed)
        assertThat(items(request("GET", "/api/v1/asset-categories/$category/history", actor = actor)).size).isEqualTo(2)
    }

    @ParameterizedTest
    @ValueSource(strings = ["HR", "MANAGER", "EMPLOYEE"])
    fun `nonoperators cannot mutate inventory or inspect action history`(role: String) {
        val admin = fixture(RoleName.ADMIN)
        val actor = fixture(RoleName.valueOf(role))
        val category = category(admin)
        val asset = UUID.fromString(json(createAsset(admin, category))["id"] as String)
        assertThat(request("GET", "/api/v1/assets", actor = actor).statusCode()).isEqualTo(if (role == "EMPLOYEE") 403 else 200)
        assertThat(request("GET", "/api/v1/assets/$asset", actor = actor).statusCode()).isEqualTo(when (role) { "HR" -> 200; "MANAGER" -> 404; else -> 403 })
        assertThat(request("GET", "/api/v1/asset-categories", actor = actor).statusCode()).isEqualTo(403)
        assertThat(request("POST", "/api/v1/assets", input(category), actor).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/assets/$asset", input(category), actor).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/assets/$asset/state", mapOf("condition" to "POOR"), actor).statusCode()).isEqualTo(403)
        assertThat(request("POST", "/api/v1/asset-categories", mapOf("name" to "Denied"), actor).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/asset-categories/$category/status", mapOf("active" to false), actor).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/asset-categories/$category", mapOf("name" to "Denied"), actor).statusCode()).isEqualTo(403)
        assertThat(request("GET", "/api/v1/assets/$asset/history", actor = actor).statusCode()).isEqualTo(403)
        assertThat(request("GET", "/api/v1/asset-categories/$category/history", actor = actor).statusCode()).isEqualTo(403)
    }

    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `personal assets are scoped to the session for every role`(role: RoleName) {
        val admin = fixture(RoleName.ADMIN)
        val actor = fixture(role)
        val other = fixture(RoleName.EMPLOYEE)
        val category = category(admin)
        val own = UUID.fromString(json(createAsset(admin, category))["id"] as String)
        val foreign = UUID.fromString(json(createAsset(admin, category))["id"] as String)
        assign(own, actor, admin)
        assign(foreign, other, admin)
        val response = request("GET", "/api/v1/me/assets?userId=${other.id}&size=1", actor = actor)
        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(json(response)["totalElements"]).isEqualTo(1)
        assertThat(items(response).single()["id"]).isEqualTo(own.toString())
        assertThat(request("GET", "/api/v1/me/assets/$foreign", actor = actor).statusCode()).isEqualTo(404)
        assertThat(request("GET", "/api/v1/me/assets/$own", actor = actor).statusCode()).isEqualTo(200)
        assertThat(response.body()).doesNotContain("Internal test note", "Test address", "assignedUserId", "password", "locationId")
        returnAsset(own, admin)
        assertThat(items(request("GET", "/api/v1/me/assets", actor = actor))).isEmpty()
        assertThat(request("GET", "/api/v1/me/assets/$own", actor = actor).statusCode()).isEqualTo(404)
    }

    @Test
    fun `anonymous inventory requests require authentication`() {
        listOf("/api/v1/assets", "/api/v1/asset-categories", "/api/v1/me/assets").forEach {
            assertThat(request("GET", it).statusCode()).isEqualTo(401)
        }
    }

    @Test
    fun `category normalization prevents duplicates while serial numbers remain optional`() {
        val admin = fixture(RoleName.ADMIN)
        val category = category(admin)
        val name = json(request("GET", "/api/v1/asset-categories/$category", actor = admin))["name"] as String
        assertThat(request("POST", "/api/v1/asset-categories", mapOf("name" to " ${name.uppercase()} "), admin).statusCode()).isEqualTo(409)
        assertThat(createAsset(admin, category, mapOf("serialNumber" to "")).statusCode()).isEqualTo(201)
        val existing = createAsset(admin, category, mapOf("serialNumber" to "Serial-${UUID.randomUUID()}"))
        val serial = json(existing)["serialNumber"] as String
        assertThat(createAsset(admin, category, mapOf("serialNumber" to " ${serial.uppercase()} ")).statusCode()).isEqualTo(409)
        assertThat(createAsset(admin, category).statusCode()).isEqualTo(201)
    }

    @Test
    fun `filters pagination and literal search reflect persisted asset state`() {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val category = category(admin)
        val first = createAsset(admin, category, mapOf("name" to "Searchable model"))
        val id = UUID.fromString(json(first)["id"] as String)
        createAsset(admin, category, mapOf("status" to "INACTIVE", "condition" to "POOR"))
        assign(id, employee, admin)
        val response = request("GET", "/api/v1/assets?categoryId=$category&status=ACTIVE&condition=GOOD&assigned=true&q=SEARCHABLE&size=1", actor = admin)
        assertThat(json(response)["totalElements"]).isEqualTo(1)
        assertThat(items(response).single()["assignedUserId"]).isEqualTo(employee.id.toString())
        assertThat(items(request("GET", "/api/v1/assets?assigned=false&categoryId=$category", actor = admin)).single()["status"]).isEqualTo("INACTIVE")
        assertThat(items(request("GET", "/api/v1/assets?q=%25_", actor = admin))).isEmpty()
        assertThat(json(request("GET", "/api/v1/assets?categoryId=$category&size=1", actor = admin))["totalPages"]).isEqualTo(2)
    }

    @ParameterizedTest
    @ValueSource(strings = ["page=-1", "size=0", "size=101", "sort=comments", "direction=invalid", "condition=BROKEN", "status=ASSIGNED", "categoryId=invalid", "assigned=invalid"])
    fun `invalid filters return safe validation errors`(query: String) {
        val admin = fixture(RoleName.ADMIN)
        val response = request("GET", "/api/v1/assets?$query", actor = admin)
        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).doesNotContain("org.springframework", "select ", "password")
    }

    @Test
    fun `asset input rejects invalid references states coordinates and client controlled identity`() {
        val admin = fixture(RoleName.ADMIN)
        val category = category(admin)
        val patches = listOf(mapOf("categoryId" to UUID.randomUUID()), mapOf("status" to "ASSIGNED"),
            mapOf("condition" to "BROKEN"), mapOf("assignedUserId" to admin.id), mapOf("code" to "AST-0000"),
            mapOf("name" to " "), mapOf("serialNumber" to "x".repeat(101)), mapOf("renewalDate" to "invalid"),
            mapOf("location" to (locationInput() + ("latitude" to 1))), mapOf("locationId" to UUID.randomUUID()))
        val before = jdbc.queryForObject("select count(*) from trackit.assets", Long::class.java)
        patches.forEach { patch -> assertThat(createAsset(admin, category, patch).statusCode()).isEqualTo(400) }
        assertThat(jdbc.queryForObject("select count(*) from trackit.assets", Long::class.java)).isEqualTo(before)
        assertThat(createAsset(admin, category, mapOf("location" to null)).statusCode()).isEqualTo(400)
    }

    @Test
    fun `updates preserve assignment identity and avoid duplicate history or locations`() {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val category = category(admin)
        val created = json(createAsset(admin, category))
        val id = UUID.fromString(created["id"] as String)
        assign(id, employee, admin)
        val payload = input(category) + mapOf("renewalDate" to "2030-11-09", "condition" to "FAIR")
        assertThat(request("PUT", "/api/v1/assets/$id", payload, admin).statusCode()).isEqualTo(200)
        val updated = json(request("GET", "/api/v1/assets/$id", actor = admin))
        assertThat(updated["locationId"]).isEqualTo(created["locationId"])
        assertThat(updated["assignedUserId"]).isEqualTo(employee.id.toString())
        assertThat(updated["code"]).isEqualTo(created["code"])
        assertThat(updated["renewalDate"]).isEqualTo("2030-11-09")
        val count = items(request("GET", "/api/v1/assets/$id/history", actor = admin)).size
        assertThat(request("PUT", "/api/v1/assets/$id", payload, admin).statusCode()).isEqualTo(200)
        assertThat(request("PUT", "/api/v1/assets/$id/state", mapOf("condition" to "FAIR"), admin).statusCode()).isEqualTo(200)
        assertThat(items(request("GET", "/api/v1/assets/$id/history", actor = admin)).size).isEqualTo(count)
        assertThat(request("GET", "/api/v1/assets/$id/history", actor = admin).body()).doesNotContain("Internal test note")
    }

    @ParameterizedTest
    @ValueSource(strings = ["INACTIVE", "LOST"])
    fun `unavailable state closes assignments and database prevents assigning the unavailable asset`(status: String) {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val category = category(admin)
        val id = UUID.fromString(json(createAsset(admin, category))["id"] as String)
        assign(id, employee, admin)
        assertThat(request("PUT", "/api/v1/assets/$id/state", mapOf("status" to status), admin).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select count(*) from trackit.asset_assignments where asset_id = ? and returned_at is null", Long::class.java, id)).isEqualTo(0)
        org.junit.jupiter.api.assertThrows<org.springframework.dao.DataAccessException> { assign(id, employee, admin) }
        assertThat(request("PUT", "/api/v1/assets/$id/state", mapOf("status" to "ACTIVE"), admin).statusCode()).isEqualTo(200)
        assign(id, employee, admin)
    }

    @ParameterizedTest
    @ValueSource(strings = ["INACTIVE,state", "LOST,state", "INACTIVE,edit", "LOST,edit"])
    fun `unavailable assets end ownership once without recording a physical return`(scenario: String) {
        val (status, route) = scenario.split(",")
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val category = category(admin)
        val created = json(createAsset(admin, category))
        val id = UUID.fromString(created["id"] as String)
        val location = UUID.fromString(created["locationId"] as String)
        assign(id, employee, admin)
        val path = "/api/v1/assets/$id" + if (route == "state") "/state" else ""
        val input = if (route == "state") mapOf("status" to status) else input(category) + mapOf("status" to status, "location" to null, "locationId" to location)
        val result = request("PUT", path, input, admin)
        assertThat(result.statusCode()).isEqualTo(200)
        assertThat(json(result)["assignedUserId"]).isNull()
        assertThat((json(result)["closedAssignment"] as Map<*, *>)["userId"]).isEqualTo(employee.id.toString())
        val row = jdbc.queryForMap("select * from trackit.asset_assignments where asset_id=?", id)
        assertThat(row["closure_reason"]).isEqualTo("ASSET_$status")
        assertThat(row["returned_at"]).isNotNull()
        assertThat(row["returned_condition"]).isNull()
        assertThat(row["returned_by_user_id"]).isEqualTo(admin.id)
        assertThat(items(request("GET", "/api/v1/me/assets", actor = employee))).isEmpty()
        assertThat(request("GET", "/api/v1/me/assets/$id", actor = employee).statusCode()).isEqualTo(404)
        assertThat(items(request("GET", "/api/v1/assignments?assetId=$id&status=RETURNED", actor = admin))).isEmpty()
        assertThat(items(request("GET", "/api/v1/assignments?assetId=$id&status=CLOSED", actor = admin)).single()["status"]).isEqualTo("CLOSED")
        assertThat(items(request("GET", "/api/v1/reports/ASSIGNMENTS?userId=${employee.id}&status=CLOSED", actor = admin)).single()["status"]).isEqualTo("CLOSED")
        assertThat(items(request("GET", "/api/v1/reports/ASSIGNMENTS?userId=${employee.id}&status=RETURNED", actor = admin))).isEmpty()
        assertThat(request("PUT", path, input, admin).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select count(*) from trackit.notifications where user_id=? and resource_id=? and title='Asignación finalizada'", Long::class.java, employee.id, id)).isEqualTo(1)
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where entity_id=? and action='ASSET_ASSIGNMENT_CLOSED'", Long::class.java, id)).isEqualTo(1)
        assertThat(request("PUT", "/api/v1/assets/$id/state", mapOf("status" to "ACTIVE"), admin).statusCode()).isEqualTo(200)
        assertThat(json(request("GET", "/api/v1/assets/$id", actor = admin))["assignedUserId"]).isNull()
        assertThat(jdbc.queryForObject("select location_id from trackit.assets where id=?", UUID::class.java, id)).isEqualTo(location)
    }

    @Test
    fun `state input rejects empty patch and missing resources return not found`() {
        val admin = fixture(RoleName.ADMIN)
        val category = category(admin)
        val id = UUID.fromString(json(createAsset(admin, category))["id"] as String)
        assertThat(request("PUT", "/api/v1/assets/$id/state", emptyMap<String, Any>(), admin).statusCode()).isEqualTo(400)
        assertThat(request("GET", "/api/v1/assets/${UUID.randomUUID()}", actor = admin).statusCode()).isEqualTo(404)
        assertThat(request("GET", "/api/v1/asset-categories/${UUID.randomUUID()}", actor = admin).statusCode()).isEqualTo(404)
        assertThat(items(request("GET", "/api/v1/assets/$id/history?page=1", actor = admin))).isEmpty()
    }

    @Test
    fun `category rename and asset changes retain history with no physical deletion route`() {
        val admin = fixture(RoleName.ADMIN)
        val category = category(admin)
        val id = UUID.fromString(json(createAsset(admin, category))["id"] as String)
        assertThat(request("DELETE", "/api/v1/assets/$id", actor = admin).statusCode()).isEqualTo(405)
        assertThat(request("DELETE", "/api/v1/asset-categories/$category", actor = admin).statusCode()).isEqualTo(405)
        assertThat(request("GET", "/api/v1/assets/$id", actor = admin).statusCode()).isEqualTo(200)
    }

    @Test
    fun `concurrent creation generates distinct server codes`() {
        val first = fixture(RoleName.ADMIN)
        val second = fixture(RoleName.IT_SUPPORT)
        val category = category(first)
        token(first)
        token(second)
        val responses = concurrently(listOf(first, second)) { request("POST", "/api/v1/assets", input(category), it) }
        responses.filter { it.statusCode() == 201 }.forEach(::recordAsset)
        assertThat(responses.map { it.statusCode() }).containsOnly(201)
        assertThat(responses.map { json(it)["code"] }.toSet()).hasSize(2)
    }

    @Test
    fun `concurrent serial conflict rolls back location asset and history together`() {
        val first = fixture(RoleName.ADMIN)
        val second = fixture(RoleName.IT_SUPPORT)
        val category = category(first)
        token(first)
        token(second)
        val otherCategory = category(second)
        val beforeLocations = jdbc.queryForObject("select count(*) from trackit.locations", Long::class.java)!!
        val serial = "Concurrent-${UUID.randomUUID()}"
        val responses = concurrently(listOf(first, second)) { request("POST", "/api/v1/assets", input(if (it.id == first.id) category else otherCategory) + ("serialNumber" to serial), it) }
        responses.filter { it.statusCode() == 201 }.forEach(::recordAsset)
        assertThat(responses.map { it.statusCode() }).containsExactlyInAnyOrder(201, 409)
        assertThat(jdbc.queryForObject("select count(*) from trackit.locations", Long::class.java)).isEqualTo(beforeLocations + 1)
        assertThat(jdbc.queryForObject("select count(*) from trackit.assets where serial_number = ?", Long::class.java, serial)).isEqualTo(1)
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where entity_type = 'ASSET' and entity_id = ?", Long::class.java, assets.single())).isEqualTo(1)
    }

    @Test
    fun `HR can read global assets including unassigned stock without write access`() {
        val admin = fixture(RoleName.ADMIN)
        val hr = fixture(RoleName.HR)
        val category = category(admin)
        val stock = UUID.fromString(json(createAsset(admin, category))["id"] as String)
        val other = fixture(RoleName.EMPLOYEE)
        val assigned = UUID.fromString(json(createAsset(admin, category))["id"] as String)
        assign(assigned, other, admin)
        val page = request("GET", "/api/v1/assets?categoryId=$category&size=1", actor = hr)
        assertThat(json(page)["totalElements"]).isEqualTo(2)
        assertThat(json(page)["totalPages"]).isEqualTo(2)
        assertThat(request("GET", "/api/v1/assets/$stock", actor = hr).statusCode()).isEqualTo(200)
        assertThat(request("GET", "/api/v1/assets/$assigned", actor = hr).statusCode()).isEqualTo(200)
        assertThat(items(request("GET", "/api/v1/assets?assigned=false&categoryId=$category", actor = hr)).single()["id"]).isEqualTo(stock.toString())
    }

    @Test
    fun `manager scope applies before filters counts pages and detail and follows current team`() {
        val admin = fixture(RoleName.ADMIN)
        val manager = fixture(RoleName.MANAGER)
        val report = fixture(RoleName.EMPLOYEE, manager.id)
        val otherManager = fixture(RoleName.MANAGER)
        val otherReport = fixture(RoleName.EMPLOYEE, otherManager.id)
        val subordinateManager = fixture(RoleName.MANAGER, manager.id)
        val indirectReport = fixture(RoleName.EMPLOYEE, subordinateManager.id)
        val category = category(admin)
        fun assetFor(user: Person?): UUID {
            val id = UUID.fromString(json(createAsset(admin, category))["id"] as String)
            if (user != null) assign(id, user, admin)
            return id
        }
        val visible = listOf(assetFor(report), assetFor(report))
        val forbidden = listOf(assetFor(manager), assetFor(otherReport), assetFor(indirectReport), assetFor(null))
        val historical = assetFor(report)
        returnAsset(historical, admin)
        val page = request("GET", "/api/v1/assets?categoryId=$category&size=1", actor = manager)
        assertThat(page.statusCode()).isEqualTo(200)
        assertThat(json(page)["totalElements"]).isEqualTo(2)
        assertThat(json(page)["totalPages"]).isEqualTo(2)
        assertThat(items(page).single()["assignedUserId"]).isEqualTo(report.id.toString())
        visible.forEach { assertThat(request("GET", "/api/v1/assets/$it", actor = manager).statusCode()).isEqualTo(200) }
        (forbidden + historical).forEach { assertThat(request("GET", "/api/v1/assets/$it", actor = manager).statusCode()).isEqualTo(404) }
        val code = json(request("GET", "/api/v1/assets/${forbidden.first()}", actor = admin))["code"]
        assertThat(json(request("GET", "/api/v1/assets?q=$code", actor = manager))["totalElements"]).isEqualTo(0)
        assertThat(items(request("GET", "/api/v1/assets?assigned=false", actor = manager))).isEmpty()
        assertThat(items(request("GET", "/api/v1/assets?assigned=true&status=ACTIVE&condition=GOOD&categoryId=$category", actor = manager)).size).isEqualTo(2)
        assertThat(items(request("GET", "/api/v1/me/assets", actor = manager)).single()["id"]).isEqualTo(forbidden.first().toString())
        jdbc.update("update trackit.users set manager_id = ? where id = ?", otherManager.id, report.id)
        assertThat(items(request("GET", "/api/v1/assets", actor = manager))).isEmpty()
        assertThat(request("GET", "/api/v1/assets/${visible.first()}", actor = manager).statusCode()).isEqualTo(404)
    }

    @ParameterizedTest
    @ValueSource(strings = ["ADMIN", "IT_SUPPORT"])
    fun `category deactivation preserves assets blocks new links and reactivation restores selection`(role: String) {
        val actor = fixture(RoleName.valueOf(role))
        val category = category(actor)
        val created = json(request("GET", "/api/v1/asset-categories/$category", actor = actor))
        assertThat(created["active"]).isEqualTo(true)
        assertThat(java.time.Instant.parse(created["updatedAt"] as String)).isAfterOrEqualTo(java.time.Instant.parse(created["createdAt"] as String))
        val asset = json(createAsset(actor, category))
        val id = asset["id"] as String
        val deactivated = request("PUT", "/api/v1/asset-categories/$category/status", mapOf("active" to false), actor)
        assertThat(deactivated.statusCode()).isEqualTo(200)
        assertThat(json(deactivated)["active"]).isEqualTo(false)
        val updatedAt = jdbc.queryForObject("select updated_at from trackit.asset_categories where id = ?", java.time.OffsetDateTime::class.java, category)
        assertThat(request("PUT", "/api/v1/asset-categories/$category/status", mapOf("active" to false), actor).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select updated_at from trackit.asset_categories where id = ?", java.time.OffsetDateTime::class.java, category)).isEqualTo(updatedAt)
        val before = items(request("GET", "/api/v1/asset-categories/$category/history", actor = actor)).size
        assertThat(before).isEqualTo(2)
        assertThat(createAsset(actor, category).statusCode()).isEqualTo(400)
        val otherCategory = category(actor)
        val otherAsset = json(createAsset(actor, otherCategory))
        assertThat(request("PUT", "/api/v1/assets/${otherAsset["id"]}", input(category), actor).statusCode()).isEqualTo(400)
        assertThat(request("PUT", "/api/v1/assets/$id", input(category) + ("name" to "Existing link retained"), actor).statusCode()).isEqualTo(200)
        assertThat(json(request("GET", "/api/v1/assets/$id", actor = actor))["categoryId"]).isEqualTo(category.toString())
        assertThat(items(request("GET", "/api/v1/asset-categories?active=false", actor = actor)).single()["id"]).isEqualTo(category.toString())
        assertThat(items(request("GET", "/api/v1/asset-categories?active=true", actor = actor)).map { it["id"] }).doesNotContain(category.toString())
        val activated = request("PUT", "/api/v1/asset-categories/$category/status", mapOf("active" to true), actor)
        assertThat(json(activated)["active"]).isEqualTo(true)
        assertThat(createAsset(actor, category).statusCode()).isEqualTo(201)
        assertThat(items(request("GET", "/api/v1/asset-categories/$category/history", actor = actor)).map { it["action"] })
            .containsExactly("CATEGORY_CREATED", "CATEGORY_STATUS_CHANGED", "CATEGORY_STATUS_CHANGED")
    }

    @Test
    fun `category status requires a boolean and profile update cannot bypass status operation`() {
        val admin = fixture(RoleName.ADMIN)
        val category = category(admin)
        listOf(emptyMap<String, Any?>(), mapOf("active" to null), mapOf("active" to "invalid")).forEach {
            assertThat(request("PUT", "/api/v1/asset-categories/$category/status", it, admin).statusCode()).isEqualTo(400)
        }
        assertThat(request("PUT", "/api/v1/asset-categories/$category", mapOf("name" to "Test category", "active" to false), admin).statusCode()).isEqualTo(400)
        assertThat(request("GET", "/api/v1/asset-categories?active=invalid", actor = admin).statusCode()).isEqualTo(400)
        assertThat(json(request("GET", "/api/v1/asset-categories/$category", actor = admin))["active"]).isEqualTo(true)
    }

    private fun fixture(role: RoleName, managerId: UUID? = null): Person {
        val id = UUID.randomUUID().also(users::add)
        val email = "inventory-$id@example.invalid"
        val password = "Test!9a-${UUID.randomUUID()}"
        jdbc.update("insert into trackit.users (id,first_name,last_name,email,password_hash,status,manager_id,created_at,updated_at) values (?,'Test','User',?,?,'ACTIVE',?,now(),now())",
            id, email, passwords.encode(password), managerId)
        jdbc.update("insert into trackit.user_roles (id,user_id,role_id,created_at) select ?,?,id,now() from trackit.roles where name = ?", UUID.randomUUID(), id, role.name)
        return Person(id, email, password)
    }

    private fun category(actor: Person): UUID {
        val response = request("POST", "/api/v1/asset-categories", mapOf("name" to "Test ${UUID.randomUUID()}", "description" to "Test category"), actor)
        assertThat(response.statusCode()).isEqualTo(201)
        return UUID.fromString(json(response)["id"] as String).also(categories::add)
    }

    private fun input(category: UUID): Map<String, Any?> = mapOf("name" to "Test asset", "model" to "Test model", "categoryId" to category,
        "status" to "ACTIVE", "condition" to "GOOD", "notes" to "Internal test note", "location" to locationInput())
    private fun locationInput(): Map<String, Any?> = mapOf("name" to "Test warehouse", "country" to "Test", "province" to "Test", "city" to "Test", "address" to "Test address")
    private fun createAsset(actor: Person, category: UUID, extra: Map<String, Any?> = emptyMap()): HttpResponse<String> =
        request("POST", "/api/v1/assets", input(category) + extra, actor).also { if (it.statusCode() == 201) recordAsset(it) }
    private fun recordAsset(response: HttpResponse<String>) {
        assets.add(UUID.fromString(json(response)["id"] as String))
        locations.add(UUID.fromString(json(response)["locationId"] as String))
    }
    private fun assign(asset: UUID, user: Person, actor: Person) {
        jdbc.update("insert into trackit.asset_assignments (id,asset_id,user_id,assigned_by_user_id,assigned_at,assigned_condition,created_at) values (?,?,?,?,now(),'GOOD',now())",
            UUID.randomUUID(), asset, user.id, actor.id)
    }
    private fun returnAsset(asset: UUID, actor: Person) {
        jdbc.update("update trackit.asset_assignments set returned_at=now(),returned_condition='GOOD',returned_by_user_id=? where asset_id=? and returned_at is null", actor.id, asset)
    }
    private fun token(person: Person): String = tokens.getOrPut(person.id) {
        val response = request("POST", "/api/v1/auth/login", mapOf("email" to person.email, "password" to person.password, "clientType" to "MOBILE"))
        check(response.statusCode() == 200) { "No se pudo autenticar el fixture de prueba: ${response.statusCode()}" }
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
    private fun concurrently(people: List<Person>, operation: (Person) -> HttpResponse<String>): List<HttpResponse<String>> {
        val ready = CountDownLatch(people.size)
        val executor = Executors.newFixedThreadPool(people.size)
        try {
            return people.map { person -> executor.submit<HttpResponse<String>> {
                ready.countDown()
                check(ready.await(10, TimeUnit.SECONDS))
                operation(person)
            } }.map { it.get(30, TimeUnit.SECONDS) }
        } finally { executor.shutdownNow() }
    }
    private class Person(val id: UUID, val email: String, val password: String)
}
