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
    properties = ["spring.application.name=trackit-request-tests"])
class RequestIntegrationTest {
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

    @org.springframework.test.context.bean.override.mockito.MockitoBean
    lateinit var loginThrottle: com.trackit.api.auth.LoginThrottle

    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `personal request creation supports every role and forbids foreign assets`(role: RoleName) {
        val manager = fixture(RoleName.MANAGER)
        val actor = fixture(role, manager.id)
        val other = fixture(RoleName.EMPLOYEE, if (role == RoleName.MANAGER) actor.id else manager.id)
        val own = asset(actor)
        val foreign = asset(other)
        for (type in listOf("SUPPORT", "ACCESS_REQUEST", "ASSET_CHANGE", "NEW_ASSET")) {
            val extra = if (type in listOf("SUPPORT", "ASSET_CHANGE")) mapOf("assetIds" to listOf(own)) else emptyMap()
            val response = request("POST", "/api/v1/me/requests", input(type) + extra, actor)
            assertThat(response.statusCode()).isEqualTo(201)
            record(response)
            val body = json(response)
            assertThat(body["requesterId"]).isEqualTo(actor.id.toString())
            assertThat(body["status"]).isEqualTo(if (type in listOf("ASSET_CHANGE", "NEW_ASSET")) "PENDING_APPROVAL" else "SUBMITTED")
            assertThat(response.headers().firstValue("location").orElse("")).isEqualTo("/api/v1/me/requests/${body["id"]}")
        }
        val denied = request("POST", "/api/v1/me/requests", input() + mapOf("assetIds" to listOf(foreign)), actor)
        assertThat(denied.statusCode()).isEqualTo(404)
        assertThat(items(request("GET", "/api/v1/me/requests", actor = actor))).hasSize(4)
        assertThat(request("POST", "/api/v1/me/requests", input() + mapOf("requesterId" to other.id), actor).statusCode()).isEqualTo(400)
        assertThat(request("POST", "/api/v1/me/requests", input() + mapOf("title" to " "), actor).statusCode()).isEqualTo(400)
        assertThat(request("POST", "/api/v1/me/requests", input("ASSET_CHANGE"), actor).statusCode()).isEqualTo(400)
        assertThat(items(request("GET", "/api/v1/me/requests/item-categories", actor = actor))).isNotEmpty()
        assertThat(request("POST", "/api/v1/me/requests", input()).statusCode()).isEqualTo(401)
    }

    @ParameterizedTest
    @ValueSource(strings = ["SUPPORT", "ACCESS_REQUEST", "ASSET_CHANGE", "NEW_ASSET"])
    fun `canonical request types choose the correct initial flow and retain requester identity`(type: String) {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val extra = if (type == "ASSET_CHANGE") mapOf("assetIds" to listOf(asset(user))) else emptyMap()
        val response = create(user, type, extra)
        assertThat(response.statusCode()).isEqualTo(201)
        val body = json(response)
        assertThat(response.headers().firstValue("location").orElse("")).isEqualTo("/api/v1/requests/${body["id"]}")
        assertThat(body["code"] as String).matches("SOL-[0-9]{4,}")
        assertThat(body["priority"]).isEqualTo("MEDIUM")
        assertThat(body["approvalManagerId"]).isEqualTo(if (type in listOf("ASSET_CHANGE", "NEW_ASSET")) manager.id.toString() else null)
        assertThat(body["type"]).isEqualTo(type)
        assertThat(body["status"]).isEqualTo(if (type in listOf("ASSET_CHANGE", "NEW_ASSET")) "PENDING_APPROVAL" else "SUBMITTED")
        assertThat(body["requesterId"]).isEqualTo(user.id.toString())
        assertThat(body["approvedByUserId"]).isNull()
        assertThat(response.body()).doesNotContain("password", "Test address")
    }

    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `all active roles create own support requests and mobile queries stay personal`(role: RoleName) {
        val user = fixture(role)
        val other = fixture(RoleName.EMPLOYEE)
        val own = json(create(user))
        val foreign = json(create(other))
        val response = request("GET", "/api/v1/me/requests?requesterId=${other.id}&size=1", actor = user)
        assertThat(json(response)["totalElements"]).isEqualTo(1)
        assertThat(items(response).single()["id"]).isEqualTo(own["id"])
        assertThat(request("GET", "/api/v1/me/requests/${foreign["id"]}", actor = user).statusCode()).isEqualTo(404)
        assertThat(request("GET", "/api/v1/me/requests/${foreign["id"]}/comments", actor = user).statusCode()).isEqualTo(404)
    }

