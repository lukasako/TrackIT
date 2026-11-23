package com.trackit.api

import com.trackit.api.identity.RoleName
import com.trackit.api.notifications.*
import com.trackit.api.analytics.*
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
    properties = ["spring.application.name=trackit-analytics-tests"])
@org.springframework.test.annotation.DirtiesContext(classMode=org.springframework.test.annotation.DirtiesContext.ClassMode.AFTER_CLASS)
class AnalyticsIntegrationTest {
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    lateinit var securityRateLimits: com.trackit.api.security.RateLimits

    @Autowired lateinit var jdbc: JdbcTemplate
    @Autowired lateinit var mapper: ObjectMapper
    @Autowired lateinit var passwords: PasswordEncoder
    @Autowired lateinit var flyway: Flyway
    @Value("\${local.server.port}") var port: Int = 0

    @Autowired lateinit var alerts: AlertService
    @Autowired lateinit var reportService: ReportService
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
            delete("delete from trackit.assets where category_id = ?", categories)
            delete("delete from trackit.assets where id = ?", assets)
            delete("delete from trackit.asset_categories where id = ?", categories)
            delete("update trackit.users set manager_id = null where id = ?", users)
            delete("delete from trackit.user_roles where user_id = ?", users)
            delete("delete from trackit.users where id = ?", users)
            delete("delete from trackit.locations where id = ?", locations)
        }
    }




    @ParameterizedTest
    @ValueSource(strings=["ADMIN","IT_SUPPORT","HR","MANAGER"])
    fun `authorized roles see only registered map coordinates within their scope`(role:String) {
        val actor=fixture(RoleName.valueOf(role));val employee=fixture(RoleName.EMPLOYEE)
        jdbc.update("update trackit.users set manager_id=? where id=?",actor.id,employee.id)
        val home=jdbc.queryForObject("select location_id from trackit.users where id=?",UUID::class.java,employee.id)!!
        jdbc.update("update trackit.locations set latitude=0,longitude=0 where id=?",home)
        val unit=asset();assertThat(assign(if(role in listOf("ADMIN","IT_SUPPORT")) actor else fixture(RoleName.ADMIN),unit,employee).statusCode()).isEqualTo(201)
        val record=request("GET","/api/v1/map/records/ASSET/$unit",actor=actor)
        assertThat(record.statusCode()).isEqualTo(200)
        assertThat(json(record)["latitude"]).isEqualTo(0.0)
        assertThat(json(record)["longitude"]).isEqualTo(0.0)
        assertThat(json(record)["locationId"]).isEqualTo(home.toString())
        assertThat(json(record)["locationSource"]).isEqualTo("USER_REGISTERED")
        assertThat(record.headers().firstValue("cache-control").orElse("")).contains("no-store")
        assertThat(items(request("GET","/api/v1/map/users/${employee.id}/assets",actor=actor)).single()["resourceId"]).isEqualTo(unit.toString())
        assertThat(record.body()).doesNotContain(employee.email,"password","phone")
    }

    @Test
    fun `manager cannot discover outsiders unassigned stock or foreign homes through any map route`() {
        val admin=fixture(RoleName.ADMIN);val manager=fixture(RoleName.MANAGER)
        val member=fixture(RoleName.EMPLOYEE);val outsider=fixture(RoleName.EMPLOYEE)
        jdbc.update("update trackit.users set manager_id=? where id=?",manager.id,member.id)
        val owned=asset();assign(admin,owned,member)
        val foreign=asset();assign(admin,foreign,outsider)
        val stock=asset()
        val home=jdbc.queryForObject("select location_id from trackit.users where id=?",UUID::class.java,outsider.id)
        assertThat(items(request("GET","/api/v1/map/records?size=1",actor=manager))).hasSize(1)
        assertThat(json(request("GET","/api/v1/map/records?size=1",actor=manager))["totalElements"]).isEqualTo(2)
        listOf("records/USER/${outsider.id}","records/ASSET/$foreign","records/ASSET/$stock","locations/$home","locations/$home/records","users/${outsider.id}/assets").forEach {
            assertThat(request("GET","/api/v1/map/$it",actor=manager).statusCode()).isEqualTo(404)
        }
        assertThat(items(request("GET","/api/v1/map/records?subjectUserId=${outsider.id}",actor=manager))).isEmpty()
    }

    @Test
    fun `shared locations reveal only manager team members and counts`() {
        val admin=fixture(RoleName.ADMIN);val manager=fixture(RoleName.MANAGER)
        val member=fixture(RoleName.EMPLOYEE);val outsider=fixture(RoleName.EMPLOYEE)
        val home=jdbc.queryForObject("select location_id from trackit.users where id=?",UUID::class.java,member.id)
        jdbc.update("update trackit.users set manager_id=? where id=?",manager.id,member.id)
        jdbc.update("update trackit.users set location_id=? where id=?",home,outsider.id)
        assign(admin,asset(),member);assign(admin,asset(),outsider)
        val detail=json(request("GET","/api/v1/map/locations/$home",actor=manager))
        assertThat(detail["users"]).isEqualTo(1)
        assertThat(detail["assets"]).isEqualTo(1)
        assertThat(items(request("GET","/api/v1/map/locations/$home/records",actor=manager))).hasSize(2)
        assertThat(json(request("GET","/api/v1/map/locations/$home",actor=admin))["users"]).isEqualTo(2)
    }

    @Test
    fun `missing inactive and incomplete coordinates remain unlocated without fallback guesses`() {
        val admin=fixture(RoleName.ADMIN);val user=fixture(RoleName.EMPLOYEE);val site=location()
        jdbc.update("update trackit.locations set latitude=10,longitude=20 where id=?",site)
        val unit=asset(site=site)
        assertThat(json(request("GET","/api/v1/map/records/ASSET/$unit",actor=admin))["latitude"]).isEqualTo(10.0)
        assign(admin,unit,user)
        val current=json(request("GET","/api/v1/map/records/ASSET/$unit",actor=admin))
        assertThat(current["latitude"]).isNull()
        assertThat(current["hasCoordinates"]).isEqualTo(false)
        val home=jdbc.queryForObject("select location_id from trackit.users where id=?",UUID::class.java,user.id)
        org.assertj.core.api.Assertions.assertThatThrownBy { jdbc.update("update trackit.locations set latitude=0 where id=?",home) }.isInstanceOf(org.springframework.dao.DataIntegrityViolationException::class.java)
        assertThat(json(request("GET","/api/v1/map/records/USER/${user.id}",actor=admin))["hasCoordinates"]).isEqualTo(false)
        jdbc.update("update trackit.locations set latitude=0,longitude=0,status='INACTIVE' where id=?",home)
        assertThat(json(request("GET","/api/v1/map/locations/$home",actor=admin))["latitude"]).isNull()
        assertThat(items(request("GET","/api/v1/map/records?located=false&subjectUserId=${user.id}",actor=admin))).hasSize(2)
        assertThat(items(request("GET","/api/v1/map/records?located=true&subjectUserId=${user.id}",actor=admin))).isEmpty()
    }

    @Test
    fun `location catalog includes empty registered offices but hides detached historical homes`() {
        val admin=fixture(RoleName.ADMIN);val manager=fixture(RoleName.MANAGER)
        val site=location();val home=location("HOME")
        assertThat(request("GET","/api/v1/map/locations/$site",actor=admin).statusCode()).isEqualTo(200)
        assertThat(request("GET","/api/v1/map/locations/$site",actor=manager).statusCode()).isEqualTo(404)
        assertThat(request("GET","/api/v1/map/locations/$home",actor=admin).statusCode()).isEqualTo(404)
        assertThat(items(request("GET","/api/v1/map/locations?size=100&q=Test",actor=admin)).map { it["id"] }).contains(site.toString()).doesNotContain(home.toString())
    }

    @Test
    fun `map summary filters and unlocated counts match the paginated records`() {
        val admin=fixture(RoleName.ADMIN);val user=fixture(RoleName.EMPLOYEE)
        assign(admin,asset(),user)
        val summary=json(request("GET","/api/v1/map/summary?subjectUserId=${user.id}",actor=admin))
        assertThat(summary["total"]).isEqualTo(2)
        assertThat(summary["users"]).isEqualTo(1)
        assertThat(summary["assets"]).isEqualTo(1)
        assertThat(summary["unlocated"]).isEqualTo(2)
        assertThat(items(request("GET","/api/v1/map/records?q=%25_",actor=admin))).isEmpty()
    }

    @ParameterizedTest
    @ValueSource(strings=["ASSETS","ASSIGNMENTS","USERS","REQUESTS"])
    fun `manager report scopes are applied before filtering pagination and counts`(kind:String) {
        val admin=fixture(RoleName.ADMIN);val manager=fixture(RoleName.MANAGER)
        val member=fixture(RoleName.EMPLOYEE);val outsider=fixture(RoleName.EMPLOYEE)
        jdbc.update("update trackit.users set manager_id=? where id=?",manager.id,member.id)
        val unit=asset();assign(admin,unit,member);assign(admin,asset(),outsider)
        supportRequest(member);supportRequest(outsider)
        val response=request("GET","/api/v1/reports/$kind?size=1",actor=manager)
        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(json(response)["totalElements"]).isEqualTo(1)
        val row=items(response).single()
        when(kind) {
            "ASSETS" -> assertThat(row["id"]).isEqualTo(unit.toString())
            "ASSIGNMENTS" -> assertThat(row["userId"]).isEqualTo(member.id.toString())
            "USERS" -> assertThat(row["id"]).isEqualTo(member.id.toString())
            else -> assertThat(row["requesterId"]).isEqualTo(member.id.toString())
        }
        if(kind!="USERS") assertThat(items(request("GET","/api/v1/reports/$kind?userId=${outsider.id}",actor=manager))).isEmpty()
    }

    @ParameterizedTest
    @ValueSource(strings=["ASSETS","ASSIGNMENTS","USERS","REQUESTS"])
    fun `report searches match full names without widening the actor scope`(kind:String) {
        val admin=fixture(RoleName.ADMIN);val manager=fixture(RoleName.MANAGER)
        val member=fixture(RoleName.EMPLOYEE);val outsider=fixture(RoleName.EMPLOYEE)
        jdbc.update("update trackit.users set first_name='Nombre',last_name='Completo',manager_id=? where id=?",manager.id,member.id)
        jdbc.update("update trackit.users set first_name='Nombre',last_name='Completo' where id=?",outsider.id)
        assign(admin,asset(),member);assign(admin,asset(),outsider);supportRequest(member);supportRequest(outsider)
        val response=request("GET","/api/v1/reports/$kind?q=Nombre%20Completo",actor=manager)
        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(json(response)["totalElements"]).isEqualTo(1)
        assertThat(items(request("GET","/api/v1/reports/$kind?q=Nombre%20Completo",actor=admin))).hasSize(2)
    }

    @Test
    fun `HR has global assignment reports but only own requests and no export privilege`() {
        val admin=fixture(RoleName.ADMIN);val hr=fixture(RoleName.HR);val user=fixture(RoleName.EMPLOYEE)
        assign(admin,asset(),user);supportRequest(user);supportRequest(hr)
        assertThat(items(request("GET","/api/v1/reports/ASSIGNMENTS",actor=hr))).hasSize(1)
        assertThat(items(request("GET","/api/v1/reports/REQUESTS",actor=hr)).single()["requesterId"]).isEqualTo(hr.id.toString())
        assertThat(request("GET","/api/v1/reports/ASSIGNMENTS/export",actor=hr).statusCode()).isEqualTo(403)
        assertThat(request("GET","/api/v1/assignments",actor=hr).statusCode()).isEqualTo(403)
    }

    @Test
    fun `assignment reports preserve returned history while asset reports use only current ownership`() {
        val admin=fixture(RoleName.ADMIN);val user=fixture(RoleName.EMPLOYEE);val unit=asset()
        val old=assign(admin,unit,user);request("POST","/api/v1/assignments/${json(old)["id"]}/return",returned(),admin);assign(admin,unit,user)
        assertThat(items(request("GET","/api/v1/reports/ASSIGNMENTS?status=RETURNED&userId=${user.id}",actor=admin))).hasSize(1)
        assertThat(items(request("GET","/api/v1/reports/ASSETS?userId=${user.id}",actor=admin))).hasSize(1)
        assertThat(items(request("GET","/api/v1/map/users/${user.id}/assets",actor=admin))).hasSize(1)
    }

    @Test
    fun `report dates include full UTC final day and literal searches do not expand results`() {
        val admin=fixture(RoleName.ADMIN);val unit=asset()
        jdbc.update("update trackit.assets set created_at='2026-01-10T23:59:59Z' where id=?",unit)
        assertThat(items(request("GET","/api/v1/reports/ASSETS?from=2026-01-10&to=2026-01-10",actor=admin))).hasSize(1)
        assertThat(items(request("GET","/api/v1/reports/ASSETS?from=2026-01-11&to=2026-01-11",actor=admin))).isEmpty()
        assertThat(items(request("GET","/api/v1/reports/ASSETS?q=%25_",actor=admin))).isEmpty()
        assertThat(items(request("GET","/api/v1/reports/ASSETS?q=Test",actor=admin))).hasSize(1)
    }

    @ParameterizedTest
    @ValueSource(strings=["ASSETS?status=RETURNED","USERS?categoryId=00000000-0000-0000-0000-000000000000","REQUESTS?size=101","ASSETS?from=2026-02-02&to=2026-01-01","ASSETS?to=bad","ASSETS?status=%27OR1=1","ASSETS?from=%2B999999999-01-01"])
    fun `invalid report filters are rejected with sanitized errors`(path:String) {
        val admin=fixture(RoleName.ADMIN)
        val response=request("GET","/api/v1/reports/$path",actor=admin)
        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).doesNotContain("select ","org.springframework")
    }

    @ParameterizedTest
    @ValueSource(strings=["/map/records","/map/summary","/map/locations","/reports/ASSETS","/dashboard"])
    fun `read models require authentication and exclude employees`(path:String) {
        val employee=fixture(RoleName.EMPLOYEE)
        assertThat(request("GET","/api/v1$path").statusCode()).isEqualTo(401)
        assertThat(request("GET","/api/v1$path",actor=employee).statusCode()).isEqualTo(403)
    }

    @Test
    fun `dashboard metrics use actual records reservations and scoped request counts`() {
        val admin=fixture(RoleName.ADMIN);val hr=fixture(RoleName.HR);val manager=fixture(RoleName.MANAGER);val user=fixture(RoleName.EMPLOYEE)
        jdbc.update("update trackit.users set manager_id=? where id=?",manager.id,user.id)
        val site=location();val assigned=asset(site=site);val reserved=asset(site=site);asset(site=site)
        assign(admin,assigned,user);create(admin,user,site,listOf(reserved));supportRequest(user);supportRequest(hr)
        val global=json(request("GET","/api/v1/dashboard",actor=admin))
        val metrics=global["metrics"] as Map<*,*>
        val assets=metrics["assets"] as Map<*,*>
        assertThat(assets["total"]).isEqualTo(3)
        assertThat(assets["assigned"]).isEqualTo(1)
        assertThat(assets["reserved"]).isEqualTo(1)
        assertThat(assets["available"]).isEqualTo(1)
        val hrMetrics=json(request("GET","/api/v1/dashboard",actor=hr))["metrics"] as Map<*,*>
        assertThat((hrMetrics["requests"] as Map<*,*>)["total"]).isEqualTo(1)
        val team=json(request("GET","/api/v1/dashboard",actor=manager))
        assertThat(((team["metrics"] as Map<*,*>)["assets"] as Map<*,*>)["total"]).isEqualTo(1)
        assertThat((team["scopes"] as Map<*,*>)["assets"]).isEqualTo("DIRECT_TEAM")
        assertThat(global.keys.map { it.toString() }).doesNotContain("variation","direction")
    }

    @ParameterizedTest
    @ValueSource(strings=["ADMIN","IT_SUPPORT"])
    fun `exports honor filters quote embedded separators and neutralize formulas`(role:String) {
        val actor=fixture(RoleName.valueOf(role));val unit=asset()
        jdbc.update("update trackit.assets set name=? where id=?"," =HYPERLINK(\"test\")\n,Private",unit)
        val response=request("GET","/api/v1/reports/ASSETS/export?status=ACTIVE",actor=actor)
        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.headers().firstValue("content-type").orElse("")).contains("text/csv")
        assertThat(response.headers().firstValue("cache-control").orElse("")).contains("no-store")
        assertThat(response.headers().firstValue("content-disposition").orElse("")).contains("attachment; filename=\"track-it-assets-")
        assertThat(response.body()).startsWith("\uFEFF").contains("\"' =HYPERLINK(\"\"test\"\")\n,Private\"")
        assertThat(request("GET","/api/v1/reports/ASSETS/export?status=LOST",actor=actor).statusCode()).isEqualTo(404)
        assertThat(request("GET","/api/v1/reports/USERS/export",actor=actor).statusCode()).isEqualTo(400)
    }

    @ParameterizedTest
    @ValueSource(strings=["=1+1"," +SUM(A1)","-1+2","@SUM(A1)","\t=1","\rhello","\uFEFF=1"])
    fun `CSV escapes formulas including whitespace prefixes`(value:String) {
        assertThat(reportService.csv(value)).startsWith("\"'")
    }

    @Test
    fun `oversized exports fail before returning any partial CSV`() {
        val admin=fixture(RoleName.ADMIN);val unit=asset()
        val category=jdbc.queryForObject("select category_id from trackit.assets where id=?",UUID::class.java,unit)
        val location=jdbc.queryForObject("select location_id from trackit.assets where id=?",UUID::class.java,unit)
        jdbc.update("insert into trackit.assets(id,asset_tag,name,model,status,condition,category_id,location_id,created_at,updated_at) select gen_random_uuid(),?||n::text,'Test bulk','Test','ACTIVE','GOOD',?,?,now(),now() from generate_series(1,10000) n", "bulk-${UUID.randomUUID()}-",category,location)
        val response=request("GET","/api/v1/reports/ASSETS/export",actor=admin)
        assertThat(response.statusCode()).isEqualTo(413)
        assertThat(json(response)["code"]).isEqualTo("EXPORT_TOO_LARGE")
        assertThat(response.headers().firstValue("content-disposition")).isEmpty()
    }

    @Test
    fun `empty manager dashboard contains zero metrics and empty distributions`() {
        val manager=fixture(RoleName.MANAGER)
        val result=request("GET","/api/v1/dashboard",actor=manager)
        assertThat(result.statusCode()).isEqualTo(200)
        val body=json(result)
        (body["metrics"] as Map<*,*>).values.forEach { group -> (group as Map<*,*>).values.forEach { assertThat((it as Number).toLong()).isZero() } }
        (body["distributions"] as Map<*,*>).values.forEach { assertThat(it as List<*>).isEmpty() }
    }

    @Test
    fun `existing tokens lose analytics privileges immediately after role demotion`() {
        val admin=fixture(RoleName.ADMIN);val manager=fixture(RoleName.MANAGER)
        assertThat(request("GET","/api/v1/dashboard",actor=manager).statusCode()).isEqualTo(200)
        assertThat(request("PUT","/api/v1/users/${manager.id}/role",mapOf("role" to "EMPLOYEE"),admin).statusCode()).isEqualTo(200)
        listOf("/map/records","/reports/USERS","/dashboard").forEach { assertThat(request("GET","/api/v1$it",actor=manager).statusCode()).isEqualTo(403) }
    }

    @ParameterizedTest
    @ValueSource(strings=["HR","MANAGER","EMPLOYEE"])
    fun `export does not inherit query access from other roles`(role:String) {
        val user=fixture(RoleName.valueOf(role))
        assertThat(request("GET","/api/v1/reports/ASSETS/export",actor=user).statusCode()).isEqualTo(403)
        assertThat(request("GET","/api/v1/reports/ASSIGNMENTS/export",actor=user).statusCode()).isEqualTo(403)
    }

    @Test
    fun `request reports use canonical types and closed requests are not counted as open`() {
        val admin=fixture(RoleName.ADMIN);val user=fixture(RoleName.EMPLOYEE)
        val created=request("POST","/api/v1/requests",mapOf("type" to "ACCESS_REQUEST","title" to "Test access","description" to "Test"),user)
        assertThat(created.statusCode()).isEqualTo(201)
        val id=json(created)["id"]
        listOf("IN_PROGRESS","RESOLVED","CLOSED").forEach { assertThat(request("PUT","/api/v1/requests/$id/status",mapOf("status" to it),admin).statusCode()).isEqualTo(200) }
        val row=items(request("GET","/api/v1/reports/REQUESTS?status=CLOSED",actor=admin)).single()
        assertThat(row["type"]).isEqualTo("ACCESS_REQUEST")
        val metrics=json(request("GET","/api/v1/dashboard",actor=admin))["metrics"] as Map<*,*>
        assertThat((metrics["requests"] as Map<*,*>)["open"]).isEqualTo(0)
    }

    private fun supportRequest(user:Person) {
        assertThat(request("POST","/api/v1/requests",mapOf("type" to "SUPPORT","title" to "Test request","description" to "Test"),user).statusCode()).isEqualTo(201)
    }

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
