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
    properties = ["spring.application.name=trackit-lifecycle-tests"])
class LifecycleIntegrationTest {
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
    private val processIds = mutableSetOf<UUID>()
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
            delete("delete from trackit.lifecycle_assignments where lifecycle_id = ?", processIds)
            delete("delete from trackit.lifecycle_asset_requirements where lifecycle_id = ?", processIds)
            delete("delete from trackit.lifecycle_tasks where lifecycle_id = ?", processIds)
            delete("delete from trackit.employee_lifecycles where id = ?", processIds)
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
    @ValueSource(strings = ["ADMIN", "HR", "IT_SUPPORT"])
    fun `coordinators create persisted processes with independent checklist UUIDs`(role: String) {
        val actor = fixture(RoleName.valueOf(role))
        val user = fixture(RoleName.EMPLOYEE)
        val response = create(actor, user)
        assertThat(response.statusCode()).isEqualTo(201)
        val body = json(response)
        val id = body["id"] as String
        assertThat(response.headers().firstValue("location").orElse("")).isEqualTo("/api/v1/employee-lifecycles/$id")
        assertThat(body["createdByUserId"]).isEqualTo(actor.id.toString())
        assertThat(body["status"]).isEqualTo("IN_PROGRESS")
        assertThat(body["completedAt"]).isNull()
        assertThat(taskList(body).map { it["code"] }).containsExactly("account", "access", "equipment", "delivery", "orientation")
        assertThat(taskList(body).map { it["id"] }.toSet()).hasSize(5)
        assertThat(taskList(body).all { it["completed"] == false && it["completedAt"] == null }).isTrue()
        assertThat(request("GET", "/api/v1/employee-lifecycles/$id", actor = actor).statusCode()).isEqualTo(200)
        assertThat(response.body()).doesNotContain("password", "Test address")
    }

    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `task completion follows approved responsibilities and records the actual actor`(role: RoleName) {
        val admin = fixture(RoleName.ADMIN)
        val actor = fixture(role)
        val user = if (role == RoleName.EMPLOYEE) actor else fixture(RoleName.EMPLOYEE, if (role == RoleName.MANAGER) actor.id else null)
        for (type in listOf("ONBOARDING", "OFFBOARDING")) {
            val process = json(create(admin, user, type))
            val id = process["id"] as String
            for (task in taskList(process)) {
                val code = task["code"] as String
                val allowed = when (role) {
                    RoleName.ADMIN -> true
                    RoleName.HR -> code in setOf("account", "orientation", "date", "documentation", "confirmation")
                    RoleName.IT_SUPPORT -> code in setOf("access", "equipment", "delivery", "assets")
                    RoleName.MANAGER -> code in setOf("account", "orientation", "date")
                    else -> false
                }
                val response = request("PUT", "/api/v1/employee-lifecycles/$id/tasks/${task["id"]}", mapOf("completed" to true), actor)
                assertThat(response.statusCode()).isEqualTo(if (allowed) 200 else 403)
                if (allowed) {
                    val updated = taskList(json(response)).first { it["code"] == code }
                    assertThat(updated["completedByUserId"]).isEqualTo(actor.id.toString())
                    assertThat(updated["completedAt"]).isNotNull()
                    assertThat(request("PUT", "/api/v1/employee-lifecycles/$id/tasks/${task["id"]}", mapOf("completed" to false), actor).statusCode()).isEqualTo(200)
                }
            }
        }
    }

    @org.springframework.test.context.bean.override.mockito.MockitoBean
    lateinit var loginThrottle: com.trackit.api.auth.LoginThrottle

    @ParameterizedTest
    @ValueSource(strings = ["ADMIN", "IT_SUPPORT"])
    fun `documented loss requires authorization and preserves lost unavailable equipment`(role: String) {
        val admin = fixture(RoleName.ADMIN)
        val operator = fixture(RoleName.valueOf(role))
        val hr = fixture(RoleName.HR)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val assignment = assign(admin, asset, user)
        val id = json(create(hr, user, "OFFBOARDING"))["id"] as String
        assertThat(request("PUT", "/api/v1/assets/$asset/state", mapOf("status" to "LOST"), admin).statusCode()).isEqualTo(200)
        assertThat(json(request("GET", "/api/v1/employee-lifecycles/$id", actor = hr))["pendingAssignmentCount"]).isEqualTo(1)
        markRequired(admin, id, setOf("assets"))
        assertThat(toggle(admin, admin, id, "assets").statusCode()).isEqualTo(409)
        val path = "/api/v1/employee-lifecycles/$id/assignments/$assignment/resolution"
        val input = mapOf("outcome" to "LOSS_ACCEPTED", "reason" to "Equipo extraviado, se autoriza el egreso sin recuperación.", "confirmed" to true)
        assertThat(request("POST", path, input + ("reason" to " "), operator).statusCode()).isEqualTo(400)
        assertThat(request("POST", path, input + ("confirmed" to false), operator).statusCode()).isEqualTo(400)
        assertThat(request("POST", path, input, hr).statusCode()).isEqualTo(403)
        val resolved = request("POST", path, input, operator)
        assertThat(resolved.statusCode()).isEqualTo(200)
        assertThat(json(resolved)["pendingAssignmentCount"]).isEqualTo(0)
        assertThat(json(resolved)["documentedLossCount"]).isEqualTo(1)
        assertThat(request("POST", path, input, operator).statusCode()).isEqualTo(409)
        val item = items(request("GET", "/api/v1/employee-lifecycles/$id/assignments", actor = hr)).single()
        assertThat(item["recoveryOutcome"]).isEqualTo("LOSS_ACCEPTED")
        assertThat(item["recoveryReason"]).isEqualTo(input["reason"])
        assertThat(item["resolvedByUserId"]).isEqualTo(operator.id.toString())
        assertThat(item["resolvedAt"]).isNotNull()
        assertThat(toggle(admin, admin, id, "assets").statusCode()).isEqualTo(200)
        assertThat(complete(hr, id).statusCode()).isEqualTo(200)
        assertThat(json(request("GET", "/api/v1/assets/$asset", actor = admin))["status"]).isEqualTo("LOST")
        assertThat(json(request("GET", "/api/v1/assignments/$assignment", actor = admin))["status"]).isEqualTo("CLOSED")
        assertThat(request("POST", path, input, admin).statusCode()).isEqualTo(409)
        assertThat(request("POST", "/api/v1/assignments", mapOf("assetId" to asset, "userId" to fixture(RoleName.EMPLOYEE).id), admin).statusCode()).isEqualTo(409)
    }

