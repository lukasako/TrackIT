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
    properties = ["spring.application.name=trackit-notification-tests"])
class NotificationIntegrationTest {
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



    @ParameterizedTest
    @EnumSource(RoleName::class)
    fun `every role reads only personal notifications and manages its own read state`(role:RoleName) {
        val user=fixture(role)
        val other=fixture(RoleName.EMPLOYEE)
        val id=notify(user)
        val otherId=notify(other)
        assertThat(items(request("GET","/api/v1/me/notifications",actor=user)).single()["id"]).isEqualTo(id.toString())
        assertThat(json(request("GET","/api/v1/me/notifications/unread-count",actor=user))["count"]).isEqualTo(1)
        assertThat(request("GET","/api/v1/me/notifications/$otherId",actor=user).statusCode()).isEqualTo(404)
        assertThat(request("PUT","/api/v1/me/notifications/$otherId/read",mapOf("read" to true),user).statusCode()).isEqualTo(404)
        val marked=json(request("PUT","/api/v1/me/notifications/$id/read",mapOf("read" to true),user))
        assertThat(marked["readAt"]).isNotNull()
        assertThat(json(request("PUT","/api/v1/me/notifications/$id/read",mapOf("read" to true),user))["readAt"]).isEqualTo(marked["readAt"])
        assertThat(items(request("GET","/api/v1/me/notifications?filter=UNREAD",actor=user))).isEmpty()
        assertThat(items(request("GET","/api/v1/me/notifications?filter=READ&type=SYSTEM&q=Test",actor=user))).hasSize(1)
        assertThat(json(request("PUT","/api/v1/me/notifications/$id/read",mapOf("read" to false),user))["readAt"]).isNull()
        assertThat(json(request("POST","/api/v1/me/notifications/read-all",actor=user))["count"]).isEqualTo(1)
        assertThat(json(request("POST","/api/v1/me/notifications/read-all",actor=user))["count"]).isEqualTo(0)
        assertThat(json(request("GET","/api/v1/me/notifications/$otherId",actor=other))["readAt"]).isNull()
    }

    @ParameterizedTest
    @ValueSource(strings=["size=101","page=-1","filter=bad","type=bad"])
    fun `notification queries and strict ownership reject invalid inputs`(query:String) {
        val user=fixture(RoleName.EMPLOYEE)
        assertThat(request("GET","/api/v1/me/notifications?$query",actor=user).statusCode()).isEqualTo(400)
        assertThat(request("GET","/api/v1/me/notifications").statusCode()).isEqualTo(401)
        assertThat(request("POST","/api/v1/me/notifications",mapOf("userId" to user.id),user).statusCode()).isEqualTo(405)
    }

    @Test
    fun `domain assignments and shipment receipts commit notifications and failures leave none`() {
        val admin=fixture(RoleName.ADMIN);val user=fixture(RoleName.EMPLOYEE);val site=location()
        val unit=asset(site=site)
        val shipment=create(admin,user,site,listOf(unit))
        assertThat(items(request("GET","/api/v1/me/notifications?type=SHIPMENT",actor=user))).hasSize(1)
        ready(admin,shipment["id"])
        val before=count("notifications","user_id",user.id)
        jdbc.update("update trackit.assets set status='LOST' where id=?",unit)
        assertThat(receive(admin,shipment["id"],rows(shipment)).statusCode()).isEqualTo(409)
        assertThat(count("notifications","user_id",user.id)).isEqualTo(before)
        jdbc.update("update trackit.assets set status='ACTIVE' where id=?",unit)
        assertThat(receive(admin,shipment["id"],rows(shipment)).statusCode()).isEqualTo(201)
        assertThat(items(request("GET","/api/v1/me/notifications?type=ASSET",actor=user))).hasSize(1)
        assertThat(count("notifications","user_id",user.id)).isEqualTo(before+2)
    }

