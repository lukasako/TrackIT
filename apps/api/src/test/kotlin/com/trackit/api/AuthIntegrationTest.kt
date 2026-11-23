package com.trackit.api

import com.trackit.api.auth.*
import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.RoleName
import org.assertj.core.api.Assertions.assertThat
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.EnumSource
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.security.oauth2.jose.jws.MacAlgorithm
import org.springframework.security.oauth2.jwt.JwsHeader
import org.springframework.security.oauth2.jwt.JwtClaimsSet
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.jwt.JwtEncoderParameters
import tools.jackson.databind.ObjectMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AuthIntegrationTest {
    @Autowired lateinit var jdbc: JdbcTemplate
    @Autowired lateinit var passwords: PasswordEncoder
    @Autowired lateinit var mapper: ObjectMapper
    @Autowired lateinit var encoder: JwtEncoder
    @Autowired lateinit var properties: AuthProperties
    @Autowired lateinit var bootstrap: BootstrapAdministrator
    @Autowired lateinit var recovery: AdministratorRecovery
    @Autowired lateinit var flyway: Flyway
    @Value("\${local.server.port}") var port: Int = 0

    private val client = HttpClient.newHttpClient()
    private val userIds = mutableListOf<UUID>()
    private val origin = "http://localhost:5173"

    @AfterEach
    fun cleanup() {
        jdbc.update("delete from trackit.security_rate_limits")
        flyway.configuration.dataSource.connection.use { connection ->
            for (id in userIds) {
                for (sql in listOf(
                    "delete from trackit.auth_refresh_tokens where session_id in (select id from trackit.auth_sessions where user_id = ?)",
                    "delete from trackit.auth_sessions where user_id = ?", "delete from trackit.audit_logs where user_id = ?",
                    "delete from trackit.user_roles where user_id = ?", "delete from trackit.users where id = ?"
                )) connection.prepareStatement(sql).use { it.setObject(1, id); it.executeUpdate() }
            }
        }
    }

    @Test
    fun `mobile login authenticates real credentials and profile uses principal identity`() {
        val user = fixture()
        val other = fixture()
        val response = login(user, email = user.email.uppercase())
        assertThat(response.statusCode()).isEqualTo(200)
        val token = tokens(response)
        assertThat(token.refresh.length).isEqualTo(43)
        assertThat(response.headers().firstValue("set-cookie")).isEmpty()
        assertThat(response.headers().firstValue("cache-control").orElse("")).contains("no-store")
        assertThat(response.body()).doesNotContain("password", "passwordHash", "tokenHash")
        val me = request("GET", "/api/v1/me?userId=${other.id}", access = token.access)
        assertThat(me.statusCode()).isEqualTo(200)
        assertThat(json(me)["id"]).isEqualTo(user.id.toString())
        assertThat(json(me)["role"]).isEqualTo("EMPLOYEE")
        assertThat(json(me)["roles"]).isEqualTo(listOf("EMPLOYEE"))
        assertThat(me.body()).doesNotContain(other.email, "password", "passwordHash")
        assertThat(json(response)["expiresIn"]).isEqualTo(900)
    }

    @ParameterizedTest
    @ValueSource(strings = ["wrong-password", "unknown-user", "inactive-user", "missing-role"])
    fun `invalid credentials and disabled users return the same safe error`(scenario: String) {
        val user = fixture()
        if (scenario == "inactive-user") jdbc.update("update trackit.users set status = 'INACTIVE' where id = ?", user.id)
        if (scenario == "missing-role") jdbc.update("delete from trackit.user_roles where user_id = ?", user.id)
        val response = login(user, email = if (scenario == "unknown-user") "absent-${UUID.randomUUID()}@example.invalid" else user.email,
            password = if (scenario == "wrong-password") "IncorrectOnly42!" else user.password)
        assertThat(response.statusCode()).isEqualTo(401)
        assertThat(json(response)["code"]).isEqualTo("UNAUTHENTICATED")
        assertThat(response.body()).doesNotContain(user.email, user.password, "Exception", "passwordHash")
        assertThat(jdbc.queryForObject("select count(*) from trackit.auth_sessions where user_id = ?", Long::class.java, user.id)).isZero()
    }

    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `roles endpoint enforces server side authorization for all five roles`(role: RoleName) {
        val user = fixture(role)
        val access = tokens(login(user)).access
        assertThat(request("GET", "/api/v1/me", access = access).statusCode()).isEqualTo(200)
        val response = request("GET", "/api/v1/roles", access = access)
        assertThat(response.statusCode()).isEqualTo(if (role in listOf(RoleName.ADMIN, RoleName.IT_SUPPORT, RoleName.HR)) 200 else 403)
    }

    @Test
    fun `role changes take effect even for an access token already issued`() {
        val user = fixture(RoleName.ADMIN)
        val access = tokens(login(user)).access
        assertThat(request("GET", "/api/v1/roles", access = access).statusCode()).isEqualTo(200)
        jdbc.update("update trackit.user_roles set role_id = (select id from trackit.roles where name = 'EMPLOYEE') where user_id = ?", user.id)
        assertThat(request("GET", "/api/v1/roles", access = access).statusCode()).isEqualTo(403)
        assertThat(json(request("GET", "/api/v1/me", access = access))["role"]).isEqualTo("EMPLOYEE")
    }

    @Test
    fun `unknown login fields cannot assign a role`() {
        val user = fixture()
        val response = request("POST", "/api/v1/auth/login", mapOf("email" to user.email, "password" to user.password,
            "clientType" to "MOBILE", "roles" to listOf("ADMIN")))
        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(json(request("GET", "/api/v1/me", access = tokens(login(user)).access))["role"]).isEqualTo("EMPLOYEE")
    }

    @ParameterizedTest
    @ValueSource(strings = ["tampered", "expired", "issuer", "audience", "missing-exp", "future", "wrong-user", "missing-session"])
    fun `invalid JWT signatures claims and session references are rejected`(scenario: String) {
        val user = fixture()
        val issued = tokens(login(user))
        val sessionId = sessionId(user)
        val now = Instant.now().minusSeconds(1)
        val claims = JwtClaimsSet.builder().issuer(if (scenario == "issuer") "wrong-issuer" else properties.issuer)
            .audience(listOf(if (scenario == "audience") "wrong-audience" else properties.audience))
            .subject(if (scenario == "wrong-user") UUID.randomUUID().toString() else user.id.toString())
            .issuedAt(if (scenario == "future") now.plusSeconds(600) else now.minusSeconds(60))
            .claim("sid", if (scenario == "missing-session") UUID.randomUUID().toString() else sessionId.toString())
        if (scenario != "missing-exp") claims.expiresAt(if (scenario == "expired") now.minusSeconds(30) else now.plusSeconds(900))
        var token = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims.build())).tokenValue
        if (scenario == "tampered") {
            val parts = issued.access.split('.').toMutableList()
            parts[2] = (if (parts[2].first() == 'A') "B" else "A") + parts[2].drop(1)
            token = parts.joinToString(".")
        }
        assertThat(request("GET", "/api/v1/me", access = token).statusCode()).isEqualTo(401)
    }

    @Test
    fun `refresh rotates hashes and replay revokes the complete session`() {
        val user = fixture()
        val initial = tokens(login(user))
        val stored = jdbc.queryForObject("select token_hash from trackit.auth_refresh_tokens where session_id = ?", String::class.java, sessionId(user))
        assertThat(stored).hasSize(64).isNotEqualTo(initial.refresh)
        val rotatedResponse = refresh(initial.refresh)
        assertThat(rotatedResponse.statusCode()).isEqualTo(200)
        val rotated = tokens(rotatedResponse)
        assertThat(rotated.refresh).isNotEqualTo(initial.refresh)
        assertThat(request("GET", "/api/v1/me", access = rotated.access).statusCode()).isEqualTo(200)
        assertThat(refresh(initial.refresh).statusCode()).isEqualTo(401)
        assertThat(request("GET", "/api/v1/me", access = rotated.access).statusCode()).isEqualTo(401)
        assertThat(refresh(rotated.refresh).statusCode()).isEqualTo(401)
    }

    @Test
    fun `simultaneous refreshes cannot both succeed and replay closes the session`() {
        val user = fixture()
        val initial = tokens(login(user))
        val executor = Executors.newFixedThreadPool(2)
        val ready = CountDownLatch(2)
        try {
            val futures = (1..2).map { executor.submit<HttpResponse<String>> {
                ready.countDown()
                check(ready.await(10, TimeUnit.SECONDS))
                refresh(initial.refresh)
            } }
            val responses = futures.map { it.get(20, TimeUnit.SECONDS) }
            assertThat(responses.map { it.statusCode() }).containsExactlyInAnyOrder(200, 401)
            val rotated = tokens(responses.single { it.statusCode() == 200 })
            assertThat(request("GET", "/api/v1/me", access = rotated.access).statusCode()).isEqualTo(401)
        } finally {
            executor.shutdownNow()
        }
    }

    @Test
    fun `logout is idempotent and invalidates access immediately without affecting another session`() {
        val user = fixture()
        val first = tokens(login(user))
        val second = tokens(login(user))
        repeat(2) {
            assertThat(request("POST", "/api/v1/auth/logout", mapOf("refreshToken" to first.refresh)).statusCode()).isEqualTo(204)
        }
        assertThat(request("GET", "/api/v1/me", access = first.access).statusCode()).isEqualTo(401)
        assertThat(refresh(first.refresh).statusCode()).isEqualTo(401)
        assertThat(request("GET", "/api/v1/me", access = second.access).statusCode()).isEqualTo(200)
    }

    @Test
    fun `inactivation revokes sessions permanently even after reactivation`() {
        val user = fixture()
        val initial = tokens(login(user))
        jdbc.update("update trackit.users set status = 'INACTIVE' where id = ?", user.id)
        assertThat(request("GET", "/api/v1/me", access = initial.access).statusCode()).isEqualTo(401)
        jdbc.update("update trackit.users set status = 'ACTIVE' where id = ?", user.id)
        assertThat(request("GET", "/api/v1/me", access = initial.access).statusCode()).isEqualTo(401)
        assertThat(refresh(initial.refresh).statusCode()).isEqualTo(401)
    }

    @Test
    fun `session expiry blocks an otherwise unexpired JWT`() {
        val user = fixture()
        val initial = tokens(login(user))
        jdbc.update("update trackit.auth_sessions set expires_at = created_at - interval '1 hour', created_at = created_at - interval '1 day' where user_id = ?", user.id)
        assertThat(request("GET", "/api/v1/me", access = initial.access).statusCode()).isEqualTo(401)
        assertThat(refresh(initial.refresh).statusCode()).isEqualTo(401)
    }

    @Test
    fun `password change hashes the new password revokes all sessions and does not audit secrets`() {
        val user = fixture()
        val first = tokens(login(user))
        val second = tokens(login(user))
        val newPassword = "Changed-${UUID.randomUUID()}!2"
        val response = request("PUT", "/api/v1/me/password", mapOf("currentPassword" to user.password, "newPassword" to newPassword), first.access)
        assertThat(response.statusCode()).isEqualTo(204)
        assertThat(request("GET", "/api/v1/me", access = first.access).statusCode()).isEqualTo(401)
        assertThat(request("GET", "/api/v1/me", access = second.access).statusCode()).isEqualTo(401)
        assertThat(refresh(first.refresh).statusCode()).isEqualTo(401)
        val hash = jdbc.queryForObject("select password_hash from trackit.users where id = ?", String::class.java, user.id)
        assertThat(hash).isNotEqualTo(newPassword)
        assertThat(passwords.matches(newPassword, hash)).isTrue()
        val audit = jdbc.queryForMap("select old_value, new_value, description from trackit.audit_logs where user_id = ? and action = 'USER_PASSWORD_CHANGED'", user.id)
        assertThat(audit["old_value"]).isNull()
        assertThat(audit["new_value"]).isNull()
        assertThat(audit["description"].toString()).doesNotContain(user.password, newPassword, hash)
        assertThat(login(user).statusCode()).isEqualTo(401)
        assertThat(login(user, password = newPassword).statusCode()).isEqualTo(200)
    }

    @ParameterizedTest
    @ValueSource(strings = ["weak", "wrong-current", "utf8-limit"])
    fun `invalid password changes preserve existing credentials and session`(scenario: String) {
        val user = fixture()
        val token = tokens(login(user))
        val response = request("PUT", "/api/v1/me/password", mapOf(
            "currentPassword" to if (scenario == "wrong-current") "WrongOnly42!" else user.password,
            "newPassword" to when (scenario) { "weak" -> "lowercase"; "utf8-limit" -> "A1!" + "é".repeat(40); else -> "ValidOnly42!" }
        ), token.access)
        assertThat(response.statusCode()).isEqualTo(if (scenario == "wrong-current") 401 else 400)
        assertThat(request("GET", "/api/v1/me", access = token.access).statusCode()).isEqualTo(200)
    }

    @Test
    fun `session management never exposes or revokes another users session`() {
        val user = fixture()
        val other = fixture()
        val first = tokens(login(user))
        val second = tokens(login(other))
        val list = request("GET", "/api/v1/me/sessions", access = first.access)
        assertThat(list.statusCode()).isEqualTo(200)
        assertThat(list.body()).doesNotContain(sessionId(other).toString(), "tokenHash", first.refresh)
        assertThat(request("DELETE", "/api/v1/me/sessions/${sessionId(other)}", access = first.access).statusCode()).isEqualTo(404)
        assertThat(request("GET", "/api/v1/me", access = second.access).statusCode()).isEqualTo(200)
        assertThat(request("DELETE", "/api/v1/me/sessions/${sessionId(user)}", access = first.access).statusCode()).isEqualTo(204)
        assertThat(request("GET", "/api/v1/me", access = first.access).statusCode()).isEqualTo(401)
    }

    @Test
    fun `web refresh remains HttpOnly and mutation requires trusted origin and custom header`() {
        val user = fixture()
        assertThat(login(user, clientType = "WEB").statusCode()).isEqualTo(403)
        val logged = login(user, clientType = "WEB", headers = webHeaders())
        assertThat(logged.statusCode()).isEqualTo(200)
        assertThat(json(logged).containsKey("refreshToken")).isFalse()
        val cookie = logged.headers().firstValue("set-cookie").orElseThrow()
        assertThat(cookie).contains("HttpOnly", "SameSite=Strict", "Path=/api/v1/auth")
        val pair = cookie.substringBefore(';')
        val access = json(logged)["accessToken"] as String
        assertThat(request("POST", "/api/v1/auth/refresh", headers = mapOf("Cookie" to pair)).statusCode()).isEqualTo(403)
        assertThat(request("POST", "/api/v1/auth/logout", headers = mapOf("Cookie" to pair, "Origin" to origin)).statusCode()).isEqualTo(403)
        assertThat(request("GET", "/api/v1/me", access = access).statusCode()).isEqualTo(200)
        val refreshed = request("POST", "/api/v1/auth/refresh", headers = webHeaders() + ("Cookie" to pair))
        assertThat(refreshed.statusCode()).isEqualTo(200)
        assertThat(refreshed.headers().firstValue("set-cookie").orElseThrow().substringBefore(';')).isNotEqualTo(pair)
        assertThat(request("POST", "/api/v1/auth/refresh", headers = webHeaders() + ("Cookie" to pair)).statusCode()).isEqualTo(401)
        assertThat(request("GET", "/api/v1/me", access = json(refreshed)["accessToken"] as String).statusCode()).isEqualTo(401)
    }

    @Test
    fun `refresh transports cannot be mixed and mobile tokens cannot be used as web cookies`() {
        val user = fixture()
        val mobile = tokens(login(user))
        val cookie = "trackit_refresh=${mobile.refresh}"
        assertThat(request("POST", "/api/v1/auth/refresh", mapOf("refreshToken" to mobile.refresh), headers = webHeaders() + ("Cookie" to cookie)).statusCode()).isEqualTo(400)
        assertThat(request("POST", "/api/v1/auth/refresh", headers = webHeaders() + ("Cookie" to cookie)).statusCode()).isEqualTo(401)
        assertThat(request("GET", "/api/v1/me", access = mobile.access).statusCode()).isEqualTo(200)
    }

    @Test
    fun `CORS permits configured origin and rejects other origins`() {
        val allowed = request("OPTIONS", "/api/v1/auth/login", headers = mapOf("Origin" to origin,
            "Access-Control-Request-Method" to "POST", "Access-Control-Request-Headers" to "content-type,x-trackit-csrf"))
        assertThat(allowed.statusCode()).isEqualTo(200)
        assertThat(allowed.headers().firstValue("access-control-allow-origin").orElse("")).isEqualTo(origin)
        val denied = request("OPTIONS", "/api/v1/auth/login", headers = mapOf("Origin" to "https://untrusted.example",
            "Access-Control-Request-Method" to "POST"))
        assertThat(denied.statusCode()).isEqualTo(403)
        assertThat(denied.headers().firstValue("access-control-allow-origin")).isEmpty()
    }

    @Test
    fun `login attempts are limited without disclosing account existence`() {
        val user = fixture()
        repeat(5) { assertThat(login(user, password = "IncorrectOnly42!").statusCode()).isEqualTo(401) }
        val limited = login(user)
        assertThat(limited.statusCode()).isEqualTo(429)
        assertThat(limited.headers().firstValue("retry-after").orElse("")).isEqualTo("300")
    }

    @Test
    fun `API contract is accessible only with an authorized current role`() {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture()
        assertThat(request("GET", "/api/v1/openapi").statusCode()).isEqualTo(401)
        assertThat(request("GET", "/api/v1/openapi", access = tokens(login(employee)).access).statusCode()).isEqualTo(403)
        val spec = request("GET", "/api/v1/openapi", access = tokens(login(admin)).access)
        assertThat(spec.statusCode()).isEqualTo(200)
        assertThat(spec.body()).contains("/api/v1/auth/login", "/api/v1/me", "bearerAuth")
    }

    @Test
    fun `administrator bootstrap is explicit atomic and unavailable after users exist`() {
        val email = "bootstrap-${UUID.randomUUID()}@example.invalid"
        val password = "Bootstrap-${UUID.randomUUID()}!2"
        val id = bootstrap.create("Test", "Bootstrap", email, password)
        userIds.add(id)
        val user = Fixture(id, email, password)
        val response = login(user)
        assertThat(response.statusCode()).isEqualTo(200)
        assertThat((json(response)["user"] as Map<*, *>)["role"]).isEqualTo("ADMIN")
        val exception = assertThrows(ApiFailure::class.java) { bootstrap.create("Test", "Other", "other@example.invalid", password) }
        assertThat(exception.status).isEqualTo(409)
        assertThat(jdbc.queryForObject("select count(*) from trackit.user_roles where user_id = ?", Long::class.java, id)).isEqualTo(1)
    }

    @Test
    fun `server recovery replaces admin password and revokes mobile and web sessions`() {
        val admin = fixture(RoleName.ADMIN)
        val mobile = tokens(login(admin))
        val web = login(admin, clientType = "WEB", headers = webHeaders())
        assertThat(web.statusCode()).isEqualTo(200)
        val password = "Recovered-${UUID.randomUUID()}!2"
        recovery.recover(" ${admin.email.uppercase()} ", password)
        assertThat(login(admin).statusCode()).isEqualTo(401)
        assertThat(refresh(mobile.refresh).statusCode()).isEqualTo(401)
        assertThat(request("GET", "/api/v1/me", access = mobile.access).statusCode()).isEqualTo(401)
        assertThat(jdbc.queryForObject("select count(*) from trackit.auth_sessions where user_id = ? and revoked_at is null",
            Long::class.java, admin.id)).isZero()
        assertThat(login(admin, password = password).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where user_id = ? and action = 'USER_PASSWORD_RECOVERED'",
            Long::class.java, admin.id)).isEqualTo(1)
        val history = jdbc.queryForObject("select description from trackit.audit_logs where user_id = ? and action = 'USER_PASSWORD_RECOVERED'",
            String::class.java, admin.id)!!
        assertThat(history).doesNotContain(password, admin.password)
    }

    @Test
    fun `server recovery refuses unknown inactive and non admin accounts and weak passwords without changing credentials`() {
        val employee = fixture()
        val inactive = fixture(RoleName.ADMIN)
        jdbc.update("update trackit.users set status = 'INACTIVE' where id = ?", inactive.id)
        for (email in listOf(employee.email, inactive.email, "missing@example.invalid")) {
            assertThrows(ApiFailure::class.java) { recovery.recover(email, "RecoveredOnly42!") }
        }
        val admin = fixture(RoleName.ADMIN)
        val active = tokens(login(admin))
        assertThrows(ApiFailure::class.java) { recovery.recover(admin.email, "weak") }
        assertThat(request("GET", "/api/v1/me", access = active.access).statusCode()).isEqualTo(200)
        assertThat(login(admin).statusCode()).isEqualTo(200)
        assertThat(login(employee).statusCode()).isEqualTo(200)
        for (id in listOf(admin.id, employee.id, inactive.id)) {
            assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where user_id = ? and action = 'USER_PASSWORD_RECOVERED'",
                Long::class.java, id)).isZero()
        }
    }

    private fun fixture(role: RoleName = RoleName.EMPLOYEE): Fixture {
        val id = UUID.randomUUID()
        val email = "auth-$id@example.invalid"
        val password = "TestOnly-${UUID.randomUUID()}!2"
        jdbc.update("insert into trackit.users (id, first_name, last_name, email, password_hash, status, created_at, updated_at) values (?, 'Test', 'User', ?, ?, 'ACTIVE', now(), now())",
            id, email, requireNotNull(passwords.encode(password)))
        userIds.add(id)
        jdbc.update("insert into trackit.user_roles (id, user_id, role_id, created_at) select ?, ?, id, now() from trackit.roles where name = ?",
            UUID.randomUUID(), id, role.name)
        return Fixture(id, email, password)
    }

    private fun sessionId(user: Fixture): UUID = jdbc.queryForObject(
        "select id from trackit.auth_sessions where user_id = ? order by created_at desc limit 1", UUID::class.java, user.id)!!

    private fun login(user: Fixture, email: String = user.email, password: String = user.password,
        clientType: String = "MOBILE", headers: Map<String, String> = emptyMap()): HttpResponse<String> =
        request("POST", "/api/v1/auth/login", mapOf("email" to email, "password" to password, "clientType" to clientType), headers = headers)

    private fun refresh(token: String) = request("POST", "/api/v1/auth/refresh", mapOf("refreshToken" to token))

    private fun tokens(response: HttpResponse<String>): Tokens {
        assertThat(response.statusCode()).isEqualTo(200)
        val body = json(response)
        return Tokens(body["accessToken"] as String, body["refreshToken"] as String)
    }

    private fun json(response: HttpResponse<String>): Map<*, *> = mapper.readValue(response.body(), Map::class.java)
    private fun webHeaders() = mapOf("Origin" to origin, "X-Trackit-CSRF" to "1")

    private fun request(method: String, path: String, body: Any? = null, access: String? = null,
        headers: Map<String, String> = emptyMap()): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).timeout(Duration.ofSeconds(15))
        if (access != null) builder.header("Authorization", "Bearer $access")
        headers.forEach { (key, value) -> builder.header(key, value) }
        val publisher = if (body == null) HttpRequest.BodyPublishers.noBody()
            else HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)).also { builder.header("Content-Type", "application/json") }
        return client.send(builder.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString())
    }

    private class Fixture(val id: UUID, val email: String, val password: String)
    private class Tokens(val access: String, val refresh: String)
}