    @ParameterizedTest
    @ValueSource(strings = ["LOST", "INACTIVE"])
    fun `closed assignments from before offboarding need explicit receipt or documented loss`(status: String) {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val assignment = assign(admin, asset, user)
        request("PUT", "/api/v1/assets/$asset/state", mapOf("status" to status), admin)
        val id = json(create(admin, user, "OFFBOARDING"))["id"] as String
        assertThat(items(request("GET", "/api/v1/employee-lifecycles/$id/pending-assets", actor = admin))).hasSize(1)
        val path = "/api/v1/employee-lifecycles/$id/assignments/$assignment/resolution"
        if (status == "INACTIVE") assertThat(request("POST", path, mapOf("outcome" to "LOSS_ACCEPTED", "reason" to "No recibido", "confirmed" to true), admin).statusCode()).isEqualTo(409)
        assertThat(request("POST", path, mapOf("outcome" to "RECEIVED", "reason" to "Recibido en oficina", "confirmed" to true), admin).statusCode()).isEqualTo(400)
        assertThat(request("POST", path, mapOf("outcome" to "RECEIVED", "reason" to "Recibido en oficina", "confirmed" to true, "receivedCondition" to "FAIR"), admin).statusCode()).isEqualTo(200)
        markRequired(admin, id)
        assertThat(complete(admin, id).statusCode()).isEqualTo(200)
        val item = items(request("GET", "/api/v1/employee-lifecycles/$id/assignments", actor = admin)).single()
        assertThat(item["recoveryOutcome"]).isEqualTo("RECEIVED")
        assertThat(item["receivedCondition"]).isEqualTo("FAIR")
        assertThat(item["receivedLocationName"]).isEqualTo("Test base")
        assertThat(json(request("GET", "/api/v1/assignments/$assignment", actor = admin))["status"]).isEqualTo("CLOSED")
        assertThat(json(request("GET", "/api/v1/assets/$asset", actor = admin))["status"]).isEqualTo(status)
        assertThat(items(request("GET", "/api/v1/employee-lifecycles/$id/history", actor = admin)).map { it["action"] }).contains("LIFECYCLE_ASSET_RECEIVED")
    }