    @Test
    fun `request notifications respect manager review and avoid inactive or unrelated users`() {
        val admin=fixture(RoleName.ADMIN);val support=fixture(RoleName.IT_SUPPORT)
        val manager=fixture(RoleName.MANAGER);val user=fixture(RoleName.EMPLOYEE);val outsider=fixture(RoleName.HR)
        jdbc.update("update trackit.users set manager_id=? where id=?",manager.id,user.id)
        val unit=asset();val category=jdbc.queryForObject("select category_id from trackit.assets where id=?",UUID::class.java,unit)
        val created=request("POST","/api/v1/requests",mapOf("type" to "NEW_ASSET","title" to "Private title","description" to "Private description","requestedItems" to listOf(mapOf("categoryId" to category,"description" to "Private detail","quantity" to 1))),user)
        assertThat(created.statusCode()).isEqualTo(201)
        assertThat(count("notifications","user_id",manager.id)).isEqualTo(1)
        assertThat(count("notifications","user_id",admin.id)).isZero()
        assertThat(count("notifications","user_id",outsider.id)).isZero()
        assertThat(request("POST","/api/v1/requests/${json(created)["id"]}/decision",mapOf("approved" to true),manager).statusCode()).isEqualTo(200)
        assertThat(count("notifications","user_id",admin.id)).isEqualTo(1)
        assertThat(count("notifications","user_id",support.id)).isEqualTo(1)
        assertThat(items(request("GET","/api/v1/me/notifications",actor=user))).hasSize(1)
        assertThat(request("GET","/api/v1/me/notifications",actor=user).body()).doesNotContain("Private title","Private description","Private detail")
    }

    @Test
    fun `stock counts only available unreserved assets and alert episodes deduplicate and resolve`() {
        val admin=fixture(RoleName.ADMIN);val user=fixture(RoleName.EMPLOYEE);val site=location();val unit=asset(site=site)
        val category=jdbc.queryForObject("select category_id from trackit.assets where id=?",UUID::class.java,unit)
        alerts.evaluate()
        assertThat(activeAlerts("LOW_STOCK",category!!)).isZero()
        val shipment=create(admin,user,site,listOf(unit))
        alerts.evaluate();alerts.evaluate()
        val id=alertId("LOW_STOCK",category)
        assertThat(activeAlerts("LOW_STOCK",category)).isEqualTo(1)
        assertThat(count("notifications","user_id",admin.id)).isEqualTo(1)
        assertThat(request("PUT","/api/v1/alerts/$id/acknowledgement",mapOf("acknowledged" to true),admin).statusCode()).isEqualTo(200)
        state(admin,shipment["id"],"CANCELLED")
        alerts.evaluate()
        assertThat(activeAlerts("LOW_STOCK",category)).isZero()
        assertThat(json(request("GET","/api/v1/alerts/$id",actor=admin))["resolvedAt"]).isNotNull()
        val next=create(admin,user,site,listOf(unit));alerts.evaluate()
        assertThat(alertId("LOW_STOCK",category)).isNotEqualTo(id)
        assertThat(json(request("GET","/api/v1/alerts/${alertId("LOW_STOCK",category)}",actor=admin))["acknowledgedAt"]).isNull()
        assertThat(next["status"]).isEqualTo("PENDING")
    }

