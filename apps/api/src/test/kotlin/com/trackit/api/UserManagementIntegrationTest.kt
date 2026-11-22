package com.trackit.api

import com.trackit.api.auth.LoginThrottle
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
import org.springframework.test.context.bean.override.mockito.MockitoBean
import tools.jackson.databind.ObjectMapper
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.time.Duration
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = ["spring.application.name=trackit-user-management-tests"])
class UserManagementIntegrationTest {
    @MockitoBean lateinit var loginThrottle: LoginThrottle
    @Autowired lateinit var jdbc: JdbcTemplate
    @Autowired lateinit var mapper: ObjectMapper
    @Autowired lateinit var passwords: PasswordEncoder
    @Autowired lateinit var flyway: Flyway
    @Value("\${local.server.port}") var port: Int = 0

    private val client = HttpClient.newHttpClient()
    private val userIds = mutableSetOf<UUID>()
    private val locationIds = mutableSetOf<UUID>()
    private val assetIds = mutableSetOf<UUID>()
    private val categoryIds = mutableSetOf<UUID>()
    private val tokens = mutableMapOf<UUID, String>()

    @AfterEach
    fun cleanup() {
        flyway.configuration.dataSource.connection.use { connection ->
            fun delete(sql: String, ids: Collection<UUID>) {
                for (id in ids) connection.prepareStatement(sql).use { it.setObject(1, id); it.executeUpdate() }
            }
            delete("delete from trackit.notifications where user_id = ?", userIds)
            delete("delete from trackit.device_tokens where user_id = ?", userIds)
            delete("delete from trackit.asset_renewals where recorded_by_user_id = ?", userIds)
            delete("delete from trackit.auth_refresh_tokens where session_id in (select id from trackit.auth_sessions where user_id = ?)", userIds)
            delete("delete from trackit.auth_sessions where user_id = ?", userIds)
            delete("delete from trackit.audit_logs where user_id = ?", userIds)
            delete("delete from trackit.asset_assignments where asset_id = ?", assetIds)
            delete("delete from trackit.assets where id = ?", assetIds)
            delete("delete from trackit.asset_categories where id = ?", categoryIds)
            delete("update trackit.users set manager_id = null where id = ?", userIds)
            delete("delete from trackit.user_roles where user_id = ?", userIds)
            delete("delete from trackit.users where id = ?", userIds)
            delete("delete from trackit.locations where id = ?", locationIds)
        }
    }

    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `administrator creates each role with one binding secure password and actor history`(role: RoleName) {
        val admin = fixture(RoleName.ADMIN)
        val password = password()
        val email = "created-${UUID.randomUUID()}@example.invalid"
        val response = create(admin, createInput(email.uppercase(), password, role) + mapOf("department" to "Test department", "position" to "Test position"))
        assertThat(response.statusCode()).isEqualTo(201)
        val body = json(response)
        val id = UUID.fromString(body["id"] as String)
        assertThat(response.headers().firstValue("location").orElse("")).isEqualTo("/api/v1/users/$id")
        assertThat(body["email"]).isEqualTo(email)
        assertThat(body["role"]).isEqualTo(role.name)
        assertThat(body["roles"]).isEqualTo(listOf(role.name))
        assertThat(body["department"]).isEqualTo("Test department")
        assertThat(response.body()).doesNotContain(password, "passwordHash", "password_hash")
        assertThat(jdbc.queryForObject("select count(*) from trackit.user_roles where user_id = ?", Long::class.java, id)).isEqualTo(1)
        val hash = jdbc.queryForObject("select password_hash from trackit.users where id = ?", String::class.java, id)
        assertThat(passwords.matches(password, hash)).isTrue()
        assertThat(login(Person(id, email, password)).statusCode()).isEqualTo(200)
        val history = items(request("GET", "/api/v1/users/$id/history", actor = admin))
        assertThat(history.single()["actorId"]).isEqualTo(admin.id.toString())
        assertThat(history.single()["action"]).isEqualTo("USER_CREATED")
    }

    @ParameterizedTest
    @ValueSource(strings = ["ADMIN", "IT_SUPPORT"])
    fun `support cannot create privileged accounts`(role: String) {
        val support = fixture(RoleName.IT_SUPPORT)
        val email = "forbidden-${UUID.randomUUID()}@example.invalid"
        assertThat(create(support, createInput(email, password(), RoleName.valueOf(role))).statusCode()).isEqualTo(403)
        assertThat(jdbc.queryForObject("select count(*) from trackit.users where email = ?", Long::class.java, email)).isZero()
    }