    @Test
    fun `recovery records require complete evidence at database level`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val assignment = assign(admin, asset(), user)
        val id = json(create(admin, user, "OFFBOARDING"))["id"] as String
        org.assertj.core.api.Assertions.assertThatThrownBy {
            jdbc.update("update trackit.lifecycle_assignments set recovery_reason='Incomplete' where lifecycle_id=? and assignment_id=?", UUID.fromString(id), assignment)
        }.isInstanceOf(org.springframework.dao.DataIntegrityViolationException::class.java)
        org.assertj.core.api.Assertions.assertThatThrownBy {
            jdbc.update("update trackit.lifecycle_assignments set recovery_outcome='LOSS_ACCEPTED' where lifecycle_id=? and assignment_id=?", UUID.fromString(id), assignment)
        }.isInstanceOf(org.springframework.dao.DataIntegrityViolationException::class.java)
    }

    @Test
    fun `loss confirmation cannot cover an active asset a foreign assignment or reactivation before closure`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val asset = asset()
        val assignment = assign(admin, asset, user)
        val other = assign(admin, asset(), fixture(RoleName.EMPLOYEE))
        val id = json(create(admin, user, "OFFBOARDING"))["id"] as String
        val path = "/api/v1/employee-lifecycles/$id/assignments/$assignment/resolution"
        val input = mapOf("outcome" to "LOSS_ACCEPTED", "reason" to "Pérdida confirmada", "confirmed" to true)
        assertThat(request("POST", path, input, admin).statusCode()).isEqualTo(409)
        assertThat(request("POST", "/api/v1/employee-lifecycles/$id/assignments/$other/resolution", input, admin).statusCode()).isEqualTo(404)
        request("PUT", "/api/v1/assets/$asset/state", mapOf("status" to "LOST"), admin)
        assertThat(request("POST", path, input, admin).statusCode()).isEqualTo(200)
        markRequired(admin, id)
        request("PUT", "/api/v1/assets/$asset/state", mapOf("status" to "ACTIVE"), admin)
        assertThat(complete(admin, id).statusCode()).isEqualTo(409)
        assertThat(request("POST", path, input, admin).statusCode()).isEqualTo(409)
        assertThat(request("POST", path, mapOf("outcome" to "RECEIVED", "reason" to "Se recuperó el equipo", "confirmed" to true, "receivedCondition" to "GOOD"), admin).statusCode()).isEqualTo(200)
        assertThat(complete(admin, id).statusCode()).isEqualTo(200)
        assertThat(json(request("GET", "/api/v1/assets/$asset", actor = admin))["assignedUserId"]).isNull()
    }

    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `recovery authorization follows technical roles and protects own or privileged accounts`(role: RoleName) {
        val admin = fixture(RoleName.ADMIN)
        val actor = fixture(role)
        val user = fixture(RoleName.EMPLOYEE, if (role == RoleName.MANAGER) actor.id else null)
        val asset = asset()
        val assignment = assign(admin, asset, user)
        request("PUT", "/api/v1/assets/$asset/state", mapOf("status" to "LOST"), admin)
        val id = json(create(admin, user, "OFFBOARDING"))["id"] as String
        val input = mapOf("outcome" to "LOSS_ACCEPTED", "reason" to "Confirmación de prueba", "confirmed" to true)
        val path = "/api/v1/employee-lifecycles/$id/assignments/$assignment/resolution"
        assertThat(request("POST", path, input, actor).statusCode()).isEqualTo(if (role in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)) 200 else 403)
        assertThat(request("POST", path, input).statusCode()).isEqualTo(401)
        if (role == RoleName.IT_SUPPORT) {
            val protectedAsset = asset()
            val protectedAssignment = assign(admin, protectedAsset, admin)
            request("PUT", "/api/v1/assets/$protectedAsset/state", mapOf("status" to "LOST"), admin)
            val protectedProcess = json(create(admin, admin, "OFFBOARDING"))["id"] as String
            assertThat(request("POST", "/api/v1/employee-lifecycles/$protectedProcess/assignments/$protectedAssignment/resolution", input, actor).statusCode()).isEqualTo(403)
        }
        if (role in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT)) {
            val own = assign(admin, asset(), actor)
            val ownAsset = jdbc.queryForObject("select asset_id from trackit.asset_assignments where id=?", UUID::class.java, own)
            request("PUT", "/api/v1/assets/$ownAsset/state", mapOf("status" to "LOST"), admin)
            val ownProcess = json(create(admin, actor, "OFFBOARDING"))["id"] as String
            assertThat(request("POST", "/api/v1/employee-lifecycles/$ownProcess/assignments/$own/resolution", input, actor).statusCode()).isEqualTo(403)
        }
    }

    @Test
    fun `onboarding needs real linked active equipment and delivery confirmation before closure`() {
        val admin = fixture(RoleName.ADMIN)
        val support = fixture(RoleName.IT_SUPPORT)
        val user = fixture(RoleName.EMPLOYEE)
        val category = category()
        val process = json(create(admin, user, extra = mapOf("requirements" to listOf(mapOf("categoryId" to category, "quantity" to 2)))))
        val id = process["id"] as String
        markRequired(admin, id)
        assertThat(complete(admin, id).statusCode()).isEqualTo(409)
        assertThat(toggle(support, admin, id, "delivery").statusCode()).isEqualTo(409)
        val one = assign(admin, asset(category), user)
        assertThat(link(support, id, one).statusCode()).isEqualTo(200)
        assertThat(complete(admin, id).statusCode()).isEqualTo(409)
        val two = assign(admin, asset(category), user)
        assertThat(link(support, id, two).statusCode()).isEqualTo(200)
        assertThat(complete(admin, id).statusCode()).isEqualTo(409)
        assertThat(toggle(support, admin, id, "delivery").statusCode()).isEqualTo(200)
        val completed = complete(admin, id)
        assertThat(completed.statusCode()).isEqualTo(200)
        assertThat(json(completed)["status"]).isEqualTo("COMPLETED")
        val requirement = (json(completed)["requirements"] as List<*>).single() as Map<*, *>
        assertThat(requirement["fulfilledQuantity"]).isEqualTo(2)
        assertThat(requirement["remainingQuantity"]).isEqualTo(0)
        assertThat(jdbc.queryForObject("select status from trackit.users where id=?", String::class.java, user.id)).isEqualTo("ACTIVE")
        val historySize = items(request("GET", "/api/v1/employee-lifecycles/$id/history", actor = admin)).size
        assertThat(complete(admin, id).statusCode()).isEqualTo(200)
        assertThat(items(request("GET", "/api/v1/employee-lifecycles/$id/history", actor = admin)).size).isEqualTo(historySize)
    }

    @Test
    fun `onboarding rechecks assignments and asset status after checklist completion`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val category = category()
        val id = json(create(admin, user, extra = mapOf("requirements" to listOf(mapOf("categoryId" to category, "quantity" to 1)))))["id"] as String
        val asset = asset(category)
        val assignment = assign(admin, asset, user)
        link(admin, id, assignment)
        markRequired(admin, id)
        toggle(admin, admin, id, "delivery")
        request("PUT", "/api/v1/assets/$asset/state", mapOf("status" to "LOST"), admin)
        assertThat(complete(admin, id).statusCode()).isEqualTo(409)
        request("PUT", "/api/v1/assets/$asset/state", mapOf("status" to "ACTIVE"), admin)
        assertThat(json(request("GET", "/api/v1/assignments/$assignment", actor = admin))["status"]).isEqualTo("CLOSED")
        assertThat(complete(admin, id).statusCode()).isEqualTo(409)
        val replacement = assign(admin, asset, user)
        link(admin, id, replacement)
        receive(admin, replacement)
        assertThat(complete(admin, id).statusCode()).isEqualTo(409)
        assertThat(json(request("GET", "/api/v1/employee-lifecycles/$id", actor = admin))["status"]).isEqualTo("IN_PROGRESS")
    }

    @Test
    fun `offboarding handles partial returns and closes only after recovery with session revocation`() {
        val admin = fixture(RoleName.ADMIN)
        val hr = fixture(RoleName.HR)
        val user = fixture(RoleName.EMPLOYEE)
        token(user)
        val first = assign(admin, asset(), user)
        val second = assign(admin, asset(), user)
        val created = json(create(hr, user, "OFFBOARDING"))
        val id = created["id"] as String
        assertThat(created["pendingAssignmentCount"]).isEqualTo(2)
        assertThat(created["linkedAssignmentCount"]).isEqualTo(2)
        markRequired(admin, id, setOf("assets"))
        assertThat(toggle(admin, admin, id, "assets").statusCode()).isEqualTo(409)
        receive(admin, first)
        assertThat(items(request("GET", "/api/v1/employee-lifecycles/$id/pending-assets", actor = hr)).size).isEqualTo(1)
        assertThat(complete(hr, id).statusCode()).isEqualTo(409)
        assertThat(jdbc.queryForObject("select status from trackit.users where id=?", String::class.java, user.id)).isEqualTo("ACTIVE")
        receive(admin, second)
        assertThat(toggle(admin, admin, id, "assets").statusCode()).isEqualTo(200)
        val result = complete(hr, id)
        assertThat(result.statusCode()).isEqualTo(200)
        assertThat(json(result)["status"]).isEqualTo("COMPLETED")
        assertThat(json(result)["completedAt"]).isNotNull()
        assertThat(request("GET", "/api/v1/me", actor = user).statusCode()).isEqualTo(401)
        assertThat(jdbc.queryForObject("select status from trackit.users where id=?", String::class.java, user.id)).isEqualTo("INACTIVE")
        assertThat(items(request("GET", "/api/v1/employee-lifecycles/$id/assignments", actor = hr)).map { it["status"] }).containsOnly("RETURNED")
        assertThat(request("GET", "/api/v1/employee-lifecycles/$id/assignments", actor = hr).body()).doesNotContain("returnNotes", "notes", "Test assignment note")
        assertThat(complete(hr, id).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where entity_type='USER' and entity_id=? and action='USER_STATUS_CHANGED'", Long::class.java, user.id)).isEqualTo(1)
    }

    @Test
    fun `new assignments after recovery confirmation still block offboarding completion`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val id = json(create(admin, user, "OFFBOARDING"))["id"] as String
        markRequired(admin, id)
        val late = assign(admin, asset(), user)
        val failed = complete(admin, id)
        assertThat(failed.statusCode()).isEqualTo(409)
        assertThat(json(failed)["code"]).isEqualTo("OUTSTANDING_ASSETS")
        receive(admin, late)
        assertThat(complete(admin, id).statusCode()).isEqualTo(200)
        assertThat(items(request("GET", "/api/v1/employee-lifecycles/$id/assignments", actor = admin)).single()["assignmentId"]).isEqualTo(late.toString())
        request("PUT", "/api/v1/users/${user.id}/status", mapOf("status" to "ACTIVE"), admin)
        assign(admin, asset(), user)
        assertThat(items(request("GET", "/api/v1/employee-lifecycles/$id/pending-assets", actor = admin))).isEmpty()
    }

    @ParameterizedTest
    @ValueSource(strings = ["HR:HR", "HR:MANAGER", "HR:EMPLOYEE", "IT_SUPPORT:HR", "IT_SUPPORT:MANAGER", "IT_SUPPORT:EMPLOYEE"])
    fun `HR and support can close ordinary users offboardings without gaining general user editing permissions`(roles: String) {
        val admin = fixture(RoleName.ADMIN)
        val actor = fixture(RoleName.valueOf(roles.substringBefore(':')))
        val user = fixture(RoleName.valueOf(roles.substringAfter(':')))
        val id = json(create(actor, user, "OFFBOARDING"))["id"] as String
        markRequired(admin, id)
        assertThat(complete(actor, id).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select status from trackit.users where id=?", String::class.java, user.id)).isEqualTo("INACTIVE")
        if (roles.startsWith("HR:")) assertThat(request("PUT", "/api/v1/users/${admin.id}/status", mapOf("status" to "INACTIVE"), actor).statusCode()).isEqualTo(403)
    }

    @ParameterizedTest
    @ValueSource(strings = ["HR:ADMIN", "HR:IT_SUPPORT", "IT_SUPPORT:ADMIN", "IT_SUPPORT:IT_SUPPORT"])
    fun `offboarding cannot bypass protections of administrative accounts`(roles: String) {
        val admin = fixture(RoleName.ADMIN)
        val actor = fixture(RoleName.valueOf(roles.substringBefore(':')))
        val user = fixture(RoleName.valueOf(roles.substringAfter(':')))
        val id = json(create(actor, user, "OFFBOARDING"))["id"] as String
        markRequired(admin, id)
        assertThat(complete(actor, id).statusCode()).isEqualTo(403)
        assertThat(jdbc.queryForObject("select status from trackit.users where id=?", String::class.java, user.id)).isEqualTo("ACTIVE")
        assertThat(json(request("GET", "/api/v1/employee-lifecycles/$id", actor = admin))["status"]).isEqualTo("IN_PROGRESS")
        assertThat(complete(admin, id).statusCode()).isEqualTo(200)
    }

    @ParameterizedTest
    @ValueSource(strings = ["ADMIN", "HR", "IT_SUPPORT"])
    fun `operators cannot inactivate their own account by completing their offboarding`(role: String) {
        val admin = fixture(RoleName.ADMIN)
        val actor = fixture(RoleName.valueOf(role))
        val id = json(create(actor, actor, "OFFBOARDING"))["id"] as String
        markRequired(admin, id)
        val response = complete(actor, id)
        assertThat(response.statusCode()).isEqualTo(if (role == "IT_SUPPORT") 403 else 409)
        assertThat(jdbc.queryForObject("select status from trackit.users where id=?", String::class.java, actor.id)).isEqualTo("ACTIVE")
    }

    @Test
    fun `manager reads and participates only in direct teams and cannot coordinate closure`() {
        val admin = fixture(RoleName.ADMIN)
        val manager = fixture(RoleName.MANAGER)
        val employee = fixture(RoleName.EMPLOYEE, manager.id)
        val foreign = fixture(RoleName.EMPLOYEE)
        val own = json(create(admin, employee))
        val id = own["id"] as String
        val other = json(create(admin, foreign))
        val otherId = other["id"] as String
        val response = request("GET", "/api/v1/employee-lifecycles?size=1", actor = manager)
        assertThat(json(response)["totalElements"]).isEqualTo(1)
        assertThat(items(response).single()["id"]).isEqualTo(id)
        assertThat(json(request("GET", "/api/v1/employee-lifecycles?userId=${foreign.id}", actor = manager))["totalElements"]).isEqualTo(0)
        listOf("", "/pending-assets", "/assignments").forEach { suffix -> assertThat(request("GET", "/api/v1/employee-lifecycles/$otherId$suffix", actor = manager).statusCode()).isEqualTo(404) }
        assertThat(request("PUT", "/api/v1/employee-lifecycles/$otherId/tasks/${taskList(other).first()["id"]}", mapOf("completed" to true), manager).statusCode()).isEqualTo(404)
        assertThat(complete(manager, id).statusCode()).isEqualTo(403)
        assertThat(create(manager, employee).statusCode()).isEqualTo(403)
        assertThat(request("POST", "/api/v1/employee-lifecycles/$id/cancel", actor = manager).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/employee-lifecycles/$id", dates(), manager).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/employee-lifecycles/$id/requirements", mapOf("items" to emptyList<Any>()), manager).statusCode()).isEqualTo(403)
        assertThat(request("GET", "/api/v1/employee-lifecycles/$id/history", actor = manager).statusCode()).isEqualTo(403)
        jdbc.update("update trackit.users set manager_id=null where id=?", employee.id)
        assertThat(request("GET", "/api/v1/employee-lifecycles/$id", actor = manager).statusCode()).isEqualTo(404)
    }

    @Test
    fun `employee cannot access own process and anonymous callers cannot access lifecycle endpoints`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val body = json(create(admin, user))
        val id = body["id"] as String
        assertThat(request("GET", "/api/v1/employee-lifecycles").statusCode()).isEqualTo(401)
        assertThat(request("GET", "/api/v1/employee-lifecycles/$id", actor = user).statusCode()).isEqualTo(403)
        assertThat(request("GET", "/api/v1/employee-lifecycles", actor = user).statusCode()).isEqualTo(403)
        assertThat(complete(user, id).statusCode()).isEqualTo(403)
        assertThat(create(user, user).statusCode()).isEqualTo(403)
    }

    @Test
    fun `cancel reactivate and terminal status preserve history without implicit account activation`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val id = json(create(admin, user))["id"] as String
        assertThat(request("POST", "/api/v1/employee-lifecycles/$id/cancel", actor = admin).statusCode()).isEqualTo(200)
        assertThat(complete(admin, id).statusCode()).isEqualTo(409)
        assertThat(toggle(admin, admin, id, "account").statusCode()).isEqualTo(409)
        assertThat(request("POST", "/api/v1/employee-lifecycles/$id/reactivate", actor = admin).statusCode()).isEqualTo(200)
        markRequired(admin, id)
        assertThat(complete(admin, id).statusCode()).isEqualTo(200)
        assertThat(request("POST", "/api/v1/employee-lifecycles/$id/cancel", actor = admin).statusCode()).isEqualTo(409)
        assertThat(request("POST", "/api/v1/employee-lifecycles/$id/reactivate", actor = admin).statusCode()).isEqualTo(409)
        assertThat(toggle(admin, admin, id, "account").statusCode()).isEqualTo(409)
        assertThat(request("DELETE", "/api/v1/employee-lifecycles/$id", actor = admin).statusCode()).isEqualTo(405)
    }

    @Test
    fun `reactivation cannot create another open process of the same type`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val id = json(create(admin, user))["id"] as String
        assertThat(create(admin, user).statusCode()).isEqualTo(409)
        request("POST", "/api/v1/employee-lifecycles/$id/cancel", actor = admin)
        assertThat(create(admin, user).statusCode()).isEqualTo(201)
        assertThat(request("POST", "/api/v1/employee-lifecycles/$id/reactivate", actor = admin).statusCode()).isEqualTo(409)
        assertThat(create(admin, user, "OFFBOARDING").statusCode()).isEqualTo(201)
    }

    @Test
    fun `requirements validate references preserve existing category links and reject client control of tasks`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val category = category()
        val id = json(create(admin, user))["id"] as String
        val path = "/api/v1/employee-lifecycles/$id/requirements"
        val valid = mapOf("categoryId" to category, "quantity" to 1)
        val invalid = listOf(listOf(null), listOf(valid, valid), listOf(valid + ("quantity" to 0)), listOf(valid + ("quantity" to 101)), listOf(valid + ("categoryId" to UUID.randomUUID())))
        invalid.forEach { assertThat(request("PUT", path, mapOf("items" to it), admin).statusCode()).isEqualTo(400) }
        assertThat(request("PUT", path, mapOf("items" to listOf(valid)), admin).statusCode()).isEqualTo(200)
        jdbc.update("update trackit.asset_categories set active=false where id=?", category)
        assertThat(request("PUT", path, mapOf("items" to listOf(valid + ("quantity" to 2))), admin).statusCode()).isEqualTo(200)
        val other = fixture(RoleName.EMPLOYEE)
        assertThat(create(admin, other, extra = mapOf("requirements" to listOf(valid))).statusCode()).isEqualTo(400)
        val task = taskList(json(request("GET", "/api/v1/employee-lifecycles/$id", actor = admin))).first()["id"]
        listOf(emptyMap<String, Any?>(), mapOf("completed" to null), mapOf("completed" to "invalid"), mapOf("completed" to true, "required" to false), mapOf("completed" to true, "completedByUserId" to user.id)).forEach {
            assertThat(request("PUT", "/api/v1/employee-lifecycles/$id/tasks/$task", it, admin).statusCode()).isEqualTo(400)
        }
        assertThat(request("PUT", path, mapOf("items" to emptyList<Any>()), admin).statusCode()).isEqualTo(200)
    }

    @Test
    fun `assignment links enforce employee ownership and technical permissions without exposing comments`() {
        val admin = fixture(RoleName.ADMIN)
        val hr = fixture(RoleName.HR)
        val user = fixture(RoleName.EMPLOYEE)
        val other = fixture(RoleName.EMPLOYEE)
        val id = json(create(admin, user))["id"] as String
        val foreignProcess = json(create(admin, other))
        val foreign = assign(admin, asset(), other)
        assertThat(link(admin, id, foreign).statusCode()).isEqualTo(400)
        val assignment = assign(admin, asset(), user)
        assertThat(link(hr, id, assignment).statusCode()).isEqualTo(403)
        assertThat(link(admin, id, assignment).statusCode()).isEqualTo(200)
        val eventCount = items(request("GET", "/api/v1/employee-lifecycles/$id/history", actor = admin)).size
        assertThat(link(admin, id, assignment).statusCode()).isEqualTo(200)
        assertThat(items(request("GET", "/api/v1/employee-lifecycles/$id/history", actor = admin)).size).isEqualTo(eventCount)
        assertThat(request("PUT", "/api/v1/employee-lifecycles/$id/tasks/${taskList(foreignProcess).first()["id"]}", mapOf("completed" to true), admin).statusCode()).isEqualTo(404)
        assertThat(request("GET", "/api/v1/employee-lifecycles/$id/assignments", actor = hr).body()).doesNotContain("notes", "Test assignment note", "Test address")
        assertThat(request("GET", "/api/v1/employee-lifecycles/$id/history", actor = hr).statusCode()).isEqualTo(403)
        org.junit.jupiter.api.assertThrows<org.springframework.dao.DataAccessException> {
            jdbc.update("insert into trackit.lifecycle_assignments (id,lifecycle_id,assignment_id) values (?,?,?)", UUID.randomUUID(), UUID.fromString(id), foreign)
        }
    }

    @Test
    fun `invalid dates unknown employees and invalid create fields leave no partial processes`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val before = jdbc.queryForObject("select count(*) from trackit.employee_lifecycles", Long::class.java)
        val bad = listOf(mapOf("targetDate" to "2026-01-01"), mapOf("userId" to UUID.randomUUID()), mapOf("status" to "COMPLETED"), mapOf("tasks" to emptyList<Any>()),
            mapOf("createdByUserId" to user.id), mapOf("notes" to "x".repeat(1001)), mapOf("requirements" to listOf(null)))
        bad.forEach { assertThat(create(admin, user, extra = it).statusCode()).isEqualTo(400) }
        assertThat(jdbc.queryForObject("select count(*) from trackit.employee_lifecycles", Long::class.java)).isEqualTo(before)
        jdbc.update("update trackit.users set status='INACTIVE' where id=?", user.id)
        assertThat(create(admin, user).statusCode()).isEqualTo(409)
        assertThat(create(admin, user, "OFFBOARDING").statusCode()).isEqualTo(201)
    }

    @ParameterizedTest
    @ValueSource(strings = ["page=-1", "size=0", "size=101", "type=invalid", "status=invalid", "userId=invalid"])
    fun `invalid filters return safe errors`(query: String) {
        val admin = fixture(RoleName.ADMIN)
        assertThat(request("GET", "/api/v1/employee-lifecycles?$query", actor = admin).statusCode()).isEqualTo(400)
    }

    @Test
    fun `concurrent duplicate process creation leaves one process and one checklist`() {
        val admin = fixture(RoleName.ADMIN)
        val hr = fixture(RoleName.HR)
        val user = fixture(RoleName.EMPLOYEE)
        token(admin); token(hr)
        val responses = concurrently(listOf({ request("POST", "/api/v1/employee-lifecycles", input(user), admin) }, { request("POST", "/api/v1/employee-lifecycles", input(user), hr) }))
        responses.filter { it.statusCode() == 201 }.forEach(::record)
        assertThat(responses.map { it.statusCode() }).containsExactlyInAnyOrder(201, 409)
        assertThat(jdbc.queryForObject("select count(*) from trackit.employee_lifecycles where user_id=?", Long::class.java, user.id)).isEqualTo(1)
        assertThat(jdbc.queryForObject("select count(*) from trackit.lifecycle_tasks where lifecycle_id=?", Long::class.java, processIds.single())).isEqualTo(5)
    }

    @Test
    fun `offboarding completion and new asset assignment preserve a valid serialized outcome`() {
        val admin = fixture(RoleName.ADMIN)
        val support = fixture(RoleName.IT_SUPPORT)
        val user = fixture(RoleName.EMPLOYEE)
        val id = json(create(admin, user, "OFFBOARDING"))["id"] as String
        markRequired(admin, id)
        val asset = asset()
        token(support)
        val responses = concurrently(listOf({ complete(admin, id) }, { request("POST", "/api/v1/assignments", mapOf("assetId" to asset, "userId" to user.id), support) }))
        if (responses[0].statusCode() == 200) {
            assertThat(responses[1].statusCode()).isEqualTo(409)
            assertThat(jdbc.queryForObject("select status from trackit.users where id=?", String::class.java, user.id)).isEqualTo("INACTIVE")
        } else {
            assertThat(responses[0].statusCode()).isEqualTo(409)
            assertThat(responses[1].statusCode()).isEqualTo(201)
            assertThat(jdbc.queryForObject("select status from trackit.users where id=?", String::class.java, user.id)).isEqualTo("ACTIVE")
        }
    }

    @Test
    fun `two administrators closing each others offboardings cannot remove every administrator`() {
        val first = fixture(RoleName.ADMIN)
        val second = fixture(RoleName.ADMIN)
        val one = json(create(first, second, "OFFBOARDING"))["id"] as String
        val two = json(create(first, first, "OFFBOARDING"))["id"] as String
        markRequired(first, one)
        markRequired(first, two)
        token(second)
        val responses = concurrently(listOf({ complete(first, one) }, { complete(second, two) }))
        assertThat(responses.map { it.statusCode() }).containsExactlyInAnyOrder(200, 401)
        assertThat(jdbc.queryForObject("select count(*) from trackit.users u join trackit.user_roles ur on ur.user_id=u.id join trackit.roles r on r.id=ur.role_id where u.status='ACTIVE' and r.name='ADMIN'", Long::class.java)).isEqualTo(1)
    }

    @Test
    fun `metadata filters and idempotent task changes keep histories and timestamps coherent`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val id = json(create(admin, user))["id"] as String
        val payload = dates() + ("notes" to "Private onboarding context")
        assertThat(request("PUT", "/api/v1/employee-lifecycles/$id", payload, admin).statusCode()).isEqualTo(200)
        val response = request("GET", "/api/v1/employee-lifecycles?type=ONBOARDING&status=IN_PROGRESS&userId=${user.id}&q=PRIVATE&size=1", actor = admin)
        assertThat(json(response)["totalElements"]).isEqualTo(1)
        assertThat(items(request("GET", "/api/v1/employee-lifecycles?q=%25_", actor = admin))).isEmpty()
        toggle(admin, admin, id, "account")
        val count = items(request("GET", "/api/v1/employee-lifecycles/$id/history", actor = admin)).size
        toggle(admin, admin, id, "account")
        assertThat(items(request("GET", "/api/v1/employee-lifecycles/$id/history", actor = admin)).size).isEqualTo(count)
        assertThat(request("GET", "/api/v1/employee-lifecycles/$id/history", actor = admin).body()).doesNotContain("Private onboarding context")
        assertThat(request("GET", "/api/v1/employee-lifecycles/${UUID.randomUUID()}", actor = admin).statusCode()).isEqualTo(404)
    }

    private fun dates(): Map<String, Any?> = mapOf("startDate" to "2026-11-09", "targetDate" to "2026-11-20")
    private fun input(user: Person, type: String = "ONBOARDING"): Map<String, Any?> = dates() + mapOf("userId" to user.id, "type" to type)
    private fun create(actor: Person, user: Person, type: String = "ONBOARDING", extra: Map<String, Any?> = emptyMap()): HttpResponse<String> =
        request("POST", "/api/v1/employee-lifecycles", input(user, type) + extra, actor).also { if (it.statusCode() == 201) record(it) }
    private fun record(response: HttpResponse<String>) { processIds.add(UUID.fromString(json(response)["id"] as String)) }
    private fun complete(actor: Person, id: String): HttpResponse<String> = request("POST", "/api/v1/employee-lifecycles/$id/complete", actor = actor)
    private fun toggle(actor: Person, reader: Person, id: String, code: String, completed: Boolean = true): HttpResponse<String> {
        val body = json(request("GET", "/api/v1/employee-lifecycles/$id", actor = reader))
        val task = taskList(body).first { it["code"] == code }
        return request("PUT", "/api/v1/employee-lifecycles/$id/tasks/${task["id"]}", mapOf("completed" to completed), actor)
    }
    private fun markRequired(actor: Person, id: String, except: Set<String> = emptySet()) {
        val body = json(request("GET", "/api/v1/employee-lifecycles/$id", actor = actor))
        taskList(body).filter { it["required"] == true && (it["code"] as String) !in except }.forEach {
            assertThat(request("PUT", "/api/v1/employee-lifecycles/$id/tasks/${it["id"]}", mapOf("completed" to true), actor).statusCode()).isEqualTo(200)
        }
    }
    @Suppress("UNCHECKED_CAST")
    private fun taskList(body: Map<*, *>): List<Map<*, *>> = body["tasks"] as List<Map<*, *>>
    private fun link(actor: Person, id: String, assignment: UUID): HttpResponse<String> = request("PUT", "/api/v1/employee-lifecycles/$id/assignments/$assignment", actor = actor)
    private fun assign(actor: Person, asset: UUID, user: Person): UUID {
        val response = request("POST", "/api/v1/assignments", mapOf("assetId" to asset, "userId" to user.id, "notes" to "Test assignment note"), actor)
        assertThat(response.statusCode()).isEqualTo(201)
        return UUID.fromString(json(response)["id"] as String)
    }
    private fun receive(actor: Person, assignment: UUID) {
        assertThat(request("POST", "/api/v1/assignments/$assignment/return", mapOf("returnedCondition" to "GOOD"), actor).statusCode()).isEqualTo(200)
    }
    private fun fixture(role: RoleName, managerId: UUID? = null): Person {
        val id = UUID.randomUUID().also(users::add)
        val email = "lifecycle-$id@example.invalid"
        val password = "Test!9a-${UUID.randomUUID()}"
        jdbc.update("insert into trackit.users (id,first_name,last_name,email,password_hash,status,manager_id,created_at,updated_at) values (?,'Test','User',?,?,'ACTIVE',?,now(),now())", id, email, passwords.encode(password), managerId)
        jdbc.update("insert into trackit.user_roles (id,user_id,role_id,created_at) select ?,?,id,now() from trackit.roles where name=?", UUID.randomUUID(), id, role.name)
        return Person(id, email, password)
    }
    private fun category(): UUID {
        val id = UUID.randomUUID().also(categories::add)
        jdbc.update("insert into trackit.asset_categories (id,name,created_at) values (?,?,now())", id, "Test-$id")
        return id
    }
    private fun asset(categoryId: UUID = category()): UUID {
        val id = UUID.randomUUID().also(assets::add)
        val location = UUID.randomUUID().also(locations::add)
        jdbc.update("insert into trackit.locations (id,name,type,country,province,city,address,status,created_at) values (?,'Test base','WAREHOUSE','Test','Test','Test','Test address','ACTIVE',now())", location)
        jdbc.update("insert into trackit.assets (id,asset_tag,name,model,status,condition,category_id,location_id,created_at,updated_at) values (?,?,'Test','Test','ACTIVE','GOOD',?,?,now(),now())", id, "Test-$id", categoryId, location)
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