    @ParameterizedTest
    @ValueSource(strings = ["ADMIN", "IT_SUPPORT"])
    fun `operators handle support states assign agents reopen and finally close`(role: String) {
        val actor = fixture(RoleName.valueOf(role))
        val user = fixture(RoleName.EMPLOYEE)
        val id = json(create(user))["id"] as String
        assertThat(state(actor, id, "RESOLVED").statusCode()).isEqualTo(409)
        val started = state(actor, id, "IN_PROGRESS")
        assertThat(started.statusCode()).isEqualTo(200)
        assertThat(json(started)["assignedToId"]).isEqualTo(actor.id.toString())
        assertThat(state(actor, id, "WAITING_USER").statusCode()).isEqualTo(200)
        assertThat(comment(user, id, "Respuesta de prueba\nSegunda línea").statusCode()).isEqualTo(201)
        assertThat(state(actor, id, "RESOLVED").statusCode()).isEqualTo(200)
        assertThat(json(request("GET", "/api/v1/requests/$id", actor = user))["resolvedAt"]).isNotNull()
        assertThat(state(actor, id, "IN_PROGRESS").statusCode()).isEqualTo(200)
        assertThat(json(request("GET", "/api/v1/requests/$id", actor = user))["resolvedAt"]).isNull()
        assertThat(state(actor, id, "RESOLVED").statusCode()).isEqualTo(200)
        assertThat(state(actor, id, "CLOSED").statusCode()).isEqualTo(200)
        assertThat(state(actor, id, "IN_PROGRESS").statusCode()).isEqualTo(409)
        assertThat(comment(user, id, "Too late").statusCode()).isEqualTo(409)
        assertThat(items(request("GET", "/api/v1/requests/$id/history", actor = actor)).map { it["action"] })
            .contains("REQUEST_CREATED", "REQUEST_STATUS_CHANGED", "REQUEST_COMMENT_ADDED")
        assertThat(request("GET", "/api/v1/requests/$id/history", actor = actor).body()).doesNotContain("Respuesta de prueba", "Solicitud de prueba")
    }

    @Test
    fun `only the responsible manager approves asset requests and operators cannot bypass approval`() {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val admin = fixture(RoleName.ADMIN)
        val support = fixture(RoleName.IT_SUPPORT)
        val outsider = fixture(RoleName.MANAGER)
        val id = json(create(user, "NEW_ASSET"))["id"] as String
        assertThat(state(admin, id, "IN_PROGRESS").statusCode()).isEqualTo(409)
        assertThat(state(support, id, "APPROVED").statusCode()).isEqualTo(409)
        assertThat(decide(admin, id, true).statusCode()).isEqualTo(403)
        assertThat(decide(user, id, true).statusCode()).isEqualTo(403)
        assertThat(decide(outsider, id, true).statusCode()).isEqualTo(404)
        val response = decide(manager, id, true)
        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(json(response)["approvedByUserId"]).isEqualTo(manager.id.toString())
        assertThat(json(response)["approvalDate"]).isNotNull()
        assertThat(decide(manager, id, true).statusCode()).isEqualTo(409)
        assertThat(state(support, id, "IN_PROGRESS").statusCode()).isEqualTo(200)
    }

