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
    properties = ["spring.application.name=trackit-assignment-tests"])
class AssignmentIntegrationTest {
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
    fun `operators assign return update received condition and retain assignment history`(role: String) {
        val actor = fixture(RoleName.valueOf(role))
        val employee = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val created = assign(actor, asset, employee)
        assertThat(created.statusCode()).isEqualTo(201)
        val body = json(created)
        val id = body["id"] as String
        assertThat(created.headers().firstValue("location").orElse("")).isEqualTo("/api/v1/assignments/$id")
        assertThat(body["assignedByUserId"]).isEqualTo(actor.id.toString())
        assertThat(body["assignedCondition"]).isEqualTo("GOOD")
        assertThat(body["status"]).isEqualTo("ACTIVE")
        assertThat(body["returnedAt"]).isNull()
        assertThat(created.body()).doesNotContain("password", "Test address")
        assertThat(items(request("GET", "/api/v1/me/assets", actor = employee)).single()["id"]).isEqualTo(asset.toString())
        val destination = location()
        val returned = request("POST", "/api/v1/assignments/$id/return", mapOf("returnedCondition" to "POOR", "returnNotes" to "Test received note", "locationId" to destination), actor)
        assertThat(returned.statusCode()).isEqualTo(200)
        val result = json(returned)
        assertThat(result["id"]).isEqualTo(id)
        assertThat(result["status"]).isEqualTo("RETURNED")
        assertThat(result["assignedCondition"]).isEqualTo("GOOD")
        assertThat(result["returnedCondition"]).isEqualTo("POOR")
        assertThat(result["returnedByUserId"]).isEqualTo(actor.id.toString())
        assertThat(result["returnNotes"]).isEqualTo("Test received note")
        assertThat(java.time.Instant.parse(result["returnedAt"] as String)).isAfterOrEqualTo(java.time.Instant.parse(result["assignedAt"] as String))
        val inventory = json(request("GET", "/api/v1/assets/$asset", actor = actor))
        assertThat(inventory["condition"]).isEqualTo("POOR")
        assertThat(inventory["locationId"]).isEqualTo(destination.toString())
        assertThat(inventory["status"]).isEqualTo("ACTIVE")
        assertThat(inventory["assignedUserId"]).isNull()
        assertThat(items(request("GET", "/api/v1/me/assets", actor = employee))).isEmpty()
        assertThat(items(request("GET", "/api/v1/assets/$asset/assignments", actor = actor)).single()["id"]).isEqualTo(id)
        assertThat(items(request("GET", "/api/v1/assets/$asset/history", actor = actor)).map { it["action"] })
            .containsExactly("ASSET_ASSIGNED", "ASSET_RETURNED")
        assertThat(request("GET", "/api/v1/assets/$asset/history", actor = actor).body()).doesNotContain("Test assignment note", "Test received note")
    }

    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `every active user role can receive an asset`(role: RoleName) {
        val support = fixture(RoleName.IT_SUPPORT)
        val user = fixture(role)
        val asset = asset()
        assertThat(assign(support, asset, user).statusCode()).isEqualTo(201)
        assertThat(items(request("GET", "/api/v1/me/assets", actor = user)).single()["id"]).isEqualTo(asset.toString())
    }

