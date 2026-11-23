package com.trackit.api

import com.trackit.api.identity.RoleName
import com.trackit.api.notifications.*
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.transaction.PlatformTransactionManager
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
    properties = ["spring.application.name=trackit-renewal-consistency-tests"])
@org.springframework.test.annotation.DirtiesContext(classMode=org.springframework.test.annotation.DirtiesContext.ClassMode.AFTER_CLASS)
class RenewalConsistencyIntegrationTest {
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    lateinit var securityRateLimits: com.trackit.api.security.RateLimits

    @Autowired lateinit var jdbc: JdbcTemplate
    @Autowired lateinit var mapper: ObjectMapper
    @Autowired lateinit var passwords: PasswordEncoder
    @Autowired lateinit var flyway: Flyway
    @Value("\${local.server.port}") var port: Int = 0

    @Autowired lateinit var alerts: AlertService
    @Autowired lateinit var queue: PushDeliveryService
    @Autowired lateinit var cipher: PushTokenCipher
    @Autowired lateinit var events: NotificationEvents
    @Autowired lateinit var transactionManager: PlatformTransactionManager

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
            delete("delete from trackit.alerts where related_user_id=?", users)
            delete("delete from trackit.alerts where resource_id=?", assets)
            delete("delete from trackit.alerts where resource_id=?", categories)
            delete("delete from trackit.request_comments where request_id in (select id from trackit.requests where requested_by_user_id=?)", users)
            delete("delete from trackit.notifications where user_id = ?", users)
            delete("delete from trackit.device_tokens where user_id = ?", users)
            delete("delete from trackit.asset_renewals where recorded_by_user_id = ?", users)
            delete("delete from trackit.auth_refresh_tokens where session_id in (select id from trackit.auth_sessions where user_id = ?)", users)
            delete("delete from trackit.auth_sessions where user_id = ?", users)
            delete("delete from trackit.audit_logs where user_id = ?", users)
            delete("delete from trackit.shipment_receipt_items where shipment_id in (select id from trackit.shipments where created_by_user_id=?)", users)
            delete("delete from trackit.shipment_receipts where shipment_id in (select id from trackit.shipments where created_by_user_id=?)", users)
            delete("delete from trackit.lifecycle_shipments where shipment_id in (select id from trackit.shipments where created_by_user_id=?)", users)
            delete("delete from trackit.shipment_assets where shipment_id in (select id from trackit.shipments where created_by_user_id=?)", users)
            delete("delete from trackit.shipments where created_by_user_id=?", users)
            delete("delete from trackit.lifecycle_assignments where lifecycle_id in (select id from trackit.employee_lifecycles where created_by_user_id=?)", users)
            delete("delete from trackit.lifecycle_tasks where lifecycle_id in (select id from trackit.employee_lifecycles where created_by_user_id=?)", users)
            delete("delete from trackit.lifecycle_asset_requirements where lifecycle_id in (select id from trackit.employee_lifecycles where created_by_user_id=?)", users)
            delete("delete from trackit.employee_lifecycles where created_by_user_id=?", users)
            delete("delete from trackit.request_items where request_id in (select id from trackit.requests where requested_by_user_id=?)", users)
            delete("delete from trackit.requests where requested_by_user_id=?", users)
            delete("delete from trackit.asset_assignments where asset_id = ?", assets)
            delete("delete from trackit.assets where id = ?", assets)
            delete("delete from trackit.asset_categories where id = ?", categories)
            delete("update trackit.users set manager_id = null where id = ?", users)
            delete("delete from trackit.user_roles where user_id = ?", users)
            delete("delete from trackit.users where id = ?", users)
            delete("delete from trackit.locations where id = ?", locations)
        }
    }




    @Test
    fun `asset creation schedules canonical renewal and immediately appears in alerts and metrics`() {
        val actor=fixture(RoleName.ADMIN);val base=asset();val today=java.time.LocalDate.now(java.time.ZoneOffset.UTC)
        val category=jdbc.queryForObject("select category_id from trackit.assets where id=?",UUID::class.java,base)!!
        val site=jdbc.queryForObject("select location_id from trackit.assets where id=?",UUID::class.java,base)!!
        val created=request("POST","/api/v1/assets",assetInput(category,site,today.toString()),actor)
        assertThat(created.statusCode()).isEqualTo(201)
        val id=UUID.fromString(json(created)["id"] as String).also(assets::add)
        assertThat(json(created)["renewalDate"]).isEqualTo(today.toString())
        val renewal=items(request("GET","/api/v1/assets/$id/renewals",actor=actor)).single()
        assertThat(renewal["dueDate"]).isEqualTo(today.toString())
        assertThat(renewal["recordedByUserId"]).isEqualTo(actor.id.toString())
        assertThat(renewal["legacy"]).isEqualTo(false)
        alerts.evaluate()
        assertThat(jdbc.queryForObject("select count(*) from trackit.alerts where kind='RENEWAL_DUE' and resource_id=? and resolved_at is null",Long::class.java,id)).isEqualTo(1)
        val metrics=json(request("GET","/api/v1/dashboard",actor=actor))["metrics"] as Map<*,*>
        assertThat((metrics["renewals"] as Map<*,*>)["upcoming"]).isEqualTo(1)
    }

    @Test
    fun `both editing paths share one pending record and completion clears the visible date`() {
        val actor=fixture(RoleName.IT_SUPPORT);val id=asset();val date=java.time.LocalDate.now(java.time.ZoneOffset.UTC)
        val create=request("POST","/api/v1/assets/$id/renewals",mapOf("dueDate" to date.toString(),"notes" to "Retained renewal notes"),actor)
        assertThat(create.statusCode()).isEqualTo(201)
        val renewalId=json(create)["id"]
        assertThat(json(request("GET","/api/v1/assets/$id",actor=actor))["renewalDate"]).isEqualTo(date.toString())
        val category=jdbc.queryForObject("select category_id from trackit.assets where id=?",UUID::class.java,id)!!
        val site=jdbc.queryForObject("select location_id from trackit.assets where id=?",UUID::class.java,id)!!
        val edited=request("PUT","/api/v1/assets/$id",assetInput(category,site,date.plusDays(5).toString()),actor)
        assertThat(edited.statusCode()).isEqualTo(200)
        val history=items(request("GET","/api/v1/assets/$id/renewals",actor=actor))
        assertThat(history).hasSize(1)
        assertThat(history.single()["id"]).isEqualTo(renewalId)
        assertThat(history.single()["notes"]).isEqualTo("Retained renewal notes")
        assertThat(history.single()["dueDate"]).isEqualTo(date.plusDays(5).toString())
        assertThat(request("PUT","/api/v1/assets/$id/renewals/$renewalId",mapOf("dueDate" to date.plusDays(10).toString()),actor).statusCode()).isEqualTo(200)
        assertThat(json(request("GET","/api/v1/assets/$id",actor=actor))["renewalDate"]).isEqualTo(date.plusDays(10).toString())
        assertThat(request("POST","/api/v1/assets/$id/renewals/$renewalId/complete",actor=actor).statusCode()).isEqualTo(200)
        assertThat(json(request("GET","/api/v1/assets/$id",actor=actor))["renewalDate"]).isNull()
        assertThat(items(request("GET","/api/v1/assets/$id/renewals",actor=actor)).single()["renewedAt"]).isNotNull()
    }

    @ParameterizedTest
    @ValueSource(strings=["asset","endpoint"])
    fun `clearing a renewal cancels without deleting history or retaining alerts`(path:String) {
        val actor=fixture(RoleName.ADMIN);val id=asset();val date=java.time.LocalDate.now(java.time.ZoneOffset.UTC)
        val created=json(request("POST","/api/v1/assets/$id/renewals",mapOf("dueDate" to date.toString()),actor))
        alerts.evaluate()
        if(path=="endpoint") assertThat(request("POST","/api/v1/assets/$id/renewals/${created["id"]}/cancel",actor=actor).statusCode()).isEqualTo(200)
        else {
            val category=jdbc.queryForObject("select category_id from trackit.assets where id=?",UUID::class.java,id)!!
            val site=jdbc.queryForObject("select location_id from trackit.assets where id=?",UUID::class.java,id)!!
            assertThat(request("PUT","/api/v1/assets/$id",assetInput(category,site,null),actor).statusCode()).isEqualTo(200)
        }
        assertThat(json(request("GET","/api/v1/assets/$id",actor=actor))["renewalDate"]).isNull()
        val history=items(request("GET","/api/v1/assets/$id/renewals",actor=actor)).single()
        assertThat(history["cancelledAt"]).isNotNull();assertThat(history["cancelledByUserId"]).isEqualTo(actor.id.toString())
        alerts.evaluate()
        assertThat(jdbc.queryForObject("select count(*) from trackit.alerts where resource_id=? and kind='RENEWAL_DUE' and resolved_at is null",Long::class.java,id)).isZero()
        val metrics=json(request("GET","/api/v1/dashboard",actor=actor))["metrics"] as Map<*,*>
        assertThat((metrics["renewals"] as Map<*,*>)["upcoming"]).isEqualTo(0)
        assertThat(request("POST","/api/v1/assets/$id/renewals/${created["id"]}/complete",actor=actor).statusCode()).isEqualTo(409)
        assertThat(request("POST","/api/v1/assets/$id/renewals",mapOf("dueDate" to date.plusDays(60).toString()),actor).statusCode()).isEqualTo(201)
        assertThat(items(request("GET","/api/v1/assets/$id/renewals",actor=actor))).hasSize(2)
    }

    @Test
    fun `repeated planning cancellation and historical completion do not duplicate events or clear a newer plan`() {
        val actor=fixture(RoleName.ADMIN);val id=asset();val date=java.time.LocalDate.now(java.time.ZoneOffset.UTC)
        val old=json(request("POST","/api/v1/assets/$id/renewals",mapOf("dueDate" to date.toString()),actor))["id"]
        request("POST","/api/v1/assets/$id/renewals/$old/complete",actor=actor)
        request("POST","/api/v1/assets/$id/renewals",mapOf("dueDate" to date.plusDays(1).toString()),actor)
        val count=jdbc.queryForObject("select count(*) from trackit.audit_logs where user_id=?",Long::class.java,actor.id)
        assertThat(request("POST","/api/v1/assets/$id/renewals/$old/complete",actor=actor).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where user_id=?",Long::class.java,actor.id)).isEqualTo(count)
        assertThat(json(request("GET","/api/v1/assets/$id",actor=actor))["renewalDate"]).isEqualTo(date.plusDays(1).toString())
        assertThat(request("POST","/api/v1/assets/$id/renewals",mapOf("dueDate" to date.toString()),actor).statusCode()).isEqualTo(409)
        org.assertj.core.api.Assertions.assertThatThrownBy { jdbc.update("update trackit.assets set renewal_date=current_date+5 where id=?",id) }.isInstanceOf(org.springframework.dao.DataIntegrityViolationException::class.java)
    }

    @ParameterizedTest
    @ValueSource(strings=["HR","MANAGER","EMPLOYEE"])
    fun `nonoperators cannot bypass renewal permissions with cancellation`(role:String) {
        val actor=fixture(RoleName.valueOf(role));val id=asset()
        assertThat(request("POST","/api/v1/assets/$id/renewals/${UUID.randomUUID()}/cancel",actor=actor).statusCode()).isEqualTo(403)
    }

    @Test
    fun `competing schedule operations leave one canonical pending row and matching projection`() {
        val admin=fixture(RoleName.ADMIN);val support=fixture(RoleName.IT_SUPPORT);val id=asset()
        token(admin);token(support)
        val results=concurrently(listOf({ request("POST","/api/v1/assets/$id/renewals",mapOf("dueDate" to "2030-01-01"),admin) },{ request("POST","/api/v1/assets/$id/renewals",mapOf("dueDate" to "2031-01-01"),support) }))
        assertThat(results.map { it.statusCode() }).containsExactlyInAnyOrder(201,409)
        assertThat(jdbc.queryForObject("select count(*) from trackit.asset_renewals where asset_id=? and renewed_at is null and cancelled_at is null",Long::class.java,id)).isEqualTo(1)
        assertThat(json(request("GET","/api/v1/assets/$id",actor=admin))["renewalDate"]).isEqualTo(json(results.first { it.statusCode()==201 })["dueDate"])
    }

    private fun assetInput(category:UUID,site:UUID,date:String?):Map<String,Any?> = mapOf("name" to "Test asset","model" to "Test model","categoryId" to category,"locationId" to site,"condition" to "GOOD","status" to "ACTIVE","renewalDate" to date)

    private fun payload(user: Person, site: UUID, ids: List<UUID>, method: String = "SHIPMENT", direction: String = "OUTBOUND", purpose: String = "NEW_ASSET"): Map<String, Any?> =
        mapOf("recipientId" to user.id, "siteLocationId" to site, "assetIds" to ids, "deliveryMethod" to method, "direction" to direction, "purpose" to purpose)
    private fun create(actor: Person, user: Person, site: UUID, ids: List<UUID>, method: String = "SHIPMENT", direction: String = "OUTBOUND", purpose: String = "NEW_ASSET"): Map<*, *> {
        val response = request("POST", "/api/v1/shipments", payload(user, site, ids, method, direction, purpose), actor)
        assertThat(response.statusCode()).withFailMessage(response.body()).isEqualTo(201)
        return json(response)
    }
    private fun detail(actor: Person, id: Any?) = json(request("GET", "/api/v1/shipments/$id", actor = actor))
    private fun state(actor: Person, id: Any?, state: String) = request("PUT", "/api/v1/shipments/$id/status", mapOf("status" to state), actor)
    private fun ready(actor: Person, id: Any?, method: String = "SHIPMENT") {
        listOf("APPROVED", "PREPARING").plus(if (method == "SHIPMENT") listOf("IN_TRANSIT") else emptyList()).forEach {
            assertThat(state(actor, id, it).statusCode()).isEqualTo(200)
        }
    }
    @Suppress("UNCHECKED_CAST")
    private fun rows(shipment: Map<*, *>) = shipment["assets"] as List<Map<*, *>>
    private fun receive(actor: Person, id: Any?, rows: List<Map<*, *>>) = request("POST", "/api/v1/shipments/$id/receipts",
        mapOf("items" to rows.map { mapOf("shipmentAssetId" to it["id"], "condition" to "FAIR") }), actor)

    private fun fixture(role: RoleName): Person {
        val id = UUID.randomUUID().also(users::add)
        val email = "shipment-$id@example.invalid"
        val password = "Test!9a-${UUID.randomUUID()}"
        jdbc.update("insert into trackit.users (id,first_name,last_name,email,password_hash,status,created_at,updated_at) values (?,'Test','User',?,?,'ACTIVE',now(),now())", id, email, passwords.encode(password))
        jdbc.update("insert into trackit.user_roles (id,user_id,role_id,created_at) select ?,?,id,now() from trackit.roles where name=?", UUID.randomUUID(), id, role.name)
        jdbc.update("update trackit.users set location_id=? where id=?", location("HOME"), id)
        return Person(id, email, password)
    }
    private fun location(type: String = "OFFICE"): UUID {
        val id = UUID.randomUUID().also(locations::add)
        jdbc.update("insert into trackit.locations (id,name,type,country,province,city,address,status,created_at) values (?,'Test base',?,'Test','Test','Test','Test address','ACTIVE',now())", id, type)
        return id
    }
    private fun asset(status: String = "ACTIVE", site: UUID = location()): UUID {
        val id = UUID.randomUUID().also(assets::add)
        val category = UUID.randomUUID().also(categories::add)
        val location = site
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
    private fun request(method: String, path: String, body: Any? = null, actor: Person? = null, headers: Map<String,String> = emptyMap()): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).timeout(Duration.ofSeconds(25))
        headers.forEach { (key,value) -> builder.header(key,value) }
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