    @Test
    fun `manager cannot approve own asset request even when it has a parent manager`() {
        val parent = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.MANAGER, parent.id)
        val id = json(create(user, "NEW_ASSET"))["id"] as String
        assertThat(decide(user, id, true).statusCode()).isEqualTo(403)
        assertThat(decide(parent, id, true).statusCode()).isEqualTo(200)
    }

    @Test
    fun `rejection requires an explanation records the actual manager and is terminal`() {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val operator = fixture(RoleName.IT_SUPPORT)
        val id = json(create(user, "NEW_ASSET"))["id"] as String
        assertThat(decide(manager, id, false).statusCode()).isEqualTo(400)
        val response = decide(manager, id, false, "Motivo de prueba")
        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(json(response)["status"]).isEqualTo("REJECTED")
        assertThat(json(response)["rejectionReason"]).isEqualTo("Motivo de prueba")
        val reason = items(request("GET", "/api/v1/requests/$id/comments", actor = user)).single()
        assertThat(reason["authorId"]).isEqualTo(manager.id.toString())
        assertThat(reason["body"]).isEqualTo("Motivo de prueba")
        assertThat(decide(manager, id, true).statusCode()).isEqualTo(409)
        assertThat(state(operator, id, "IN_PROGRESS").statusCode()).isEqualTo(409)
        assertThat(comment(user, id, "new note").statusCode()).isEqualTo(409)
    }

    @Test
    fun `manager changes take effect for existing requests without letting the former manager decide`() {
        val old = fixture(RoleName.MANAGER)
        val next = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, old.id)
        val id = json(create(user, "NEW_ASSET"))["id"] as String
        jdbc.update("update trackit.users set manager_id=? where id=?", next.id, user.id)
        assertThat(request("GET", "/api/v1/requests/$id", actor = old).statusCode()).isEqualTo(404)
        assertThat(decide(old, id, true).statusCode()).isEqualTo(404)
        val decision = decide(next, id, true)
        assertThat(decision.statusCode()).isEqualTo(200)
        assertThat(json(decision)["approvalManagerId"]).isEqualTo(next.id.toString())
    }

    @ParameterizedTest
    @ValueSource(strings = ["missing", "inactive", "wrong-role"])
    fun `asset requests need an active manager with the right role while support does not`(scenario: String) {
        val manager = if (scenario == "missing") null else fixture(if (scenario == "wrong-role") RoleName.HR else RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager?.id)
        if (scenario == "inactive") jdbc.update("update trackit.users set status='INACTIVE' where id=?", manager!!.id)
        assertThat(create(user, "NEW_ASSET").statusCode()).isEqualTo(409)
        assertThat(create(user).statusCode()).isEqualTo(201)
        assertThat(create(user, "ACCESS_REQUEST").statusCode()).isEqualTo(201)
    }

    @ParameterizedTest
    @ValueSource(strings = ["HR", "EMPLOYEE"])
    fun `ordinary directory scope cannot be expanded using requester identifiers`(role: String) {
        val user = fixture(RoleName.valueOf(role))
        val other = fixture(RoleName.EMPLOYEE)
        val own = json(create(user))
        val foreign = json(create(other))
        val response = request("GET", "/api/v1/requests?requesterId=${other.id}", actor = user)
        assertThat(json(response)["totalElements"]).isEqualTo(0)
        listOf("", "/comments").forEach { assertThat(request("GET", "/api/v1/requests/${foreign["id"]}$it", actor = user).statusCode()).isEqualTo(404) }
        assertThat(comment(user, foreign["id"] as String, "Spoof").statusCode()).isEqualTo(404)
        assertThat(request("POST", "/api/v1/requests/${foreign["id"]}/cancel", actor = user).statusCode()).isEqualTo(404)
        assertThat(request("GET", "/api/v1/requests/${own["id"]}/history", actor = user).statusCode()).isEqualTo(403)
    }

    @Test
    fun `manager sees own requests with no parent and only current direct reports before pagination`() {
        val manager = fixture(RoleName.MANAGER)
        val report = fixture(RoleName.EMPLOYEE, manager.id)
        val submanager = fixture(RoleName.MANAGER, manager.id)
        val indirect = fixture(RoleName.EMPLOYEE, submanager.id)
        val foreign = fixture(RoleName.EMPLOYEE)
        val own = json(create(manager))
        val direct = json(create(report))
        val others = listOf(json(create(indirect)), json(create(foreign)))
        val page = request("GET", "/api/v1/requests?size=1", actor = manager)
        assertThat(json(page)["totalElements"]).isEqualTo(2)
        assertThat(json(page)["totalPages"]).isEqualTo(2)
        assertThat(request("GET", "/api/v1/requests/${own["id"]}", actor = manager).statusCode()).isEqualTo(200)
        assertThat(comment(manager, direct["id"] as String, "Team comment").statusCode()).isEqualTo(201)
        others.forEach { assertThat(request("GET", "/api/v1/requests/${it["id"]}", actor = manager).statusCode()).isEqualTo(404) }
        assertThat(state(manager, direct["id"] as String, "IN_PROGRESS").statusCode()).isEqualTo(403)
    }

    @Test
    fun `only the requester cancels before work begins and a repeated cancellation does not duplicate history`() {
        val operator = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val id = json(create(user))["id"] as String
        assertThat(request("POST", "/api/v1/requests/$id/cancel", actor = operator).statusCode()).isEqualTo(403)
        assertThat(request("POST", "/api/v1/requests/$id/cancel", actor = user).statusCode()).isEqualTo(200)
        assertThat(request("POST", "/api/v1/requests/$id/cancel", actor = user).statusCode()).isEqualTo(200)
        assertThat(items(request("GET", "/api/v1/requests/$id/history", actor = operator)).size).isEqualTo(2)
        val next = json(create(user))["id"] as String
        state(operator, next, "IN_PROGRESS")
        assertThat(request("POST", "/api/v1/requests/$next/cancel", actor = user).statusCode()).isEqualTo(409)
    }

    @Test
    fun `comments preserve chronology actor and multiline text and reject identity spoofing`() {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val id = json(create(user, extra = mapOf("description" to "Primera línea\nSegunda línea")))["id"] as String
        val response = comment(user, id, "Primer comentario\nDetalle")
        assertThat(response.statusCode()).isEqualTo(201)
        assertThat(json(response)["authorId"]).isEqualTo(user.id.toString())
        comment(manager, id, "Segundo comentario")
        val page = request("GET", "/api/v1/requests/$id/comments?size=1", actor = user)
        assertThat(json(page)["totalElements"]).isEqualTo(2)
        assertThat(items(page).single()["body"]).isEqualTo("Primer comentario\nDetalle")
        assertThat(request("POST", "/api/v1/requests/$id/comments", mapOf("body" to "Spoof", "authorId" to manager.id), user).statusCode()).isEqualTo(400)
        assertThat(comment(user, id, " ").statusCode()).isEqualTo(400)
        assertThat(comment(user, id, "x".repeat(1001)).statusCode()).isEqualTo(400)
    }

    @Test
    fun `assets must be visible and references do not expose current ownership or addresses`() {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val other = fixture(RoleName.EMPLOYEE)
        val one = asset(user)
        val two = asset(user)
        val foreign = asset(other)
        val response = create(user, "ASSET_CHANGE", mapOf("assetIds" to listOf(one, two)))
        assertThat(response.statusCode()).isEqualTo(201)
        assertThat((json(response)["assets"] as List<*>).size).isEqualTo(2)
        assertThat(response.body()).doesNotContain("location", "assignedUserId", "Test address")
        assertThat(create(user, extra = mapOf("assetIds" to listOf(foreign))).statusCode()).isEqualTo(404)
        assertThat(create(user, extra = mapOf("assetIds" to listOf(UUID.randomUUID()))).statusCode()).isEqualTo(404)
        val managerOwn = asset(manager)
        assertThat(create(manager, extra = mapOf("assetIds" to listOf(managerOwn, one))).statusCode()).isEqualTo(201)
        assertThat(create(user, "ASSET_CHANGE").statusCode()).isEqualTo(400)
    }

    @Test
    fun `request handler assignments require active operational roles and approved asset flow`() {
        val operator = fixture(RoleName.IT_SUPPORT)
        val next = fixture(RoleName.ADMIN)
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val id = json(create(user))["id"] as String
        val path = "/api/v1/requests/$id/assignee"
        assertThat(request("PUT", path, mapOf("assignedToId" to user.id), operator).statusCode()).isEqualTo(400)
        assertThat(request("PUT", path, mapOf("assignedToId" to next.id), user).statusCode()).isEqualTo(403)
        assertThat(request("PUT", path, mapOf("assignedToId" to next.id), operator).statusCode()).isEqualTo(200)
        jdbc.update("update trackit.users set status='INACTIVE' where id=?", next.id)
        assertThat(request("PUT", path, mapOf("assignedToId" to next.id), operator).statusCode()).isEqualTo(400)
        assertThat(json(state(operator, id, "IN_PROGRESS"))["assignedToId"]).isEqualTo(operator.id.toString())
        val pending = json(create(user, "NEW_ASSET"))["id"] as String
        assertThat(request("PUT", "/api/v1/requests/$pending/assignee", mapOf("assignedToId" to operator.id), operator).statusCode()).isEqualTo(409)
    }

    @Test
    fun `inactive requesters cannot receive approvals but their pending requests can be rejected`() {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val id = json(create(user, "NEW_ASSET"))["id"] as String
        jdbc.update("update trackit.users set status='INACTIVE' where id=?", user.id)
        assertThat(decide(manager, id, true).statusCode()).isEqualTo(409)
        assertThat(decide(manager, id, false, "Usuario inactivo").statusCode()).isEqualTo(200)
        assertThat(request("GET", "/api/v1/me", actor = user).statusCode()).isEqualTo(401)
    }

    @Test
    fun `strict input rejects old types unknown identity fields null decisions and invalid asset lists`() {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        listOf(mapOf("type" to "ASSET"), mapOf("requesterId" to manager.id), mapOf("status" to "APPROVED"), mapOf("approvedByUserId" to manager.id), mapOf("resolvedAt" to "2026-01-01T00:00:00Z"),
            mapOf("title" to " "), mapOf("description" to "x".repeat(5001)), mapOf("assetIds" to listOf(null)), mapOf("assetIds" to listOf(UUID.randomUUID(), UUID.randomUUID()).let { listOf(it.first(), it.first()) })).forEach {
            assertThat(create(user, extra = it).statusCode()).isEqualTo(400)
        }
        val id = json(create(user, "NEW_ASSET"))["id"] as String
        listOf(emptyMap<String, Any?>(), mapOf("approved" to null), mapOf("approved" to "invalid"), mapOf("approved" to true, "approvedByUserId" to user.id)).forEach {
            assertThat(request("POST", "/api/v1/requests/$id/decision", it, manager).statusCode()).isEqualTo(400)
        }
    }

    @ParameterizedTest
    @ValueSource(strings = ["page=-1", "size=0", "size=101", "type=ASSET", "status=invalid", "requesterId=invalid", "assignedToId=invalid", "sort=description", "direction=invalid"])
    fun `invalid list filters return safe errors`(query: String) {
        val user = fixture(RoleName.EMPLOYEE)
        val response = request("GET", "/api/v1/requests?$query", actor = user)
        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).doesNotContain("org.springframework", "select ")
    }

    @Test
    fun `status filters search and own counts are applied before pagination`() {
        val user = fixture(RoleName.EMPLOYEE)
        val other = fixture(RoleName.EMPLOYEE)
        create(user, extra = mapOf("title" to "Unique literal title"))
        create(user, "ACCESS_REQUEST")
        create(other, extra = mapOf("title" to "Unique literal title"))
        val response = request("GET", "/api/v1/requests?type=SUPPORT&status=SUBMITTED&q=UNIQUE&size=1", actor = user)
        assertThat(json(response)["totalElements"]).isEqualTo(1)
        assertThat(items(response).single()["requesterId"]).isEqualTo(user.id.toString())
        assertThat(items(request("GET", "/api/v1/requests?q=%25_", actor = user))).isEmpty()
    }

    @Test
    fun `database rejects self approvals and operational states without asset approval`() {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val id = UUID.fromString(json(create(user, "NEW_ASSET"))["id"] as String)
        org.junit.jupiter.api.assertThrows<org.springframework.dao.DataAccessException> {
            jdbc.update("update trackit.requests set status='APPROVED',approved_by_user_id=requested_by_user_id,approval_date=now() where id=?", id)
        }
        org.junit.jupiter.api.assertThrows<org.springframework.dao.DataAccessException> {
            jdbc.update("update trackit.requests set status='IN_PROGRESS' where id=?", id)
        }
        assertThat(json(request("GET", "/api/v1/requests/$id", actor = user))["status"]).isEqualTo("PENDING_APPROVAL")
    }

    @Test
    fun `competing approval decisions commit exactly one decision and never both outcomes`() {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val operator = fixture(RoleName.ADMIN)
        val id = json(create(user, "NEW_ASSET"))["id"] as String
        token(manager)
        val responses = concurrently(listOf({ decide(manager, id, true) }, { decide(manager, id, false, "Decisión de prueba") }))
        assertThat(responses.map { it.statusCode() }).containsExactlyInAnyOrder(200, 409)
        assertThat(items(request("GET", "/api/v1/requests/$id/history", actor = operator)).size).isEqualTo(2)
    }

    @Test
    fun `cancellation and start serialize to one legal state without duplicate transitions`() {
        val operator = fixture(RoleName.IT_SUPPORT)
        val user = fixture(RoleName.EMPLOYEE)
        val id = json(create(user))["id"] as String
        token(operator)
        val responses = concurrently(listOf({ request("POST", "/api/v1/requests/$id/cancel", actor = user) }, { state(operator, id, "IN_PROGRESS") }))
        assertThat(responses.map { it.statusCode() }).containsExactlyInAnyOrder(200, 409)
        assertThat(items(request("GET", "/api/v1/requests/$id/history", actor = operator)).size).isEqualTo(2)
    }

    @Test
    fun `concurrent comments preserve both records and no public deletion route exists`() {
        val operator = fixture(RoleName.IT_SUPPORT)
        val user = fixture(RoleName.EMPLOYEE)
        val id = json(create(user))["id"] as String
        token(operator)
        val responses = concurrently(listOf({ comment(user, id, "Uno") }, { comment(operator, id, "Dos") }))
        assertThat(responses.map { it.statusCode() }).containsOnly(201)
        assertThat(items(request("GET", "/api/v1/requests/$id/comments", actor = user)).size).isEqualTo(2)
        assertThat(request("DELETE", "/api/v1/requests/$id", actor = operator).statusCode()).isEqualTo(405)
        assertThat(request("PUT", "/api/v1/requests/$id", mapOf("title" to "Changed after approval"), operator).statusCode()).isEqualTo(405)
    }

    @Test
    fun `anonymous callers cannot read or create requests`() {
        assertThat(request("GET", "/api/v1/requests").statusCode()).isEqualTo(401)
        assertThat(request("GET", "/api/v1/me/requests").statusCode()).isEqualTo(401)
        assertThat(request("POST", "/api/v1/requests", mapOf("type" to "SUPPORT", "title" to "Test", "description" to "Test")).statusCode()).isEqualTo(401)
    }

    @ParameterizedTest
    @ValueSource(strings = ["LOW", "MEDIUM", "HIGH", "URGENT"])
    fun `priority persists and code search and priority filtering remain scoped`(priority: String) {
        val user = fixture(RoleName.EMPLOYEE)
        val other = fixture(RoleName.EMPLOYEE)
        val response = create(user, extra = mapOf("priority" to priority))
        assertThat(response.statusCode()).isEqualTo(201)
        val body = json(response)
        assertThat(body["priority"]).isEqualTo(priority)
        assertThat(items(request("GET", "/api/v1/me/requests?priority=$priority&q=${body["code"]}", actor = user)).single()["id"]).isEqualTo(body["id"])
        assertThat(items(request("GET", "/api/v1/requests?priority=$priority&q=${body["code"]}", actor = other))).isEmpty()
        assertThat(create(user, extra = mapOf("code" to "SOL-0000")).statusCode()).isEqualTo(400)
        assertThat(create(user, extra = mapOf("approvalManagerId" to other.id)).statusCode()).isEqualTo(400)
        assertThat(create(user, extra = mapOf("rejectionReason" to "Injected")).statusCode()).isEqualTo(400)
        assertThat(create(user, extra = mapOf("priority" to "INVALID")).statusCode()).isEqualTo(400)
    }

    @Test
    fun `requested items preserve order quantities and identity after category deactivation`() {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val category = category()
        val response = create(user, "NEW_ASSET", mapOf("requestedItems" to listOf(item(category, 2, "Modelo A"), item(category, 1, "Modelo B"))))
        assertThat(response.statusCode()).isEqualTo(201)
        val body = json(response)
        val entries = body["requestedItems"] as List<*>
        assertThat(entries.map { (it as Map<*, *>)["description"] }).containsExactly("Modelo A", "Modelo B")
        assertThat(entries.map { (it as Map<*, *>)["quantity"] }).containsExactly(2, 1)
        assertThat(entries.map { (it as Map<*, *>)["position"] }).containsExactly(0, 1)
        assertThat(entries.map { (it as Map<*, *>)["id"] }.toSet()).hasSize(2)
        jdbc.update("update trackit.asset_categories set active=false where id=?", category)
        assertThat(json(request("GET", "/api/v1/me/requests/${body["id"]}", actor = user))["requestedItems"]).isEqualTo(entries)
        assertThat(create(user, "NEW_ASSET", mapOf("requestedItems" to listOf(item(category)))).statusCode()).isEqualTo(400)
        assertThat(decide(manager, body["id"] as String, true).statusCode()).isEqualTo(200)
    }

    @Test
    fun `request item validation rejects unsupported flows nulls fractions and invalid categories atomically`() {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val category = category()
        val before = jdbc.queryForObject("select count(*) from trackit.requests", Long::class.java)
        val variants = listOf(emptyList(), listOf(null), listOf(item(category, 0)), listOf(item(category, 21)), listOf(item(category, 1.5)),
            listOf(item(UUID.randomUUID())), listOf(item(category, description = " ")), listOf(item(category) + ("position" to 9)))
        variants.forEach { rows -> assertThat(create(user, "NEW_ASSET", mapOf("requestedItems" to rows)).statusCode()).isEqualTo(400) }
        assertThat(create(user, extra = mapOf("requestedItems" to listOf(item(category)))).statusCode()).isEqualTo(400)
        assertThat(create(user, "ACCESS_REQUEST", mapOf("requestedItems" to listOf(item(category)))).statusCode()).isEqualTo(400)
        assertThat(jdbc.queryForObject("select count(*) from trackit.requests", Long::class.java)).isEqualTo(before)
        assertThat(jdbc.queryForObject("select count(*) from trackit.request_items", Long::class.java)).isZero()
        val support = UUID.fromString(json(create(user))["id"] as String)
        org.junit.jupiter.api.assertThrows<org.springframework.dao.DataAccessException> {
            jdbc.update("insert into trackit.request_items (id,request_id,category_id,description,quantity,position) values (?,?,?,'Test',1,0)", UUID.randomUUID(), support, category)
        }
    }

    @Test
    fun `active item category lookup exposes only ids and names and grants no management access`() {
        val user = fixture(RoleName.EMPLOYEE)
        val active = category()
        val inactive = category()
        jdbc.update("update trackit.asset_categories set active=false where id=?", inactive)
        val page = request("GET", "/api/v1/requests/item-categories", actor = user)
        assertThat(items(page).map { it["id"] }).contains(active.toString()).doesNotContain(inactive.toString())
        assertThat(items(page).first().keys.map { it.toString() }).containsExactlyInAnyOrder("id", "name")
        assertThat(request("GET", "/api/v1/asset-categories", actor = user).statusCode()).isEqualTo(403)
        assertThat(request("GET", "/api/v1/requests/item-categories").statusCode()).isEqualTo(401)
    }

    @Test
    fun `concurrent creations receive unique server codes and preserve all items`() {
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE, manager.id)
        val category = category()
        token(user)
        val payload = mapOf("type" to "NEW_ASSET", "title" to "Test", "description" to "Test", "requestedItems" to listOf(item(category)))
        val responses = concurrently(listOf({ request("POST", "/api/v1/requests", payload, user) }, { request("POST", "/api/v1/requests", payload, user) }))
        responses.filter { it.statusCode() == 201 }.forEach(::record)
        assertThat(responses.map { it.statusCode() }).containsOnly(201)
        assertThat(responses.map { json(it)["code"] }.toSet()).hasSize(2)
        assertThat(jdbc.queryForObject("select count(*) from trackit.request_items", Long::class.java)).isEqualTo(2)
    }

    @Test
    fun `personal conversation writes are restricted to the requester even for administrators`() {
        val owner = fixture(RoleName.EMPLOYEE)
        val admin = fixture(RoleName.ADMIN)
        val id = json(create(owner))["id"] as String
        val path = "/api/v1/me/requests/$id/comments"
        assertThat(request("POST", path, mapOf("body" to "Mensaje personal"), owner).statusCode()).isEqualTo(201)
        assertThat(request("POST", path, mapOf("body" to "Ajeno"), admin).statusCode()).isEqualTo(404)
        assertThat(request("POST", path, mapOf("body" to "  "), owner).statusCode()).isEqualTo(400)
        assertThat(request("POST", path, mapOf("body" to "Suplantado", "authorId" to admin.id), owner).statusCode()).isEqualTo(400)
        assertThat(comment(admin, id, "Respuesta de soporte").statusCode()).isEqualTo(201)
        assertThat(items(request("GET", path, actor = owner))).hasSize(2)
        assertThat(request("POST", "/api/v1/requests/$id/cancel", actor = owner).statusCode()).isEqualTo(200)
        assertThat(request("POST", path, mapOf("body" to "Cerrada"), owner).statusCode()).isEqualTo(409)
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