    @ParameterizedTest
    @ValueSource(strings = ["HR", "MANAGER", "EMPLOYEE"])
    fun `nonoperators cannot read assignments or mutate them even with known own identifiers`(role: String) {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.valueOf(role))
        val asset = asset()
        val id = json(assign(admin, asset, user))["id"]
        assertThat(request("GET", "/api/v1/assignments", actor = user).statusCode()).isEqualTo(403)
        assertThat(request("GET", "/api/v1/assignments/$id", actor = user).statusCode()).isEqualTo(403)
        assertThat(request("GET", "/api/v1/assets/$asset/assignments", actor = user).statusCode()).isEqualTo(403)
        assertThat(assign(user, asset, user).statusCode()).isEqualTo(403)
        assertThat(request("POST", "/api/v1/assignments/batch", mapOf("assetIds" to listOf(asset), "userId" to user.id), user).statusCode()).isEqualTo(403)
        assertThat(request("POST", "/api/v1/assignments/$id/return", returned(), user).statusCode()).isEqualTo(403)
        assertThat(request("POST", "/api/v1/assignments/$id/reassign", returned() + ("userId" to admin.id), user).statusCode()).isEqualTo(403)
        assertThat(activeCount(asset)).isEqualTo(1)
    }

    @Test
    fun `anonymous operations require authentication`() {
        val id = UUID.randomUUID()
        listOf("/api/v1/assignments", "/api/v1/assignments/$id", "/api/v1/assets/$id/assignments").forEach {
            assertThat(request("GET", it).statusCode()).isEqualTo(401)
        }
        assertThat(request("POST", "/api/v1/assignments", mapOf("assetId" to id, "userId" to id)).statusCode()).isEqualTo(401)
        assertThat(request("POST", "/api/v1/assignments/$id/return", returned()).statusCode()).isEqualTo(401)
    }

    @ParameterizedTest
    @ValueSource(strings = ["INACTIVE", "LOST"])
    fun `nonactive assets cannot be assigned and state changes close existing assignments`(state: String) {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset(state)
        assertThat(assign(admin, asset, user).statusCode()).isEqualTo(409)
        jdbc.update("update trackit.assets set status='ACTIVE' where id=?", asset)
        val id = json(assign(admin, asset, user))["id"]
        assertThat(request("PUT", "/api/v1/assets/$asset/state", mapOf("status" to state), admin).statusCode()).isEqualTo(200)
        assertThat(request("POST", "/api/v1/assignments/$id/return", returned(), admin).statusCode()).isEqualTo(409)
        assertThat(json(request("GET", "/api/v1/assignments/$id", actor = admin))["status"]).isEqualTo("CLOSED")
        assertThat(json(request("GET", "/api/v1/assets/$asset", actor = admin))["status"]).isEqualTo(state)
        assertThat(assign(admin, asset, user).statusCode()).isEqualTo(409)
    }

    @Test
    fun `inactive recipients cannot receive new assets and can return previous assets`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val first = asset()
        val id = json(assign(admin, first, user))["id"]
        assertThat(request("PUT", "/api/v1/users/${user.id}/status", mapOf("status" to "INACTIVE"), admin).statusCode()).isEqualTo(200)
        assertThat(assign(admin, asset(), user).statusCode()).isEqualTo(409)
        assertThat(request("POST", "/api/v1/assignments/$id/return", returned(), admin).statusCode()).isEqualTo(200)
    }

    @Test
    fun `return followed by new assignment keeps previous identity condition and dates`() {
        val admin = fixture(RoleName.ADMIN)
        val first = fixture(RoleName.EMPLOYEE)
        val second = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val old = json(assign(admin, asset, first))
        assertThat(assign(admin, asset, second).statusCode()).isEqualTo(409)
        assertThat(request("POST", "/api/v1/assignments/${old["id"]}/return", returned("FAIR"), admin).statusCode()).isEqualTo(200)
        val next = json(assign(admin, asset, second))
        assertThat(next["id"]).isNotEqualTo(old["id"])
        assertThat(next["assignedCondition"]).isEqualTo("FAIR")
        assertThat(activeCount(asset)).isEqualTo(1)
        val history = items(request("GET", "/api/v1/assets/$asset/assignments", actor = admin))
        assertThat(history.map { it["status"] }).containsExactly("RETURNED", "ACTIVE")
        assertThat(history.first()["assignedAt"]).isEqualTo(old["assignedAt"])
        assertThat(history.first()["assignedCondition"]).isEqualTo("GOOD")
        val repeated = request("POST", "/api/v1/assignments/${old["id"]}/return", returned("POOR"), admin)
        assertThat(repeated.statusCode()).isEqualTo(409)
        assertThat(activeCount(asset)).isEqualTo(1)
        assertThat(json(request("GET", "/api/v1/assets/$asset", actor = admin))["condition"]).isEqualTo("FAIR")
        assertThat(items(request("GET", "/api/v1/assets/$asset/history", actor = admin)).size).isEqualTo(3)
    }

    @Test
    fun `atomic reassignment closes previous record and opens new one with received condition`() {
        val admin = fixture(RoleName.ADMIN)
        val support = fixture(RoleName.IT_SUPPORT)
        val first = fixture(RoleName.EMPLOYEE)
        val second = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val old = json(assign(admin, asset, first))
        val response = request("POST", "/api/v1/assignments/${old["id"]}/reassign", returned("FAIR") + mapOf("userId" to second.id, "notes" to "Test new assignment"), support)
        assertThat(response.statusCode()).isEqualTo(200)
        val body = json(response)
        val previous = body["returned"] as Map<*, *>
        val next = body["assigned"] as Map<*, *>
        assertThat(previous["id"]).isEqualTo(old["id"])
        assertThat(previous["returnedByUserId"]).isEqualTo(support.id.toString())
        assertThat(previous["assignedByUserId"]).isEqualTo(admin.id.toString())
        assertThat(previous["assignedCondition"]).isEqualTo("GOOD")
        assertThat(next["id"]).isNotEqualTo(old["id"])
        assertThat(next["userId"]).isEqualTo(second.id.toString())
        assertThat(next["assignedByUserId"]).isEqualTo(support.id.toString())
        assertThat(next["assignedCondition"]).isEqualTo("FAIR")
        assertThat(next["assignedAt"]).isEqualTo(previous["returnedAt"])
        assertThat(activeCount(asset)).isEqualTo(1)
        assertThat(items(request("GET", "/api/v1/me/assets", actor = first))).isEmpty()
        assertThat(items(request("GET", "/api/v1/me/assets", actor = second)).single()["id"]).isEqualTo(asset.toString())
        assertThat(items(request("GET", "/api/v1/assets/$asset/history", actor = admin)).map { it["action"] })
            .containsExactly("ASSET_ASSIGNED", "ASSET_RETURNED", "ASSET_ASSIGNED")
    }

    @ParameterizedTest
    @ValueSource(strings = ["same-recipient", "inactive-recipient", "lost-asset", "invalid-location"])
    fun `failed reassignment leaves previous assignment asset and history unchanged`(scenario: String) {
        val admin = fixture(RoleName.ADMIN)
        val first = fixture(RoleName.EMPLOYEE)
        val second = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val old = json(assign(admin, asset, first))
        if (scenario == "inactive-recipient") jdbc.update("update trackit.users set status='INACTIVE' where id=?", second.id)
        if (scenario == "lost-asset") jdbc.update("update trackit.assets set status='LOST' where id=?", asset)
        val payload = returned("POOR") + ("userId" to if (scenario == "same-recipient") first.id else second.id) +
            if (scenario == "invalid-location") mapOf("locationId" to UUID.randomUUID()) else emptyMap()
        val response = request("POST", "/api/v1/assignments/${old["id"]}/reassign", payload, admin)
        assertThat(response.statusCode()).isEqualTo(if (scenario == "invalid-location") 400 else 409)
        assertThat(json(request("GET", "/api/v1/assignments/${old["id"]}", actor = admin))["status"]).isEqualTo("ACTIVE")
        assertThat(jdbc.queryForObject("select count(*) from trackit.asset_assignments where asset_id=?", Long::class.java, asset)).isEqualTo(1)
        assertThat(jdbc.queryForObject("select condition from trackit.assets where id=?", String::class.java, asset)).isEqualTo("GOOD")
        assertThat(items(request("GET", "/api/v1/assets/$asset/history", actor = admin)).size).isEqualTo(1)
    }

    @Test
    fun `batch assignment preserves requested order and creates all records`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val ids = listOf(asset(), asset(), asset())
        val response = request("POST", "/api/v1/assignments/batch", mapOf("assetIds" to ids, "userId" to user.id, "notes" to "Test batch"), admin)
        assertThat(response.statusCode()).isEqualTo(201)
        val result = json(response)["items"] as List<*>
        assertThat(result.map { (it as Map<*, *>)["assetId"] }).isEqualTo(ids.map(UUID::toString))
        ids.forEach { assertThat(activeCount(it)).isEqualTo(1) }
        assertThat(items(request("GET", "/api/v1/me/assets", actor = user)).size).isEqualTo(3)
    }

    @ParameterizedTest
    @ValueSource(strings = ["unavailable", "already-assigned", "missing"])
    fun `batch failure rolls back earlier assignments asset timestamps and events`(scenario: String) {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val first = asset()
        val invalid = if (scenario == "missing") UUID.randomUUID() else asset(if (scenario == "unavailable") "LOST" else "ACTIVE")
        if (scenario == "already-assigned") assign(admin, invalid, user)
        val previousDate = jdbc.queryForObject("select updated_at from trackit.assets where id=?", java.time.OffsetDateTime::class.java, first)
        val response = request("POST", "/api/v1/assignments/batch", mapOf("assetIds" to listOf(first, invalid), "userId" to user.id), admin)
        assertThat(response.statusCode()).isEqualTo(if (scenario == "missing") 404 else 409)
        assertThat(activeCount(first)).isZero()
        assertThat(jdbc.queryForObject("select updated_at from trackit.assets where id=?", java.time.OffsetDateTime::class.java, first)).isEqualTo(previousDate)
        assertThat(items(request("GET", "/api/v1/assets/$first/history", actor = admin))).isEmpty()
    }

    @Test
    fun `invalid batches and client controlled assignment metadata are rejected`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val batches = listOf(emptyList(), listOf(asset, asset), listOf(null), List(51) { UUID.randomUUID() })
        batches.forEach { ids -> assertThat(request("POST", "/api/v1/assignments/batch", mapOf("assetIds" to ids, "userId" to user.id), admin).statusCode()).isEqualTo(400) }
        listOf(mapOf("assignedAt" to "2000-01-01T00:00:00Z"), mapOf("assignedByUserId" to user.id), mapOf("assignedCondition" to "NEW"),
            mapOf("status" to "RETURNED"), mapOf("notes" to "x".repeat(1001)), mapOf("notes" to "invalid\u0000note")).forEach { extra ->
            assertThat(request("POST", "/api/v1/assignments", mapOf("assetId" to asset, "userId" to user.id) + extra, admin).statusCode()).isEqualTo(400)
        }
        assertThat(activeCount(asset)).isZero()
    }

    @Test
    fun `invalid return input leaves assignment open and preserves current condition`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val id = json(assign(admin, asset, user))["id"]
        val inactiveLocation = location()
        jdbc.update("update trackit.locations set status='INACTIVE' where id=?", inactiveLocation)
        val invalid = listOf(emptyMap<String, Any?>(), mapOf("returnedCondition" to "BROKEN"), returned() + ("returnedAt" to "2000-01-01T00:00:00Z"),
            returned() + ("returnedByUserId" to user.id), returned() + ("locationId" to UUID.randomUUID()), returned() + ("locationId" to inactiveLocation),
            returned() + ("returnNotes" to "x".repeat(1001)), returned() + ("returnNotes" to "invalid\u0000note"))
        invalid.forEach { body -> assertThat(request("POST", "/api/v1/assignments/$id/return", body, admin).statusCode()).isEqualTo(400) }
        assertThat(activeCount(asset)).isEqualTo(1)
        assertThat(jdbc.queryForObject("select condition from trackit.assets where id=?", String::class.java, asset)).isEqualTo("GOOD")
        assertThat(items(request("GET", "/api/v1/assets/$asset/history", actor = admin)).size).isEqualTo(1)
    }

    @Test
    fun `list filters search and asset history paginate without losing returned records`() {
        val admin = fixture(RoleName.ADMIN)
        val first = fixture(RoleName.EMPLOYEE)
        val second = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val initial = json(assign(admin, asset, first))
        request("POST", "/api/v1/assignments/${initial["id"]}/return", returned(), admin)
        assign(admin, asset, second)
        val response = request("GET", "/api/v1/assignments?assetId=$asset&status=ACTIVE&userId=${second.id}&size=1&q=TEST", actor = admin)
        assertThat(json(response)["totalElements"]).isEqualTo(1)
        assertThat(items(response).single()["userId"]).isEqualTo(second.id.toString())
        assertThat(items(request("GET", "/api/v1/assignments?assetId=$asset&status=RETURNED", actor = admin)).single()["userId"]).isEqualTo(first.id.toString())
        assertThat(items(request("GET", "/api/v1/assignments?q=%25_", actor = admin))).isEmpty()
        val history = request("GET", "/api/v1/assets/$asset/assignments?size=1", actor = admin)
        assertThat(json(history)["totalElements"]).isEqualTo(2)
        assertThat(json(history)["totalPages"]).isEqualTo(2)
        assertThat(items(history).single()["id"]).isEqualTo(initial["id"])
        assertThat(items(request("GET", "/api/v1/assets/${asset()}/assignments", actor = admin))).isEmpty()
        assertThat(request("GET", "/api/v1/assets/${UUID.randomUUID()}/assignments", actor = admin).statusCode()).isEqualTo(404)
        assertThat(request("GET", "/api/v1/assignments/${UUID.randomUUID()}", actor = admin).statusCode()).isEqualTo(404)
    }

    @ParameterizedTest
    @ValueSource(strings = ["page=-1", "size=0", "size=101", "sort=passwordHash", "direction=invalid", "status=LOST", "assetId=invalid", "userId=invalid"])
    fun `invalid filters return sanitized errors`(query: String) {
        val admin = fixture(RoleName.ADMIN)
        val response = request("GET", "/api/v1/assignments?$query", actor = admin)
        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).doesNotContain("org.springframework", "select ")
    }

    @Test
    fun `future movements cannot be silently backdated by the server`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val id = UUID.randomUUID()
        jdbc.update("insert into trackit.asset_assignments (id,asset_id,user_id,assigned_by_user_id,assigned_at,assigned_condition,created_at) values (?,?,?,?,now()+interval '1 day','GOOD',now())", id, asset, user.id, admin.id)
        assertThat(request("POST", "/api/v1/assignments/$id/return", returned(), admin).statusCode()).isEqualTo(409)
        assertThat(activeCount(asset)).isEqualTo(1)
        jdbc.update("update trackit.asset_assignments set returned_at=assigned_at+interval '1 hour',returned_condition='GOOD',returned_by_user_id=? where id=?", admin.id, id)
        assertThat(assign(admin, asset, user).statusCode()).isEqualTo(409)
        assertThat(jdbc.queryForObject("select count(*) from trackit.asset_assignments where asset_id=?", Long::class.java, asset)).isEqualTo(1)
    }

    @Test
    fun `inactive classification does not invalidate an existing assets assignment eligibility`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        jdbc.update("update trackit.asset_categories set active=false where id=(select category_id from trackit.assets where id=?)", asset)
        assertThat(assign(admin, asset, user).statusCode()).isEqualTo(201)
    }

    @Test
    fun `assignment history cannot be edited or physically deleted through API`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val id = json(assign(admin, asset(), user))["id"]
        assertThat(request("PUT", "/api/v1/assignments/$id", mapOf("notes" to "Edit"), admin).statusCode()).isEqualTo(405)
        assertThat(request("DELETE", "/api/v1/assignments/$id", actor = admin).statusCode()).isEqualTo(405)
        assertThat(json(request("GET", "/api/v1/assignments/$id", actor = admin))["notes"]).isEqualTo("Test assignment note")
    }

    @Test
    fun `two operators competing for one asset create exactly one active assignment and event`() {
        val first = fixture(RoleName.ADMIN)
        val second = fixture(RoleName.IT_SUPPORT)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        token(first); token(second)
        val responses = concurrently(listOf({ assign(first, asset, user) }, { assign(second, asset, user) }))
        assertThat(responses.map { it.statusCode() }).containsExactlyInAnyOrder(201, 409)
        assertThat(activeCount(asset)).isEqualTo(1)
        assertThat(items(request("GET", "/api/v1/assets/$asset/history", actor = first)).size).isEqualTo(1)
    }

    @Test
    fun `concurrent returns record only one receiver and one return event`() {
        val first = fixture(RoleName.ADMIN)
        val second = fixture(RoleName.IT_SUPPORT)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val id = json(assign(first, asset, user))["id"]
        token(second)
        val responses = concurrently(listOf({ request("POST", "/api/v1/assignments/$id/return", returned(), first) },
            { request("POST", "/api/v1/assignments/$id/return", returned(), second) }))
        assertThat(responses.map { it.statusCode() }).containsExactlyInAnyOrder(200, 409)
        assertThat(activeCount(asset)).isZero()
        val winner = json(responses.first { it.statusCode() == 200 })["returnedByUserId"]
        assertThat(json(request("GET", "/api/v1/assignments/$id", actor = first))["returnedByUserId"]).isEqualTo(winner)
        assertThat(items(request("GET", "/api/v1/assets/$asset/history", actor = first)).size).isEqualTo(2)
    }

    @Test
    fun `concurrent reassignment attempts never close the winners new assignment`() {
        val first = fixture(RoleName.ADMIN)
        val second = fixture(RoleName.IT_SUPPORT)
        val original = fixture(RoleName.EMPLOYEE)
        val one = fixture(RoleName.EMPLOYEE)
        val two = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val id = json(assign(first, asset, original))["id"]
        token(second)
        val responses = concurrently(listOf({ request("POST", "/api/v1/assignments/$id/reassign", returned() + ("userId" to one.id), first) },
            { request("POST", "/api/v1/assignments/$id/reassign", returned() + ("userId" to two.id), second) }))
        assertThat(responses.map { it.statusCode() }).containsExactlyInAnyOrder(200, 409)
        assertThat(activeCount(asset)).isEqualTo(1)
        assertThat(items(request("GET", "/api/v1/assets/$asset/assignments", actor = first)).size).isEqualTo(2)
        assertThat(items(request("GET", "/api/v1/assets/$asset/history", actor = first)).size).isEqualTo(3)
    }

    @Test
    fun `recipient inactivation and assignment agree on a transactional order`() {
        val first = fixture(RoleName.ADMIN)
        val second = fixture(RoleName.IT_SUPPORT)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        token(first); token(second)
        val responses = concurrently(listOf({ assign(first, asset, user) },
            { request("PUT", "/api/v1/users/${user.id}/status", mapOf("status" to "INACTIVE"), second) }))
        assertThat(responses[1].statusCode()).isEqualTo(200)
        assertThat(responses[0].statusCode()).isIn(201, 409)
        assertThat(activeCount(asset)).isEqualTo(if (responses[0].statusCode() == 201) 1L else 0L)
    }

    @Test
    fun `operational state changes serialize with assignment creation`() {
        val first = fixture(RoleName.ADMIN)
        val second = fixture(RoleName.IT_SUPPORT)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        token(first); token(second)
        val responses = concurrently(listOf({ assign(first, asset, user) },
            { request("PUT", "/api/v1/assets/$asset/state", mapOf("status" to "LOST"), second) }))
        assertThat(responses[1].statusCode()).isEqualTo(200)
        assertThat(responses[0].statusCode()).isIn(201, 409)
        assertThat(activeCount(asset)).isZero()
        assertThat(jdbc.queryForObject("select count(*) from trackit.asset_assignments where asset_id=? and closure_reason='ASSET_LOST'", Long::class.java, asset)).isEqualTo(if (responses[0].statusCode() == 201) 1L else 0L)
        assertThat(jdbc.queryForObject("select status from trackit.assets where id=?", String::class.java, asset)).isEqualTo("LOST")
    }

    @Test
    fun `unknown recipient or asset cannot create partial assignments or events`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        assertThat(request("POST", "/api/v1/assignments", mapOf("assetId" to asset, "userId" to UUID.randomUUID()), admin).statusCode()).isEqualTo(400)
        assertThat(assign(admin, UUID.randomUUID(), user).statusCode()).isEqualTo(404)
        assertThat(request("POST", "/api/v1/assignments/${UUID.randomUUID()}/return", returned(), admin).statusCode()).isEqualTo(404)
        assertThat(activeCount(asset)).isZero()
        assertThat(items(request("GET", "/api/v1/assets/$asset/history", actor = admin))).isEmpty()
    }

    private fun fixture(role: RoleName): Person {
        val id = UUID.randomUUID().also(users::add)
        val email = "assignment-$id@example.invalid"
        val password = "Test!9a-${UUID.randomUUID()}"
        jdbc.update("insert into trackit.users (id,first_name,last_name,email,password_hash,status,created_at,updated_at) values (?,'Test','User',?,?,'ACTIVE',now(),now())", id, email, passwords.encode(password))
        jdbc.update("insert into trackit.user_roles (id,user_id,role_id,created_at) select ?,?,id,now() from trackit.roles where name=?", UUID.randomUUID(), id, role.name)
        return Person(id, email, password)
    }
    private fun location(): UUID {
        val id = UUID.randomUUID().also(locations::add)
        jdbc.update("insert into trackit.locations (id,name,type,country,province,city,address,status,created_at) values (?,'Test base','WAREHOUSE','Test','Test','Test','Test address','ACTIVE',now())", id)
        return id
    }
    private fun asset(status: String = "ACTIVE"): UUID {
        val id = UUID.randomUUID().also(assets::add)
        val category = UUID.randomUUID().also(categories::add)
        val location = location()
        jdbc.update("insert into trackit.asset_categories (id,name,created_at) values (?,?,now())", category, "Test-$category")
        jdbc.update("insert into trackit.assets (id,asset_tag,name,model,status,condition,category_id,location_id,created_at,updated_at) values (?,?,'Test asset','Test model',?,'GOOD',?,?,now(),now())", id, "Test-$id", status, category, location)
        return id
    }
    private fun activeCount(id: UUID): Long = requireNotNull(jdbc.queryForObject("select count(*) from trackit.asset_assignments where asset_id=? and returned_at is null", Long::class.java, id))
    private fun returned(condition: String = "GOOD"): Map<String, Any?> = mapOf("returnedCondition" to condition)
    private fun assign(actor: Person, asset: UUID, user: Person): HttpResponse<String> = request("POST", "/api/v1/assignments", mapOf("assetId" to asset, "userId" to user.id, "notes" to "Test assignment note"), actor)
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