    @Test
    fun `renewal scheduling preserves completion history and uses thirty day warning`() {
        val admin=fixture(RoleName.ADMIN);val unit=asset();val today=java.time.LocalDate.now(java.time.ZoneOffset.UTC)
        val first=request("POST","/api/v1/assets/$unit/renewals",mapOf("dueDate" to today.plusDays(31)),admin)
        assertThat(first.statusCode()).isEqualTo(201)
        alerts.evaluate();assertThat(activeAlerts("RENEWAL_DUE",unit)).isZero()
        val id=json(first)["id"]
        assertThat(request("PUT","/api/v1/assets/$unit/renewals/$id",mapOf("dueDate" to today.plusDays(30)),admin).statusCode()).isEqualTo(200)
        alerts.evaluate();assertThat(activeAlerts("RENEWAL_DUE",unit)).isEqualTo(1)
        assertThat(request("POST","/api/v1/assets/$unit/renewals",mapOf("dueDate" to today),admin).statusCode()).isEqualTo(409)
        assertThat(request("POST","/api/v1/assets/$unit/renewals/$id/complete",actor=admin).statusCode()).isEqualTo(200)
        val count=count("audit_logs","user_id",admin.id)
        assertThat(request("POST","/api/v1/assets/$unit/renewals/$id/complete",actor=admin).statusCode()).isEqualTo(200)
        assertThat(count("audit_logs","user_id",admin.id)).isEqualTo(count)
        alerts.evaluate();assertThat(activeAlerts("RENEWAL_DUE",unit)).isZero()
        assertThat(request("POST","/api/v1/assets/$unit/renewals",mapOf("dueDate" to today.plusDays(365)),admin).statusCode()).isEqualTo(201)
        assertThat(items(request("GET","/api/v1/assets/$unit/renewals",actor=admin))).hasSize(2)
    }

    @Test
    fun `alert ownership acknowledgements and request confidentiality follow resource permissions`() {
        val admin=fixture(RoleName.ADMIN);val hr=fixture(RoleName.HR);val manager=fixture(RoleName.MANAGER)
        val employee=fixture(RoleName.EMPLOYEE);val other=fixture(RoleName.MANAGER)
        jdbc.update("update trackit.users set manager_id=? where id=?",manager.id,employee.id)
        val unit=asset();assign(admin,unit,employee)
        jdbc.update("update trackit.assets set status='LOST' where id=?",unit)
        val created=request("POST","/api/v1/requests",mapOf("type" to "SUPPORT","title" to "Test","description" to "Private","priority" to "URGENT"),employee)
        assertThat(created.statusCode()).isEqualTo(201)
        alerts.evaluate()
        val id=alertId("ASSET_LOST",unit)
        assertThat(request("GET","/api/v1/alerts/$id",actor=manager).statusCode()).isEqualTo(200)
        assertThat(request("GET","/api/v1/alerts/$id",actor=other).statusCode()).isEqualTo(404)
        assertThat(request("GET","/api/v1/alerts",actor=employee).statusCode()).isEqualTo(403)
        val requestAlert=alertId("REQUEST_PRIORITY",UUID.fromString(json(created)["id"] as String))
        assertThat(request("GET","/api/v1/alerts/$requestAlert",actor=hr).statusCode()).isEqualTo(404)
        assertThat(request("GET","/api/v1/alerts/$requestAlert",actor=manager).statusCode()).isEqualTo(200)
        request("PUT","/api/v1/alerts/$id/acknowledgement",mapOf("acknowledged" to true),admin)
        assertThat(json(request("GET","/api/v1/alerts/$id",actor=hr))["acknowledgedAt"]).isNull()
        assertThat(json(request("GET","/api/v1/alerts/$id",actor=admin))["acknowledgedAt"]).isNotNull()
    }

    @Test
    fun `partial shipments remain overdue until all units arrive`() {
        val admin=fixture(RoleName.ADMIN);val user=fixture(RoleName.EMPLOYEE);val site=location()
        val shipment=create(admin,user,site,listOf(asset(site=site),asset(site=site)))
        val id=UUID.fromString(shipment["id"] as String)
        jdbc.update("update trackit.shipments set expected_delivery_date=current_date-1 where id=?",id)
        ready(admin,id)
        assertThat(receive(admin,id,listOf(rows(shipment)[0])).statusCode()).isEqualTo(201)
        alerts.evaluate();assertThat(activeAlerts("SHIPMENT_OVERDUE",id)).isEqualTo(1)
        assertThat(receive(admin,id,listOf(rows(shipment)[1])).statusCode()).isEqualTo(201)
        alerts.evaluate();assertThat(activeAlerts("SHIPMENT_OVERDUE",id)).isZero()
    }

