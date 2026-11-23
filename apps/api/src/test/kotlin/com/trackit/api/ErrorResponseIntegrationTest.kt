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
    properties = ["spring.application.name=trackit-error-response-tests","spring.profiles.active=error-probe-tests"])
@org.springframework.context.annotation.Import(ErrorProbeConfiguration::class)
@org.springframework.test.annotation.DirtiesContext(classMode=org.springframework.test.annotation.DirtiesContext.ClassMode.AFTER_CLASS)
class ErrorResponseIntegrationTest {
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
    @ValueSource(strings=["mvc","servlet","filter","html","servlet-html","filter-html"])
    fun `unexpected failures preserve HTTP 500 and sanitize every response path`(path:String) {
        val user=fixture(RoleName.EMPLOYEE)
        val actual=if(path=="html") "mvc" else path.removeSuffix("-html")
        val builder=HttpRequest.newBuilder(URI.create("http://localhost:$port/api/v1/me/error-probe/$actual")).header("Authorization","Bearer ${token(user)}")
        if(path.contains("html")) builder.header("Accept","text/html")
        val response=client.send(builder.GET().build(),HttpResponse.BodyHandlers.ofString())
        assertThat(response.statusCode()).isEqualTo(500)
        assertThat(response.headers().firstValue("content-type").orElse("")).contains("application/json")
        assertThat(response.headers().firstValue("cache-control").orElse("")).contains("no-store")
        assertThat(response.headers().firstValue("x-request-id").orElse("")).matches("[0-9a-f-]{36}")
        assertThat(json(response)["code"]).isEqualTo("INTERNAL_ERROR")
        assertThat(response.body()).doesNotContain("secret-db-password","private_schema","SQLException","IllegalStateException","/private/","stackTrace","trace","exception","timestamp","path")
    }

    @Test
    fun `known statuses remain classified and direct error route never bypasses authentication`() {
        val user=fixture(RoleName.EMPLOYEE)
        assertThat(request("GET","/api/v1/me/error-probe/mvc").statusCode()).isEqualTo(401)
        assertThat(request("GET","/error").statusCode()).isEqualTo(401)
        assertThat(request("GET","/error?status=200&message=secret-db-password",actor=user).statusCode()).isEqualTo(403)
        val missing=request("GET","/api/v1/me/no-such-resource",actor=user)
        assertThat(missing.statusCode()).isEqualTo(404);assertThat(json(missing)["code"]).isEqualTo("NOT_FOUND")
        val typed=request("GET","/api/v1/me/error-probe/status",actor=user)
        assertThat(typed.statusCode()).isEqualTo(404);assertThat(typed.body()).doesNotContain("secret-db-password")
        assertThat(request("GET","/api/v1/users",actor=user).statusCode()).isEqualTo(403)
        assertThat(request("PUT","/api/v1/me/password",emptyMap<String,String>(),user).statusCode()).isEqualTo(400)
        assertThat(request("POST","/api/v1/me",actor=user).statusCode()).isEqualTo(405)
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

@org.springframework.web.bind.annotation.RestController
@org.springframework.context.annotation.Profile("error-probe-tests")
class ErrorProbeController {
    @org.springframework.web.bind.annotation.GetMapping("/api/v1/me/error-probe/mvc")
    fun fail():String { throw IllegalStateException("secret-db-password private_schema /private/hidden SQLException") }
    @org.springframework.web.bind.annotation.GetMapping("/api/v1/me/error-probe/status")
    fun status():String { throw org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND,"secret-db-password") }
}

@org.springframework.boot.test.context.TestConfiguration(proxyBeanMethods=false)
class ErrorProbeConfiguration {
    @org.springframework.context.annotation.Bean
    fun errorServlet():org.springframework.boot.web.servlet.ServletRegistrationBean<jakarta.servlet.http.HttpServlet> =
        org.springframework.boot.web.servlet.ServletRegistrationBean(object:jakarta.servlet.http.HttpServlet() {
            override fun doGet(request:jakarta.servlet.http.HttpServletRequest,response:jakarta.servlet.http.HttpServletResponse) { response.sendError(500,"secret-db-password private_schema /private/hidden") }
        },"/api/v1/me/error-probe/servlet")
    @org.springframework.context.annotation.Bean
    fun errorFilter():org.springframework.boot.web.servlet.FilterRegistrationBean<jakarta.servlet.Filter> =
        org.springframework.boot.web.servlet.FilterRegistrationBean<jakarta.servlet.Filter>(jakarta.servlet.Filter { _,_,_ -> throw jakarta.servlet.ServletException("secret-db-password private_schema /private/hidden") }).apply {
            addUrlPatterns("/api/v1/me/error-probe/filter");order=0;setDispatcherTypes(jakarta.servlet.DispatcherType.REQUEST)
        }
}