    @ParameterizedTest
    @ValueSource(strings = ["HR", "MANAGER", "EMPLOYEE"])
    fun `support can create and manage nonprivileged roles`(role: String) {
        val support = fixture(RoleName.IT_SUPPORT)
        val created = create(support, createInput("support-${UUID.randomUUID()}@example.invalid", password(), RoleName.valueOf(role)))
        assertThat(created.statusCode()).isEqualTo(201)
        val id = UUID.fromString(json(created)["id"] as String)
        assertThat(request("PUT", "/api/v1/users/$id/role", mapOf("role" to "EMPLOYEE"), support).statusCode()).isEqualTo(200)
        assertThat(request("PUT", "/api/v1/users/$id/status", mapOf("status" to "INACTIVE"), support).statusCode()).isEqualTo(200)
    }

    @ParameterizedTest
    @ValueSource(strings = ["ADMIN", "IT_SUPPORT"])
    fun `support cannot edit inactivate or demote protected accounts`(role: String) {
        val support = fixture(RoleName.IT_SUPPORT)
        val target = fixture(RoleName.valueOf(role))
        assertThat(request("PUT", "/api/v1/users/${target.id}", updateInput(target) + ("phone" to "Test phone"), support).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/users/${target.id}/role", mapOf("role" to "EMPLOYEE"), support).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/users/${target.id}/status", mapOf("status" to "INACTIVE"), support).statusCode()).isEqualTo(403)
    }

    @Test
    fun `support cannot elevate an employee or itself and catalog marks assignable roles`() {
        val support = fixture(RoleName.IT_SUPPORT)
        val employee = fixture(RoleName.EMPLOYEE)
        for (target in listOf(support, employee)) {
            for (role in listOf("ADMIN", "IT_SUPPORT")) {
                assertThat(request("PUT", "/api/v1/users/${target.id}/role", mapOf("role" to role), support).statusCode()).isEqualTo(403)
            }
        }
        val catalog = mapper.readValue(request("GET", "/api/v1/roles", actor = support).body(), List::class.java)
        for (entry in catalog) {
            val row = entry as Map<*, *>
            assertThat(row["assignable"]).isEqualTo(row["name"] !in listOf("ADMIN", "IT_SUPPORT"))
        }
    }

    @ParameterizedTest
    @ValueSource(strings = ["MANAGER", "EMPLOYEE"])
    fun `read only roles cannot perform mutations`(role: String) {
        val actor = fixture(RoleName.valueOf(role))
        val target = fixture(RoleName.EMPLOYEE, managerId = if (role == "MANAGER") actor.id else null)
        assertThat(create(actor, createInput("denied-${UUID.randomUUID()}@example.invalid", password(), RoleName.EMPLOYEE)).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/users/${target.id}", updateInput(target), actor).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/users/${target.id}/role", mapOf("role" to "HR"), actor).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/users/${target.id}/status", mapOf("status" to "INACTIVE"), actor).statusCode()).isEqualTo(403)
    }

    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `HR creates only non privileged accounts with a secure usable password`(role: RoleName) {
        val hr = fixture(RoleName.HR)
        val secret = password()
        val email = "hr-created-${UUID.randomUUID()}@example.invalid"
        val response = create(hr, createInput(email, secret, role))
        val allowed = role in setOf(RoleName.HR, RoleName.MANAGER, RoleName.EMPLOYEE)
        assertThat(response.statusCode()).isEqualTo(if (allowed) 201 else 403)
        val catalog = (mapper.readValue(request("GET", "/api/v1/roles", actor = hr).body(), List::class.java) as List<*>).map { it as Map<*, *> }
        assertThat(catalog.single { it["name"] == role.name }["assignable"]).isEqualTo(allowed)
        if (allowed) {
            val id = UUID.fromString(json(response)["id"] as String)
            assertThat(json(response)["role"]).isEqualTo(role.name)
            assertThat(json(response)["status"]).isEqualTo("ACTIVE")
            assertThat(response.body()).doesNotContain(secret, "passwordHash")
            assertThat(passwords.matches(secret, jdbc.queryForObject("select password_hash from trackit.users where id = ?", String::class.java, id))).isTrue()
            assertThat(login(Person(id, email, secret)).statusCode()).isEqualTo(200)
            assertThat(jdbc.queryForObject("select count(*) from trackit.user_roles where user_id = ?", Long::class.java, id)).isEqualTo(1)
            assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where user_id = ? and entity_id = ? and action = 'USER_CREATED'", Long::class.java, hr.id, id)).isEqualTo(1)
        } else {
            assertThat(jdbc.queryForObject("select count(*) from trackit.users where email = ?", Long::class.java, email)).isZero()
        }
    }

    @ParameterizedTest
    @ValueSource(strings = ["HR", "MANAGER", "EMPLOYEE"])
    fun `HR edits and inactivates non privileged accounts without granting other administration`(role: String) {
        val hr = fixture(RoleName.HR)
        val target = fixture(RoleName.valueOf(role))
        val edit = request("PUT", "/api/v1/users/${target.id}", updateInput(target) + mapOf("department" to "Personas"), hr)
        assertThat(edit.statusCode()).isEqualTo(200)
        assertThat(json(edit)["department"]).isEqualTo("Personas")
        assertThat(create(hr, createInput("denied-${UUID.randomUUID()}@example.invalid", password(), RoleName.ADMIN)).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/users/${target.id}/role", mapOf("role" to "ADMIN"), hr).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/users/${target.id}/password", mapOf("newPassword" to password()), hr).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/users/${target.id}/status", mapOf("status" to "INACTIVE"), hr).statusCode()).isEqualTo(200)
        assertThat(login(target).statusCode()).isEqualTo(401)
        assertThat(request("PUT", "/api/v1/users/${target.id}/status", mapOf("status" to "ACTIVE"), hr).statusCode()).isEqualTo(403)
        assertThat(jdbc.queryForObject("select status from trackit.users where id = ?", String::class.java, target.id)).isEqualTo("INACTIVE")
    }

    @ParameterizedTest
    @ValueSource(strings = ["ADMIN", "IT_SUPPORT"])
    fun `HR cannot edit or inactivate privileged accounts`(role: String) {
        val hr = fixture(RoleName.HR)
        val target = fixture(RoleName.valueOf(role))
        assertThat(request("PUT", "/api/v1/users/${target.id}", updateInput(target), hr).statusCode()).isEqualTo(403)
        assertThat(request("PUT", "/api/v1/users/${target.id}/status", mapOf("status" to "INACTIVE"), hr).statusCode()).isEqualTo(403)
        assertThat(jdbc.queryForObject("select status from trackit.users where id = ?", String::class.java, target.id)).isEqualTo("ACTIVE")
    }

    @Test
    fun `HR cannot inactivate own account`() {
        val hr = fixture(RoleName.HR)
        val response = request("PUT", "/api/v1/users/${hr.id}/status", mapOf("status" to "INACTIVE"), hr)
        assertThat(response.statusCode()).isEqualTo(409)
        assertThat(json(response)["code"]).isEqualTo("SELF_DEACTIVATION")
    }

    @Test
    fun `HR reads directory and details but not restricted user history`() {
        val hr = fixture(RoleName.HR)
        val employee = fixture(RoleName.EMPLOYEE)
        val list = request("GET", "/api/v1/users", actor = hr)
        assertThat(list.statusCode()).isEqualTo(200)
        assertThat((json(list)["totalElements"] as Number).toLong()).isEqualTo(2)
        assertThat(request("GET", "/api/v1/users/${employee.id}", actor = hr).statusCode()).isEqualTo(200)
        assertThat(request("GET", "/api/v1/users/${employee.id}/history", actor = hr).statusCode()).isEqualTo(403)
    }

    @Test
    fun `manager scope is applied before pagination count search and detail lookup`() {
        val manager = fixture(RoleName.MANAGER)
        val report = fixture(RoleName.EMPLOYEE, managerId = manager.id)
        val other = fixture(RoleName.EMPLOYEE)
        val list = request("GET", "/api/v1/users?size=1&sort=email&direction=desc", actor = manager)
        assertThat(list.statusCode()).isEqualTo(200)
        assertThat((json(list)["totalElements"] as Number).toLong()).isEqualTo(2)
        assertThat((json(list)["totalPages"] as Number).toInt()).isEqualTo(2)
        assertThat(request("GET", "/api/v1/users/${manager.id}", actor = manager).statusCode()).isEqualTo(200)
        assertThat(request("GET", "/api/v1/users/${report.id}", actor = manager).statusCode()).isEqualTo(200)
        assertThat(request("GET", "/api/v1/users/${other.id}", actor = manager).statusCode()).isEqualTo(404)
        val hidden = request("GET", "/api/v1/users?q=${encode(other.email)}", actor = manager)
        assertThat((json(hidden)["totalElements"] as Number).toLong()).isZero()
        assertThat(hidden.body()).doesNotContain(other.email)
        assertThat(request("GET", "/api/v1/users/${report.id}/history", actor = manager).statusCode()).isEqualTo(403)
    }

    @Test
    fun `employees cannot access directory even by changing an identifier`() {
        val employee = fixture(RoleName.EMPLOYEE)
        val other = fixture(RoleName.HR)
        assertThat(request("GET", "/api/v1/users", actor = employee).statusCode()).isEqualTo(403)
        assertThat(request("GET", "/api/v1/users/${other.id}", actor = employee).statusCode()).isEqualTo(403)
        assertThat(request("GET", "/api/v1/me", actor = employee).statusCode()).isEqualTo(200)
    }

    @Test
    fun `filters combine role status and employment search and treat wildcards literally`() {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        fixture(RoleName.HR)
        jdbc.update("update trackit.users set department = 'Test quality', position = 'Test analyst', status = 'INACTIVE' where id = ?", employee.id)
        val response = request("GET", "/api/v1/users?role=EMPLOYEE&status=INACTIVE&q=QUALITY", actor = admin)
        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(items(response).single()["id"]).isEqualTo(employee.id.toString())
        val escaped = request("GET", "/api/v1/users?q=${encode("%_")}", actor = admin)
        assertThat((json(escaped)["totalElements"] as Number).toLong()).isZero()
    }

    @ParameterizedTest
    @ValueSource(strings = ["page=-1", "size=0", "size=101", "sort=passwordHash", "direction=unsafe", "role=UNKNOWN", "status=UNKNOWN"])
    fun `invalid filters and sort properties return sanitized errors`(query: String) {
        val admin = fixture(RoleName.ADMIN)
        val response = request("GET", "/api/v1/users?$query", actor = admin)
        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).doesNotContain("Exception", "select ", "trackit.", admin.password)
    }

    @Test
    fun `duplicate normalized emails and weak passwords leave no partial users or locations`() {
        val admin = fixture(RoleName.ADMIN)
        val existing = fixture(RoleName.EMPLOYEE)
        val before = jdbc.queryForObject("select count(*) from trackit.locations", Long::class.java)
        assertThat(create(admin, createInput(existing.email.uppercase(), password(), RoleName.EMPLOYEE) + ("location" to locationInput())).statusCode()).isEqualTo(409)
        val email = "weak-${UUID.randomUUID()}@example.invalid"
        assertThat(create(admin, createInput(email, "lowercase", RoleName.EMPLOYEE) + ("location" to locationInput())).statusCode()).isEqualTo(400)
        assertThat(jdbc.queryForObject("select count(*) from trackit.locations", Long::class.java)).isEqualTo(before)
        assertThat(jdbc.queryForObject("select count(*) from trackit.users where email = ?", Long::class.java, email)).isZero()
    }

    @Test
    fun `profile updates preserve identity and credentials and reject mass assignment`() {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val beforeHash = jdbc.queryForObject("select password_hash from trackit.users where id = ?", String::class.java, employee.id)
        val response = request("PUT", "/api/v1/users/${employee.id}", updateInput(employee) + mapOf("firstName" to "Edited", "department" to "Test department"), admin)
        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(json(response)["id"]).isEqualTo(employee.id.toString())
        assertThat(json(response)["fullName"]).isEqualTo("Edited User")
        assertThat(jdbc.queryForObject("select password_hash from trackit.users where id = ?", String::class.java, employee.id)).isEqualTo(beforeHash)
        for (field in listOf("role", "roles", "status", "passwordHash", "password")) {
            assertThat(request("PUT", "/api/v1/users/${employee.id}", updateInput(employee) + (field to "ADMIN"), admin).statusCode()).isEqualTo(400)
        }
        assertThat(response.body()).doesNotContain(employee.password, beforeHash, "passwordHash")
        val history = request("GET", "/api/v1/users/${employee.id}/history", actor = admin)
        assertThat(history.statusCode()).isEqualTo(200)
        assertThat(history.body()).contains("USER_UPDATED", "firstName", "department").doesNotContain(employee.password, employee.email, beforeHash)
    }

    @Test
    fun `role change replaces the single binding and updates privileges of existing tokens`() {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val token = access(employee)
        assertThat(request("GET", "/api/v1/users", token = token).statusCode()).isEqualTo(403)
        repeat(2) { assertThat(request("PUT", "/api/v1/users/${employee.id}/role", mapOf("role" to "HR"), admin).statusCode()).isEqualTo(200) }
        assertThat(jdbc.queryForObject("select count(*) from trackit.user_roles where user_id = ?", Long::class.java, employee.id)).isEqualTo(1)
        assertThat(request("GET", "/api/v1/users", token = token).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where entity_id = ? and action = 'USER_ROLE_CHANGED'", Long::class.java, employee.id)).isEqualTo(1)
    }

    @Test
    fun `inactivation revokes sessions preserves assignments and reactivation requires login`() {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val token = access(employee)
        val assetId = assignedAsset(employee, admin)
        val preview = request("GET", "/api/v1/users/${employee.id}/inactivation-preview", actor = admin)
        assertThat(preview.statusCode()).isEqualTo(200)
        val listed = (json(preview)["assignedAssets"] as List<*>).single() as Map<*, *>
        assertThat(listed["id"]).isEqualTo(assetId.toString())
        assertThat(listed["code"]).isEqualTo("Test-$assetId")
        assertThat(listed["name"]).isEqualTo("Test")
        assertThat(listed["model"]).isEqualTo("Test")
        assertThat(listed["condition"]).isEqualTo("GOOD")
        assertThat(preview.body()).doesNotContain("password")
        val inactive = request("PUT", "/api/v1/users/${employee.id}/status", mapOf("status" to "INACTIVE"), admin)
        assertThat(inactive.statusCode()).isEqualTo(200)
        assertThat(json(inactive)["assignedAssets"]).isEqualTo(json(preview)["assignedAssets"])
        assertThat(request("GET", "/api/v1/me", token = token).statusCode()).isEqualTo(401)
        assertThat(jdbc.queryForObject("select count(*) from trackit.asset_assignments where asset_id = ? and returned_at is null", Long::class.java, assetId)).isEqualTo(1)
        val assignmentId = jdbc.queryForObject("select id from trackit.asset_assignments where asset_id=? and returned_at is null", UUID::class.java, assetId)
        assertThat(request("POST", "/api/v1/assignments/$assignmentId/return", mapOf("returnedCondition" to "GOOD"), admin).statusCode()).isEqualTo(200)
        assertThat(json(request("GET", "/api/v1/users/${employee.id}/inactivation-preview", actor = admin))["assignedAssets"] as List<*>).isEmpty()
        assertThat(request("PUT", "/api/v1/users/${employee.id}/status", mapOf("status" to "ACTIVE"), admin).statusCode()).isEqualTo(200)
        assertThat(request("GET", "/api/v1/me", token = token).statusCode()).isEqualTo(401)
        assertThat(login(employee).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where entity_id = ? and action = 'USER_STATUS_CHANGED'", Long::class.java, employee.id)).isEqualTo(2)
    }

    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `inactivation preview follows user management privileges without changing assignments`(role: RoleName) {
        val actor = fixture(role)
        val employee = fixture(RoleName.EMPLOYEE)
        val admin = fixture(RoleName.ADMIN)
        val asset = assignedAsset(employee, admin)
        val allowed = role in setOf(RoleName.ADMIN, RoleName.IT_SUPPORT, RoleName.HR)
        assertThat(request("GET", "/api/v1/users/${employee.id}/inactivation-preview", actor = actor).statusCode())
            .isEqualTo(if (allowed) 200 else 403)
        assertThat(request("GET", "/api/v1/users/${admin.id}/inactivation-preview", actor = actor).statusCode())
            .isEqualTo(if (role == RoleName.ADMIN) 200 else 403)
        assertThat(jdbc.queryForObject("select status from trackit.users where id=?", String::class.java, employee.id)).isEqualTo("ACTIVE")
        assertThat(jdbc.queryForObject("select count(*) from trackit.asset_assignments where asset_id=? and returned_at is null", Long::class.java, asset)).isEqualTo(1)
    }

    @Test
    fun `last administrator cannot be demoted and self inactivation is blocked`() {
        val admin = fixture(RoleName.ADMIN)
        val demote = request("PUT", "/api/v1/users/${admin.id}/role", mapOf("role" to "EMPLOYEE"), admin)
        assertThat(demote.statusCode()).isEqualTo(409)
        assertThat(json(demote)["code"]).isEqualTo("LAST_ACTIVE_ADMIN")
        assertThat(request("PUT", "/api/v1/users/${admin.id}/status", mapOf("status" to "INACTIVE"), admin).statusCode()).isEqualTo(409)
    }

    @Test
    fun `concurrent administrator demotions cannot remove the last active administrator`() {
        val first = fixture(RoleName.ADMIN)
        val second = fixture(RoleName.ADMIN)
        val firstToken = access(first)
        val secondToken = access(second)
        val results = concurrent(listOf(
            { request("PUT", "/api/v1/users/${first.id}/role", mapOf("role" to "EMPLOYEE"), token = firstToken) },
            { request("PUT", "/api/v1/users/${second.id}/role", mapOf("role" to "EMPLOYEE"), token = secondToken) }
        ))
        assertThat(results.map { it.statusCode() }).containsExactlyInAnyOrder(200, 409)
        assertThat(jdbc.queryForObject("select count(*) from trackit.user_roles ur join trackit.roles r on r.id = ur.role_id join trackit.users u on u.id = ur.user_id where r.name = 'ADMIN' and u.status = 'ACTIVE'", Long::class.java)).isEqualTo(1)
    }

    @Test
    fun `concurrent duplicate creation commits exactly one user role and event`() {
        val admin = fixture(RoleName.ADMIN)
        val token = access(admin)
        val email = "race-${UUID.randomUUID()}@example.invalid"
        val payload = createInput(email, password(), RoleName.EMPLOYEE) + ("location" to locationInput())
        val responses = concurrent(listOf({ request("POST", "/api/v1/users", payload, token = token) }, { request("POST", "/api/v1/users", payload, token = token) }))
        responses.filter { it.statusCode() == 201 }.forEach(::record)
        assertThat(responses.map { it.statusCode() }).containsExactlyInAnyOrder(201, 409)
        assertThat(jdbc.queryForObject("select count(*) from trackit.users where email = ?", Long::class.java, email)).isEqualTo(1)
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where user_id = ? and action = 'USER_CREATED'", Long::class.java, admin.id)).isEqualTo(1)
    }

    @ParameterizedTest
    @ValueSource(strings = ["self", "employee", "inactive", "cycle"])
    fun `manager validation prevents invalid responsibility relationships`(scenario: String) {
        val admin = fixture(RoleName.ADMIN)
        val target = fixture(RoleName.MANAGER)
        val manager = when (scenario) {
            "self" -> target
            "employee" -> fixture(RoleName.EMPLOYEE)
            "inactive" -> fixture(RoleName.MANAGER).also { jdbc.update("update trackit.users set status = 'INACTIVE' where id = ?", it.id) }
            else -> fixture(RoleName.MANAGER, managerId = target.id)
        }
        val response = request("PUT", "/api/v1/users/${target.id}", updateInput(target) + ("managerId" to manager.id), admin)
        assertThat(response.statusCode()).isEqualTo(if (scenario == "cycle") 409 else 400)
        assertThat(jdbc.queryForObject("select manager_id from trackit.users where id = ?", UUID::class.java, target.id)).isNull()
    }

    @Test
    fun `manager cannot lose role while users still reference that manager`() {
        val admin = fixture(RoleName.ADMIN)
        val manager = fixture(RoleName.MANAGER)
        fixture(RoleName.EMPLOYEE, managerId = manager.id)
        assertThat(request("PUT", "/api/v1/users/${manager.id}/role", mapOf("role" to "HR"), admin).statusCode()).isEqualTo(409)
    }

    @Test
    fun `editing an address preserves shared locations and asset base location`() {
        val admin = fixture(RoleName.ADMIN)
        val created = create(admin, createInput("location-${UUID.randomUUID()}@example.invalid", password(), RoleName.EMPLOYEE) + ("location" to locationInput()))
        val userBody = json(created)
        val id = UUID.fromString(userBody["id"] as String)
        val originalId = UUID.fromString((userBody["location"] as Map<*, *>)["id"] as String)
        val other = fixture(RoleName.EMPLOYEE)
        jdbc.update("update trackit.users set location_id = ? where id = ?", originalId, other.id)
        val asset = assignedAsset(other, admin)
        jdbc.update("update trackit.assets set location_id = ? where id = ?", originalId, asset)
        val payload = mapOf("firstName" to "Test", "lastName" to "User", "email" to userBody["email"], "location" to (locationInput() + ("address" to "Updated test address")))
        val updated = request("PUT", "/api/v1/users/$id", payload, admin)
        assertThat(updated.statusCode()).isEqualTo(200)
        val newId = UUID.fromString((json(updated)["location"] as Map<*, *>)["id"] as String)
        locationIds.add(newId)
        assertThat(newId).isNotEqualTo(originalId)
        assertThat(jdbc.queryForObject("select location_id from trackit.users where id = ?", UUID::class.java, other.id)).isEqualTo(originalId)
        assertThat(jdbc.queryForObject("select address from trackit.locations where id = ?", String::class.java, originalId)).isEqualTo("Test address")
        assertThat(jdbc.queryForObject("select location_id from trackit.assets where id = ?", UUID::class.java, asset)).isEqualTo(originalId)
        assertThat(request("PUT", "/api/v1/users/$id", payload, admin).statusCode()).isEqualTo(200)
        assertThat((json(request("GET", "/api/v1/users/$id", actor = admin))["location"] as Map<*, *>)["id"]).isEqualTo(newId.toString())
    }

    @Test
    fun `location input rejects incomplete coordinates and conflicting references`() {
        val admin = fixture(RoleName.ADMIN)
        val email = "invalid-location-${UUID.randomUUID()}@example.invalid"
        assertThat(create(admin, createInput(email, password(), RoleName.EMPLOYEE) + ("location" to (locationInput() + ("latitude" to 10)))).statusCode()).isEqualTo(400)
        assertThat(create(admin, createInput(email, password(), RoleName.EMPLOYEE) + mapOf("locationId" to UUID.randomUUID(), "location" to locationInput())).statusCode()).isEqualTo(400)
    }

    @Test
    fun `physical deletion is not exposed`() {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        assertThat(request("DELETE", "/api/v1/users/${employee.id}", actor = admin).statusCode()).isEqualTo(405)
        assertThat(jdbc.queryForObject("select count(*) from trackit.users where id = ?", Long::class.java, employee.id)).isEqualTo(1)
    }

    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `password reset enforces actor and target role matrix`(actorRole: RoleName) {
        val actor = fixture(actorRole)
        for (role in RoleName.entries) {
            val target = fixture(role)
            val previousHash = jdbc.queryForObject("select password_hash from trackit.users where id = ?", String::class.java, target.id)
            val next = password()
            val allowed = (actorRole == RoleName.ADMIN && role != RoleName.ADMIN) ||
                (actorRole == RoleName.IT_SUPPORT && role in setOf(RoleName.HR, RoleName.MANAGER, RoleName.EMPLOYEE))
            val response = request("PUT", "/api/v1/users/${target.id}/password", mapOf("newPassword" to next), actor)
            assertThat(response.statusCode()).describedAs("%s resetting %s", actorRole, role).isEqualTo(if (allowed) 204 else 403)
            assertThat(response.body()).doesNotContain(next, target.password, "passwordHash")
            val hash = jdbc.queryForObject("select password_hash from trackit.users where id = ?", String::class.java, target.id)
            if (allowed) {
                assertThat(passwords.matches(next, hash)).isTrue()
                assertThat(login(target).statusCode()).isEqualTo(401)
                assertThat(login(Person(target.id, target.email, next)).statusCode()).isEqualTo(200)
            } else assertThat(hash).isEqualTo(previousHash)
        }
    }

    @Test
    fun `password reset revokes existing access and refresh sessions and records no credentials`() {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val issued = json(login(employee))
        val second = json(login(employee))
        val webResponse = request("POST", "/api/v1/auth/login", mapOf("email" to employee.email, "password" to employee.password, "clientType" to "WEB"),
            headers = mapOf("Origin" to "http://localhost:5173", "X-Trackit-CSRF" to "1"))
        assertThat(webResponse.statusCode()).isEqualTo(200)
        val web = json(webResponse)
        val next = password()
        assertThat(request("PUT", "/api/v1/users/${employee.id}/password", mapOf("newPassword" to next), admin).statusCode()).isEqualTo(204)
        for (session in listOf(issued, second, web)) {
            assertThat(request("GET", "/api/v1/me", token = session["accessToken"] as String).statusCode()).isEqualTo(401)
        }
        for (session in listOf(issued, second)) {
            assertThat(request("POST", "/api/v1/auth/refresh", mapOf("refreshToken" to session["refreshToken"])).statusCode()).isEqualTo(401)
        }
        assertThat(jdbc.queryForObject("select count(*) from trackit.auth_sessions where user_id = ? and revoked_at is null", Long::class.java, employee.id)).isZero()
        val history = request("GET", "/api/v1/users/${employee.id}/history", actor = admin)
        assertThat(history.body()).doesNotContain(next, employee.password, "password_hash")
        val event = items(history).single()
        assertThat(event["action"]).isEqualTo("USER_PASSWORD_RESET")
        assertThat(event["actorId"]).isEqualTo(admin.id.toString())
        assertThat(event["oldValue"]).isNull()
        assertThat(event["newValue"]).isNull()
    }

    @ParameterizedTest
    @ValueSource(strings = ["weak", "NoSymbol123", "NoDigits!", "ALLUPPER42!", "alllower42!", "Strong42!\n", "Strong42!ééééééééééééééééééééééééééééééééééé"])
    fun `invalid reset passwords preserve credentials and sessions`(invalid: String) {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val token = access(employee)
        assertThat(request("PUT", "/api/v1/users/${employee.id}/password", mapOf("newPassword" to invalid), admin).statusCode()).isEqualTo(400)
        assertThat(request("GET", "/api/v1/me", token = token).statusCode()).isEqualTo(200)
        assertThat(login(employee).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where entity_id = ? and action = 'USER_PASSWORD_RESET'", Long::class.java, employee.id)).isZero()
    }

    @Test
    fun `administrator can reset own password while support cannot reset own account`() {
        val admin = fixture(RoleName.ADMIN)
        val oldToken = access(admin)
        val next = password()
        assertThat(request("PUT", "/api/v1/users/${admin.id}/password", mapOf("newPassword" to next), admin).statusCode()).isEqualTo(204)
        assertThat(request("GET", "/api/v1/me", token = oldToken).statusCode()).isEqualTo(401)
        assertThat(login(Person(admin.id, admin.email, next)).statusCode()).isEqualTo(200)
        val support = fixture(RoleName.IT_SUPPORT)
        assertThat(request("PUT", "/api/v1/users/${support.id}/password", mapOf("newPassword" to password()), support).statusCode()).isEqualTo(403)
    }

    @Test
    fun `password reset requires authentication validates input and preserves inactive status`() {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val path = "/api/v1/users/${employee.id}/password"
        assertThat(request("PUT", path, mapOf("newPassword" to password())).statusCode()).isEqualTo(401)
        assertThat(request("PUT", path, emptyMap<String, String>(), admin).statusCode()).isEqualTo(400)
        assertThat(request("PUT", path, mapOf("newPassword" to password(), "role" to "ADMIN"), admin).statusCode()).isEqualTo(400)
        assertThat(request("PUT", "/api/v1/users/${UUID.randomUUID()}/password", mapOf("newPassword" to password()), admin).statusCode()).isEqualTo(404)
        jdbc.update("update trackit.users set status = 'INACTIVE' where id = ?", employee.id)
        val next = password()
        assertThat(request("PUT", path, mapOf("newPassword" to next), admin).statusCode()).isEqualTo(204)
        assertThat(login(Person(employee.id, employee.email, next)).statusCode()).isEqualTo(401)
        assertThat(jdbc.queryForObject("select status from trackit.users where id = ?", String::class.java, employee.id)).isEqualTo("INACTIVE")
    }

    private fun fixture(role: RoleName, managerId: UUID? = null): Person {
        val id = UUID.randomUUID()
        val email = "users-$id@example.invalid"
        val password = password()
        jdbc.update("insert into trackit.users (id, first_name, last_name, email, password_hash, status, manager_id, created_at, updated_at) values (?, 'Test', 'User', ?, ?, 'ACTIVE', ?, now(), now())",
            id, email, requireNotNull(passwords.encode(password)), managerId)
        userIds.add(id)
        jdbc.update("insert into trackit.user_roles (id, user_id, role_id, created_at) select ?, ?, id, now() from trackit.roles where name = ?", UUID.randomUUID(), id, role.name)
        return Person(id, email, password)
    }

    private fun assignedAsset(employee: Person, actor: Person): UUID {
        val location = UUID.randomUUID().also(locationIds::add)
        val category = UUID.randomUUID().also(categoryIds::add)
        val asset = UUID.randomUUID().also(assetIds::add)
        jdbc.update("insert into trackit.locations (id,name,type,country,province,city,address,status,created_at) values (?, 'Test','OFFICE','Test','Test','Test','Test','ACTIVE',now())", location)
        jdbc.update("insert into trackit.asset_categories (id,name,created_at) values (?, ?,now())", category, "Test-$category")
        jdbc.update("insert into trackit.assets (id,asset_tag,name,model,status,condition,category_id,location_id,created_at,updated_at) values (?,?,'Test','Test','ACTIVE','GOOD',?,?,now(),now())", asset, "Test-$asset", category, location)
        jdbc.update("insert into trackit.asset_assignments (id,asset_id,user_id,assigned_by_user_id,assigned_at,assigned_condition,created_at) values (?,?,?,?,now(),'GOOD',now())", UUID.randomUUID(), asset, employee.id, actor.id)
        return asset
    }

    private fun create(actor: Person, payload: Map<String, Any?>): HttpResponse<String> = request("POST", "/api/v1/users", payload, actor).also {
        if (it.statusCode() == 201) record(it)
    }

    private fun record(response: HttpResponse<String>) {
        val body = json(response)
        userIds.add(UUID.fromString(body["id"] as String))
        (body["location"] as? Map<*, *>)?.get("id")?.let { locationIds.add(UUID.fromString(it as String)) }
    }

    private fun createInput(email: String, password: String, role: RoleName): Map<String, Any?> =
        mapOf("firstName" to "Test", "lastName" to "User", "email" to email, "password" to password, "role" to role.name)

    private fun updateInput(user: Person): Map<String, Any?> = mapOf("firstName" to "Test", "lastName" to "User", "email" to user.email)
    private fun locationInput(): Map<String, Any?> = mapOf("country" to "Test", "province" to "Test", "city" to "Test", "address" to "Test address")
    private fun password() = "TestOnly-${UUID.randomUUID()}!2"
    private fun json(response: HttpResponse<String>): Map<*, *> = mapper.readValue(response.body(), Map::class.java)
    private fun items(response: HttpResponse<String>): List<Map<*, *>> = (json(response)["items"] as List<*>).map { it as Map<*, *> }
    private fun encode(value: String): String = URLEncoder.encode(value, StandardCharsets.UTF_8)

    private fun login(user: Person): HttpResponse<String> = request("POST", "/api/v1/auth/login",
        mapOf("email" to user.email, "password" to user.password, "clientType" to "MOBILE"))

    private fun access(user: Person): String = tokens.getOrPut(user.id) {
        val response = login(user)
        assertThat(response.statusCode()).isEqualTo(200)
        json(response)["accessToken"] as String
    }

    private fun request(method: String, path: String, body: Any? = null, actor: Person? = null, token: String? = null, headers: Map<String, String> = emptyMap()): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).timeout(Duration.ofSeconds(20))
        headers.forEach { (name, value) -> builder.header(name, value) }
        val access = token ?: actor?.let(::access)
        if (access != null) builder.header("Authorization", "Bearer $access")
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody() else
            HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)).also { builder.header("Content-Type", "application/json") }
        return client.send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }

    private fun concurrent(operations: List<() -> HttpResponse<String>>): List<HttpResponse<String>> {
        val executor = Executors.newFixedThreadPool(operations.size)
        val ready = CountDownLatch(operations.size)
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