    @Test
    fun `device registration encrypts tokens is idempotent and limits operations to owning mobile session`() {
        val user=fixture(RoleName.EMPLOYEE);val other=fixture(RoleName.EMPLOYEE)
        val installation=UUID.randomUUID();val raw="test-native-token-${UUID.randomUUID()}"
        val first=register(user,installation,raw)
        assertThat(first.statusCode()).isEqualTo(200)
        assertThat(first.body()).doesNotContain(raw,"tokenCiphertext","tokenHash")
        val id=UUID.fromString(json(first)["id"] as String)
        val encrypted=jdbc.queryForObject("select token_ciphertext from trackit.device_tokens where id=?",String::class.java,id)
        assertThat(encrypted).doesNotContain(raw)
        assertThat(cipher.decrypt(encrypted!!)).isEqualTo(raw)
        val revision=jdbc.queryForObject("select revision from trackit.device_tokens where id=?",UUID::class.java,id)
        assertThat(register(user,installation,raw).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select revision from trackit.device_tokens where id=?",UUID::class.java,id)).isEqualTo(revision)
        assertThat(register(other,installation,raw).statusCode()).isEqualTo(409)
        assertThat(request("DELETE","/api/v1/me/devices/$id",actor=other).statusCode()).isEqualTo(404)
        val web=fixture(RoleName.EMPLOYEE)
        val login=request("POST","/api/v1/auth/login",mapOf("email" to web.email,"password" to web.password,"clientType" to "WEB"),headers=mapOf("Origin" to "http://localhost:5173","X-Trackit-CSRF" to "1"))
        assertThat(login.statusCode()).isEqualTo(200)
        tokens[web.id]=json(login)["accessToken"] as String
        assertThat(register(web,UUID.randomUUID(),"test-native-token-${UUID.randomUUID()}").statusCode()).isEqualTo(403)
        assertThat(request("DELETE","/api/v1/me/devices/$id",actor=user).statusCode()).isEqualTo(204)
    }

    @Test
    fun `rotation cancels old deliveries and revoked sessions cannot receive or be stolen`() {
        val user=fixture(RoleName.EMPLOYEE);val next=fixture(RoleName.EMPLOYEE)
        val installation=UUID.randomUUID();val raw="test-native-token-${UUID.randomUUID()}"
        val id=UUID.fromString(json(register(user,installation,raw))["id"] as String)
        emit(user)
        assertThat(count("push_deliveries","device_id",id)).isEqualTo(1)
        register(user,installation,"test-native-token-${UUID.randomUUID()}")
        assertThat(jdbc.queryForObject("select status from trackit.push_deliveries where device_id=?",String::class.java,id)).isEqualTo("CANCELLED")
        emit(user)
        jdbc.update("update trackit.auth_sessions set revoked_at=now() where user_id=?",user.id)
        assertThat(queue.claim()).isNull()
        assertThat(register(next,installation,raw).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select user_id from trackit.device_tokens where id=?",UUID::class.java,id)).isEqualTo(next.id)
        assertThat(queue.claim()).isNull()
    }

    @ParameterizedTest
    @ValueSource(strings=["SENT","RETRY","INVALID_TOKEN","PERMANENT_FAILURE"])
    fun `push queue records outcomes retries and token invalidation without losing notifications`(result:String) {
        val user=fixture(RoleName.EMPLOYEE)
        val id=UUID.fromString(json(register(user,UUID.randomUUID(),"test-native-token-${UUID.randomUUID()}"))["id"] as String)
        emit(user)
        val claim=queue.claim()!!
        assertThat(claim.attempts).isEqualTo(1)
        assertThat(queue.claim()).isNull()
        queue.finish(claim,PushOutcome(PushResult.valueOf(result),if(result=="SENT") null else "TEST_FAILURE"))
        val state=jdbc.queryForObject("select status from trackit.push_deliveries where id=?",String::class.java,claim.id)
        assertThat(state).isEqualTo(when(result) { "SENT" -> "SENT";"RETRY" -> "PENDING";else -> "FAILED" })
        assertThat(count("notifications","user_id",user.id)).isEqualTo(1)
        if(result=="RETRY") {
            assertThat(queue.claim()).isNull()
            jdbc.update("update trackit.push_deliveries set next_attempt_at=now()-interval '1 second' where id=?",claim.id)
            val retry=queue.claim()!!;assertThat(retry.attempts).isEqualTo(2)
            queue.finish(claim,PushOutcome(PushResult.SENT))
            assertThat(jdbc.queryForObject("select status from trackit.push_deliveries where id=?",String::class.java,claim.id)).isEqualTo("SENDING")
            queue.finish(retry,PushOutcome(PushResult.SENT))
        }
        if(result=="INVALID_TOKEN") assertThat(jdbc.queryForObject("select enabled from trackit.device_tokens where id=?",Boolean::class.java,id)).isFalse()
    }

    @Test
    fun `expired worker leases recover and exhausted retries stop permanently`() {
        val user=fixture(RoleName.EMPLOYEE)
        register(user,UUID.randomUUID(),"test-native-token-${UUID.randomUUID()}");emit(user)
        val old=queue.claim()!!
        jdbc.update("update trackit.push_deliveries set locked_until=now()-interval '1 second' where id=?",old.id)
        val next=queue.claim()!!
        assertThat(next.leaseId).isNotEqualTo(old.leaseId)
        assertThat(next.attempts).isEqualTo(2)
        jdbc.update("update trackit.push_deliveries set attempts=8,locked_until=now()-interval '1 second' where id=?",next.id)
        assertThat(queue.claim()).isNull()
        assertThat(jdbc.queryForObject("select status from trackit.push_deliveries where id=?",String::class.java,next.id)).isEqualTo("FAILED")
    }

    @ParameterizedTest
    @ValueSource(strings=["HR","MANAGER","EMPLOYEE"])
    fun `nonoperators cannot configure stock or renewals`(role:String) {
        val user=fixture(RoleName.valueOf(role));val unit=asset()
        val category=jdbc.queryForObject("select category_id from trackit.assets where id=?",UUID::class.java,unit)
        assertThat(request("PUT","/api/v1/asset-categories/$category/minimum-stock",mapOf("minimumStock" to 2),user).statusCode()).isEqualTo(403)
        assertThat(request("POST","/api/v1/assets/$unit/renewals",mapOf("dueDate" to "2027-01-01"),user).statusCode()).isEqualTo(403)
    }

    @Test
    fun `stock threshold validates ranges and preserved category edits retain the configured minimum`() {
        val admin=fixture(RoleName.ADMIN);val unit=asset()
        val category=jdbc.queryForObject("select category_id from trackit.assets where id=?",UUID::class.java,unit)
        listOf(-1,100001).forEach { assertThat(request("PUT","/api/v1/asset-categories/$category/minimum-stock",mapOf("minimumStock" to it),admin).statusCode()).isEqualTo(400) }
        assertThat(request("PUT","/api/v1/asset-categories/$category/minimum-stock",mapOf("minimumStock" to 1),admin).statusCode()).isEqualTo(200)
        alerts.evaluate();assertThat(activeAlerts("LOW_STOCK",category!!)).isEqualTo(1)
        assertThat(json(request("GET","/api/v1/asset-categories/$category",actor=admin))["minimumStock"]).isEqualTo(1)
    }

    @Test
    fun `push worker is opt in and sends only a protected token and notification reference`() {
        val user=fixture(RoleName.EMPLOYEE)
        val raw="test-native-token-${UUID.randomUUID()}"
        register(user,UUID.randomUUID(),raw);emit(user)
        val sent=mutableListOf<Pair<String,UUID>>()
        val sender=object:PushSender { override fun send(token:String,notificationId:UUID):PushOutcome { sent.add(token to notificationId);return PushOutcome(PushResult.SENT) } }
        NotificationJobs(alerts,queue,cipher,sender,false,false).deliverPush()
        assertThat(sent).isEmpty()
        NotificationJobs(alerts,queue,cipher,sender,false,true).deliverPush()
        assertThat(sent.single().first).isEqualTo(raw)
        assertThat(jdbc.queryForObject("select status from trackit.push_deliveries where notification_id=?",String::class.java,sent.single().second)).isEqualTo("SENT")
        NotificationJobs(alerts,queue,cipher,sender,false,true).deliverPush()
        assertThat(sent).hasSize(1)
    }

    @Test
    fun `expired offboarding with open assignments raises and resolves recovery alert`() {
        val admin=fixture(RoleName.ADMIN);val user=fixture(RoleName.EMPLOYEE);val unit=asset()
        val assignment=assign(admin,unit,user);assertThat(assignment.statusCode()).isEqualTo(201)
        val process=request("POST","/api/v1/employee-lifecycles",mapOf("userId" to user.id,"type" to "OFFBOARDING","startDate" to "2026-01-01","targetDate" to "2026-01-10"),admin)
        assertThat(process.statusCode()).isEqualTo(201)
        val id=UUID.fromString(json(process)["id"] as String)
        alerts.evaluate();assertThat(activeAlerts("OFFBOARDING_RETURN_OVERDUE",id)).isEqualTo(1)
        assertThat(request("POST","/api/v1/assignments/${json(assignment)["id"]}/return",returned(),admin).statusCode()).isEqualTo(200)
        alerts.evaluate();assertThat(activeAlerts("OFFBOARDING_RETURN_OVERDUE",id)).isZero()
    }

    @Test
    fun `failed transactions persist neither notifications nor delivery jobs`() {
        val user=fixture(RoleName.EMPLOYEE)
        register(user,UUID.randomUUID(),"test-native-token-${UUID.randomUUID()}")
        val transaction=TransactionTemplate(transactionManager)
        org.assertj.core.api.Assertions.assertThatThrownBy {
            transaction.executeWithoutResult {
                events.emit(user.id,"SYSTEM","Test","Test","ASSET",UUID.randomUUID(),"TEST")
                error("Simulated rollback")
            }
        }.isInstanceOf(IllegalStateException::class.java)
        assertThat(count("notifications","user_id",user.id)).isZero()
        assertThat(jdbc.queryForObject("select count(*) from trackit.push_deliveries p join trackit.device_tokens d on d.id=p.device_id where d.user_id=?",Long::class.java,user.id)).isZero()
    }

    @ParameterizedTest
    @ValueSource(strings=["INACTIVE","REVOKED","EXPIRED","DISABLED"])
    fun `push eligibility is rechecked after claiming a delivery`(scenario:String) {
        val user=fixture(RoleName.EMPLOYEE)
        val id=UUID.fromString(json(register(user,UUID.randomUUID(),"test-native-token-${UUID.randomUUID()}"))["id"] as String)
        emit(user);val claim=queue.claim()!!
        when(scenario) {
            "INACTIVE" -> jdbc.update("update trackit.users set status='INACTIVE' where id=?",user.id)
            "REVOKED" -> jdbc.update("update trackit.auth_sessions set revoked_at=now() where user_id=?",user.id)
            "EXPIRED" -> jdbc.update("update trackit.auth_sessions set expires_at=created_at+interval '1 microsecond' where user_id=?",user.id)
            else -> jdbc.update("update trackit.device_tokens set enabled=false where id=?",id)
        }
        assertThat(queue.eligible(claim.id)).isFalse()
        queue.finish(claim,PushOutcome(PushResult.SENT))
        assertThat(jdbc.queryForObject("select status from trackit.push_deliveries where id=?",String::class.java,claim.id)).isEqualTo("CANCELLED")
    }

    @Test
    fun `stock settings survive category edits and deactivation resolves the alert`() {
        val admin=fixture(RoleName.ADMIN);val unit=asset()
        val category=jdbc.queryForObject("select category_id from trackit.assets where id=?",UUID::class.java,unit)!!
        assertThat(request("PUT","/api/v1/asset-categories/$category/minimum-stock",mapOf("minimumStock" to 1),admin).statusCode()).isEqualTo(200)
        assertThat(request("PUT","/api/v1/asset-categories/$category",mapOf("name" to "Updated category"),admin).statusCode()).isEqualTo(200)
        assertThat(json(request("GET","/api/v1/asset-categories/$category",actor=admin))["minimumStock"]).isEqualTo(1)
        alerts.evaluate();assertThat(activeAlerts("LOW_STOCK",category)).isEqualTo(1)
        assertThat(request("PUT","/api/v1/asset-categories/$category/status",mapOf("active" to false),admin).statusCode()).isEqualTo(200)
        alerts.evaluate();assertThat(activeAlerts("LOW_STOCK",category)).isZero()
    }

    @Test
    fun `concurrent mark all does not duplicate counts or affect another user`() {
        val user=fixture(RoleName.EMPLOYEE);val other=fixture(RoleName.EMPLOYEE)
        repeat(5) { notify(user) };notify(other);token(user)
        val results=concurrently(List(2) { { request("POST","/api/v1/me/notifications/read-all",actor=user) } })
        assertThat(results.map { it.statusCode() }).containsOnly(200)
        assertThat(results.sumOf { (json(it)["count"] as Number).toLong() }).isEqualTo(5)
        assertThat(json(request("GET","/api/v1/me/notifications/unread-count",actor=other))["count"]).isEqualTo(1)
    }

    @Test
    fun `provider failure keeps notification and schedules retry`() {
        val user=fixture(RoleName.EMPLOYEE)
        register(user,UUID.randomUUID(),"test-native-token-${UUID.randomUUID()}");emit(user)
        val sender=object:PushSender { override fun send(token:String,notificationId:UUID):PushOutcome { error("Simulated transport failure") } }
        NotificationJobs(alerts,queue,cipher,sender,false,true).deliverPush()
        assertThat(count("notifications","user_id",user.id)).isEqualTo(1)
        assertThat(jdbc.queryForObject("select p.status from trackit.push_deliveries p join trackit.notifications n on n.id=p.notification_id where n.user_id=?",String::class.java,user.id)).isEqualTo("PENDING")
    }

    private fun notify(user:Person):UUID {
        val id=UUID.randomUUID()
        jdbc.update("insert into trackit.notifications(id,user_id,title,message,type,created_at) values (?,?,'Test title','Test message','SYSTEM',now())",id,user.id)
        return id
    }
    private fun emit(user:Person) { TransactionTemplate(transactionManager).executeWithoutResult { events.emit(user.id,"SYSTEM","Test title","Test message","ASSET",UUID.randomUUID(),"TEST") } }
    private fun register(user:Person,installation:UUID,token:String)=request("PUT","/api/v1/me/devices/$installation",mapOf("platform" to "ANDROID","token" to token),user)
    private fun count(table:String,column:String,id:UUID)=requireNotNull(jdbc.queryForObject("select count(*) from trackit.$table where $column=?",Long::class.java,id))
    private fun activeAlerts(kind:String,resource:UUID)=requireNotNull(jdbc.queryForObject("select count(*) from trackit.alerts where kind=? and resource_id=? and resolved_at is null",Long::class.java,kind,resource))
    private fun alertId(kind:String,resource:UUID)=requireNotNull(jdbc.queryForObject("select id from trackit.alerts where kind=? and resource_id=? and resolved_at is null",UUID::class.java,kind,resource))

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
