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
    properties = ["spring.application.name=trackit-shipment-tests"])
class ShipmentIntegrationTest {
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
    @ValueSource(strings = ["SHIPMENT", "OFFICE_PICKUP"])
    fun `partial outbound receipts assign only confirmed assets and preserve history`(method: String) {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val site = location()
        val units = listOf(asset(site = site), asset(site = site))
        val shipment = create(admin, employee, site, units, method)
        val id = shipment["id"]
        ready(admin, id, method)
        val rows = rows(shipment)
        val first = receive(admin, id, listOf(rows[0]))
        assertThat(first.statusCode()).isEqualTo(201)
        assertThat(json(first)["recordedByUserId"]).isEqualTo(admin.id.toString())
        assertThat(activeCount(UUID.fromString(rows[0]["assetId"] as String))).isEqualTo(1)
        assertThat(activeCount(UUID.fromString(rows[1]["assetId"] as String))).isZero()
        val partial = detail(admin, id)
        assertThat(partial["status"]).isEqualTo("PARTIALLY_DELIVERED")
        assertThat(partial["receivedAssetCount"]).isEqualTo(1)
        assertThat(partial["deliveredAt"]).isNull()
        assertThat(receive(admin, id, listOf(rows[0])).statusCode()).isEqualTo(409)
        assertThat(receive(admin, id, listOf(rows[1])).statusCode()).isEqualTo(201)
        val complete = detail(admin, id)
        assertThat(complete["status"]).isEqualTo("DELIVERED")
        assertThat(complete["deliveredAt"]).isNotNull()
        units.forEach { unit ->
            assertThat(activeCount(unit)).isEqualTo(1)
            assertThat(jdbc.queryForObject("select assigned_condition from trackit.asset_assignments where asset_id=?", String::class.java, unit)).isEqualTo("FAIR")
        }
        assertThat(items(request("GET", "/api/v1/me/shipments/$id/receipts", actor = employee))).hasSize(2)
        assertThat(items(request("GET", "/api/v1/shipments/$id/history", actor = admin)).last()["action"]).isEqualTo("SHIPMENT_RECEIVED")
        assertThat(request("PUT", "/api/v1/shipments/$id", mapOf("notes" to "late"), admin).statusCode()).isEqualTo(409)
    }

    @Test
    fun `return receipts close only received assignments even for inactive users and lost assets`() {
        val admin = fixture(RoleName.ADMIN)
        val employee = fixture(RoleName.EMPLOYEE)
        val site = location()
        val units = listOf(asset(site = site), asset(site = site))
        units.forEach { assertThat(assign(admin, it, employee).statusCode()).isEqualTo(201) }
        jdbc.update("update trackit.users set status='INACTIVE' where id=?", employee.id)
        jdbc.update("update trackit.assets set status='LOST' where id=?", units[0])
        val shipment = create(admin, employee, site, units, direction = "RETURN", purpose = "OFFBOARDING")
        ready(admin, shipment["id"])
        val rows = rows(shipment)
        assertThat(receive(admin, shipment["id"], listOf(rows[0])).statusCode()).isEqualTo(201)
        assertThat(activeCount(UUID.fromString(rows[0]["assetId"] as String))).isZero()
        assertThat(activeCount(UUID.fromString(rows[1]["assetId"] as String))).isEqualTo(1)
        assertThat(receive(admin, shipment["id"], listOf(rows[1])).statusCode()).isEqualTo(201)
        assertThat(jdbc.queryForObject("select status from trackit.assets where id=?", String::class.java, units[0])).isEqualTo("LOST")
        units.forEach { assertThat(jdbc.queryForObject("select location_id from trackit.assets where id=?", UUID::class.java, it)).isEqualTo(site) }
    }

    @Test
    fun `role and resource scopes protect detail receipts personal views and mutations`() {
        val admin = fixture(RoleName.ADMIN)
        val support = fixture(RoleName.IT_SUPPORT)
        val hr = fixture(RoleName.HR)
        val manager = fixture(RoleName.MANAGER)
        val employee = fixture(RoleName.EMPLOYEE)
        val outsider = fixture(RoleName.EMPLOYEE)
        jdbc.update("update trackit.users set manager_id=? where id=?", manager.id, employee.id)
        val site = location()
        val shipment = create(admin, employee, site, listOf(asset(site = site)))
        val id = shipment["id"]
        listOf(admin, support, hr, manager, employee).forEach {
            assertThat(request("GET", "/api/v1/shipments/$id", actor = it).statusCode()).isEqualTo(200)
        }
        assertThat(request("GET", "/api/v1/shipments/$id", actor = outsider).statusCode()).isEqualTo(404)
        assertThat(request("GET", "/api/v1/shipments/$id/receipts", actor = outsider).statusCode()).isEqualTo(404)
        assertThat(items(request("GET", "/api/v1/shipments?recipientId=${employee.id}&size=1", actor = manager))).hasSize(1)
        assertThat(items(request("GET", "/api/v1/shipments?recipientId=${employee.id}", actor = hr))).hasSize(1)
        assertThat(items(request("GET", "/api/v1/me/shipments", actor = hr))).isEmpty()
        assertThat(request("GET", "/api/v1/me/shipments/$id", actor = admin).statusCode()).isEqualTo(404)
        listOf(hr, manager, employee, outsider).forEach {
            assertThat(request("PUT", "/api/v1/shipments/$id/status", mapOf("status" to "APPROVED"), it).statusCode()).isEqualTo(403)
            assertThat(request("GET", "/api/v1/shipments/$id/history", actor = it).statusCode()).isEqualTo(403)
            assertThat(request("GET", "/api/v1/shipments/sites", actor = it).statusCode()).isEqualTo(403)
        }
        ready(support, id)
        assertThat(receive(employee, id, rows(shipment)).statusCode()).isEqualTo(403)
        assertThat(receive(support, id, rows(shipment)).statusCode()).isEqualTo(201)
        assertThat(request("GET", "/api/v1/shipments").statusCode()).isEqualTo(401)
    }

    @Test
    fun `reservations prevent competing logistics assignments and manual returns until cancellation`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val unit = asset(site = site)
        val shipment = create(admin, user, site, listOf(unit))
        assertThat(request("POST", "/api/v1/shipments", payload(user, site, listOf(unit)), admin).statusCode()).isEqualTo(409)
        assertThat(assign(admin, unit, user).statusCode()).isEqualTo(409)
        assertThat(state(admin, shipment["id"], "CANCELLED").statusCode()).isEqualTo(200)
        val assignment = assign(admin, unit, user)
        assertThat(assignment.statusCode()).isEqualTo(201)
        val back = create(admin, user, site, listOf(unit), direction = "RETURN", purpose = "OFFBOARDING")
        assertThat(request("POST", "/api/v1/assignments/${json(assignment)["id"]}/return", returned(), admin).statusCode()).isEqualTo(409)
        state(admin, back["id"], "CANCELLED")
        assertThat(request("POST", "/api/v1/assignments/${json(assignment)["id"]}/return", returned(), admin).statusCode()).isEqualTo(200)
    }

    @ParameterizedTest
    @ValueSource(strings = ["PENDING", "APPROVED", "PREPARING", "IN_TRANSIT", "DELIVERED"])
    fun `state machine refuses delivery without receipts and backwards transitions`(target: String) {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val shipment = create(admin, user, site, listOf(asset(site = site)))
        if (target == "PENDING" || target == "APPROVED" || target == "PREPARING") ready(admin, shipment["id"])
        assertThat(state(admin, shipment["id"], target).statusCode()).isEqualTo(409)
        assertThat(receive(admin, shipment["id"], emptyList()).statusCode()).isEqualTo(400)
    }

    @Test
    fun `pickup needs office but no home and shipping retains original registered home`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val unit = asset(site = site)
        val shipment = create(admin, user, site, listOf(unit))
        val original = shipment["destinationLocationId"]
        jdbc.update("update trackit.users set location_id=null where id=?", user.id)
        assertThat(detail(admin, shipment["id"])["destinationLocationId"]).isEqualTo(original)
        state(admin, shipment["id"], "CANCELLED")
        assertThat(request("POST", "/api/v1/shipments", payload(user, site, listOf(unit)), admin).statusCode()).isEqualTo(400)
        assertThat(create(admin, user, site, listOf(unit), method = "OFFICE_PICKUP")["originLocationId"]).isEqualTo(site.toString())
        val warehouse = location("WAREHOUSE")
        assertThat(request("POST", "/api/v1/shipments", payload(user, warehouse, listOf(asset(site = warehouse)), "OFFICE_PICKUP"), admin).statusCode()).isEqualTo(400)
    }

    @ParameterizedTest
    @ValueSource(strings = ["LOST", "INACTIVE", "ASSIGNED", "WRONG_SITE", "WRONG_RETURN"])
    fun `unavailable units cannot create shipments`(scenario: String) {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val unit = asset(if (scenario in listOf("LOST", "INACTIVE")) scenario else "ACTIVE", site)
        if (scenario == "ASSIGNED") assign(admin, unit, user)
        val input = payload(user, if (scenario == "WRONG_SITE") location() else site, listOf(unit)) +
            if (scenario == "WRONG_RETURN") mapOf("direction" to "RETURN", "purpose" to "OFFBOARDING") else emptyMap()
        assertThat(request("POST", "/api/v1/shipments", input, admin).statusCode()).isEqualTo(if (scenario == "WRONG_SITE") 400 else 409)
        assertThat(jdbc.queryForObject("select count(*) from trackit.shipments where created_by_user_id=?", Long::class.java, admin.id)).isZero()
    }

    @Test
    fun `receipt failure rolls back earlier movements receipts and trace records`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val units = listOf(asset(site = site), asset(site = site))
        val shipment = create(admin, user, site, units)
        ready(admin, shipment["id"])
        jdbc.update("update trackit.assets set status='LOST' where id=?", units.last())
        assertThat(receive(admin, shipment["id"], rows(shipment)).statusCode()).isEqualTo(409)
        units.forEach { assertThat(activeCount(it)).isZero() }
        assertThat(items(request("GET", "/api/v1/shipments/${shipment["id"]}/receipts", actor = admin))).isEmpty()
        assertThat(detail(admin, shipment["id"])["status"]).isEqualTo("IN_TRANSIT")
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where entity_type='ASSET' and user_id=?", Long::class.java, admin.id)).isZero()
    }

    @Test
    fun `invalid lines metadata dates filters and pickup tracking are rejected`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val unit = asset(site = site)
        val base = payload(user, site, listOf(unit))
        listOf(mapOf("assetIds" to listOf(unit, unit)), mapOf("assetIds" to listOf(null)), mapOf("code" to "fake"),
            mapOf("createdByUserId" to user.id), mapOf("destination" to "free text"), mapOf("notes" to "x".repeat(1001)),
            mapOf("direction" to "RETURN"), mapOf("expectedDeliveryDate" to "bad"),
            mapOf("deliveryMethod" to "OFFICE_PICKUP", "trackingNumber" to "carrier")).forEach {
            assertThat(request("POST", "/api/v1/shipments", base + it, admin).statusCode()).isEqualTo(400)
        }
        val shipment = create(admin, user, site, listOf(unit))
        ready(admin, shipment["id"])
        val invalid = listOf(mapOf("items" to listOf(mapOf("shipmentAssetId" to UUID.randomUUID(), "condition" to "GOOD"))),
            mapOf("items" to listOf(null)), mapOf("items" to emptyList<Any>()), mapOf("items" to rows(shipment).map { mapOf("shipmentAssetId" to it["id"], "condition" to "GOOD") }, "recordedByUserId" to user.id))
        invalid.forEach { assertThat(request("POST", "/api/v1/shipments/${shipment["id"]}/receipts", it, admin).statusCode()).isEqualTo(400) }
        listOf("size=101", "page=-1", "status=bad", "direction=bad", "recipientId=bad").forEach {
            assertThat(request("GET", "/api/v1/shipments?$it", actor = admin).statusCode()).isEqualTo(400)
        }
    }

    @Test
    fun `simultaneous receipts for different units both succeed and complete exactly once`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val units = listOf(asset(site = site), asset(site = site))
        val shipment = create(admin, user, site, units)
        ready(admin, shipment["id"])
        val responses = concurrently(rows(shipment).map { row -> { receive(admin, shipment["id"], listOf(row)) } })
        assertThat(responses.map { it.statusCode() }).containsOnly(201)
        assertThat(detail(admin, shipment["id"])["status"]).isEqualTo("DELIVERED")
        units.forEach { assertThat(activeCount(it)).isEqualTo(1) }
    }

    @Test
    fun `competing shipments and duplicate receipts produce one winner`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val unit = asset(site = site)
        token(admin)
        val responses = concurrently(List(2) { { request("POST", "/api/v1/shipments", payload(user, site, listOf(unit)), admin) } })
        assertThat(responses.map { it.statusCode() }).containsExactlyInAnyOrder(201, 409)
        val shipment = json(responses.first { it.statusCode() == 201 })
        ready(admin, shipment["id"])
        val receipts = concurrently(List(2) { { receive(admin, shipment["id"], rows(shipment)) } })
        assertThat(receipts.map { it.statusCode() }).containsExactlyInAnyOrder(201, 409)
        assertThat(activeCount(unit)).isEqualTo(1)
    }

    @Test
    fun `linked onboarding receives assignment links and cannot close or cancel pending logistics`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val process = request("POST", "/api/v1/employee-lifecycles", mapOf("userId" to user.id, "type" to "ONBOARDING", "startDate" to "2026-11-10", "targetDate" to "2026-11-20"), admin)
        assertThat(process.statusCode()).isEqualTo(201)
        val processId = json(process)["id"]
        val shipmentResponse = request("POST", "/api/v1/shipments", payload(user, site, listOf(asset(site = site))) + mapOf("purpose" to "ONBOARDING", "lifecycleId" to processId), admin)
        assertThat(shipmentResponse.statusCode()).isEqualTo(201)
        val shipment = json(shipmentResponse)
        assertThat(request("POST", "/api/v1/employee-lifecycles/$processId/cancel", actor = admin).statusCode()).isEqualTo(409)
        assertThat(items(request("GET", "/api/v1/employee-lifecycles/$processId/shipments", actor = admin))).hasSize(1)
        ready(admin, shipment["id"])
        assertThat(receive(admin, shipment["id"], rows(shipment)).statusCode()).isEqualTo(201)
        assertThat(jdbc.queryForObject("select count(*) from trackit.lifecycle_assignments where lifecycle_id=?", Long::class.java, UUID.fromString(processId as String))).isEqualTo(1)
    }

    @Test
    fun `approved requests can link logistics while pending requests and cancellations are blocked`() {
        val admin = fixture(RoleName.ADMIN)
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE)
        jdbc.update("update trackit.users set manager_id=? where id=?", manager.id, user.id)
        val site = location()
        val unit = asset(site = site)
        val category = jdbc.queryForObject("select category_id from trackit.assets where id=?", UUID::class.java, unit)
        val created = request("POST", "/api/v1/requests", mapOf("type" to "NEW_ASSET", "title" to "Equipment", "description" to "Test equipment", "requestedItems" to listOf(mapOf("categoryId" to category, "description" to "Test", "quantity" to 1))), user)
        assertThat(created.statusCode()).isEqualTo(201)
        val requestId = json(created)["id"]
        val input = payload(user, site, listOf(unit)) + ("requestId" to requestId)
        assertThat(request("POST", "/api/v1/shipments", input, admin).statusCode()).isEqualTo(409)
        assertThat(request("POST", "/api/v1/requests/$requestId/decision", mapOf("approved" to true), manager).statusCode()).isEqualTo(200)
        val shipment = request("POST", "/api/v1/shipments", input, admin)
        assertThat(shipment.statusCode()).isEqualTo(201)
        assertThat(request("POST", "/api/v1/requests/$requestId/cancel", actor = user).statusCode()).isEqualTo(409)
        state(admin, json(shipment)["id"], "CANCELLED")
        assertThat(request("POST", "/api/v1/requests/$requestId/cancel", actor = user).statusCode()).isEqualTo(200)
    }

    @Test
    fun `database rejects reserved direct movements and counterfeit delivery`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val unit = asset(site = site)
        val shipment = create(admin, user, site, listOf(unit))
        org.assertj.core.api.Assertions.assertThatThrownBy {
            jdbc.update("insert into trackit.asset_assignments (id,asset_id,user_id,assigned_by_user_id,assigned_at,assigned_condition,created_at) values (?,?,?,?,now(),'GOOD',now())", UUID.randomUUID(), unit, user.id, admin.id)
        }.hasRootCauseInstanceOf(java.sql.SQLException::class.java)
        ready(admin, shipment["id"])
        org.assertj.core.api.Assertions.assertThatThrownBy {
            jdbc.update("update trackit.shipments set status='DELIVERED',delivered_at=now() where id=?", UUID.fromString(shipment["id"] as String))
        }.hasRootCauseInstanceOf(java.sql.SQLException::class.java)
    }

    @Test
    fun `receipt composite foreign keys reject cross shipment units`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val first = create(admin, user, site, listOf(asset(site = site), asset(site = site)), method = "OFFICE_PICKUP")
        val second = create(admin, user, site, listOf(asset(site = site)), method = "OFFICE_PICKUP")
        ready(admin, first["id"], "OFFICE_PICKUP")
        ready(admin, second["id"], "OFFICE_PICKUP")
        val receipt = receive(admin, first["id"], listOf(rows(first)[0]))
        assertThat(receipt.statusCode()).isEqualTo(201)
        val failure = org.assertj.core.api.Assertions.catchThrowable {
            jdbc.update("insert into trackit.shipment_receipt_items (id,receipt_id,shipment_id,shipment_asset_id,condition) values (?,?,?,?,'GOOD')", UUID.randomUUID(), UUID.fromString(json(receipt)["id"] as String), UUID.fromString(second["id"] as String), UUID.fromString(rows(second)[0]["id"] as String))
        }
        assertThat(failure).isNotNull()
        var cause: Throwable = requireNotNull(failure)
        while (cause.cause != null) cause = requireNotNull(cause.cause)
        assertThat((cause as java.sql.SQLException).sqlState).isEqualTo("23503")
        assertThat(activeCount(UUID.fromString(rows(second)[0]["assetId"] as String))).isZero()
    }

    @Test
    fun `offboarding cannot finish while outbound shipment is pending even without linked process`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val shipment = create(admin, user, site, listOf(asset(site = site)))
        val process = request("POST", "/api/v1/employee-lifecycles", mapOf("userId" to user.id, "type" to "OFFBOARDING", "startDate" to "2026-11-10", "targetDate" to "2026-11-20"), admin)
        assertThat(process.statusCode()).isEqualTo(201)
        val processId = UUID.fromString(json(process)["id"] as String)
        jdbc.update("update trackit.lifecycle_tasks set completed=true,completed_at=now(),completed_by_user_id=? where lifecycle_id=?", admin.id, processId)
        assertThat(request("POST", "/api/v1/employee-lifecycles/$processId/complete", actor = admin).statusCode()).isEqualTo(409)
        assertThat(jdbc.queryForObject("select status from trackit.users where id=?", String::class.java, user.id)).isEqualTo("ACTIVE")
        state(admin, shipment["id"], "CANCELLED")
        assertThat(request("POST", "/api/v1/employee-lifecycles/$processId/complete", actor = admin).statusCode()).isEqualTo(200)
        assertThat(jdbc.queryForObject("select status from trackit.users where id=?", String::class.java, user.id)).isEqualTo("INACTIVE")
    }

    @Test
    fun `search pagination metadata and site lookup retain scoped counts`() {
        val admin = fixture(RoleName.ADMIN)
        val user = fixture(RoleName.EMPLOYEE)
        val site = location()
        val first = create(admin, user, site, listOf(asset(site = site)))
        val second = create(admin, user, site, listOf(asset(site = site)))
        assertThat(json(request("GET", "/api/v1/shipments?recipientId=${user.id}&size=1", actor = admin))["totalElements"]).isEqualTo(2)
        assertThat(items(request("GET", "/api/v1/shipments?q=${first["code"]}", actor = admin)).single()["id"]).isEqualTo(first["id"])
        assertThat(request("PUT", "/api/v1/shipments/${second["id"]}", mapOf("trackingNumber" to "Test carrier", "notes" to "Test note", "expectedDeliveryDate" to "2026-11-20"), admin).statusCode()).isEqualTo(200)
        assertThat(items(request("GET", "/api/v1/shipments?q=carrier", actor = admin)).single()["id"]).isEqualTo(second["id"])
        assertThat(items(request("GET", "/api/v1/shipments?q=%25_", actor = admin))).isEmpty()
        assertThat(items(request("GET", "/api/v1/shipments/sites?size=100", actor = admin)).map { it["type"] }).doesNotContain("HOME")
        assertThat(request("DELETE", "/api/v1/shipments/${first["id"]}", actor = admin).statusCode()).isEqualTo(405)
    }

    @Test
    fun `linked request cannot resolve before logistics and cannot cancel after delivered`() {
        val admin = fixture(RoleName.ADMIN)
        val manager = fixture(RoleName.MANAGER)
        val user = fixture(RoleName.EMPLOYEE)
        jdbc.update("update trackit.users set manager_id=? where id=?", manager.id, user.id)
        val site = location()
        val unit = asset(site = site)
        val category = jdbc.queryForObject("select category_id from trackit.assets where id=?", UUID::class.java, unit)
        val created = request("POST", "/api/v1/requests", mapOf("type" to "NEW_ASSET", "title" to "Equipment", "description" to "Test equipment", "requestedItems" to listOf(mapOf("categoryId" to category, "description" to "Test", "quantity" to 1))), user)
        assertThat(created.statusCode()).isEqualTo(201)
        val id = json(created)["id"]
        assertThat(request("POST", "/api/v1/requests/$id/decision", mapOf("approved" to true), manager).statusCode()).isEqualTo(200)
        val response = request("POST", "/api/v1/shipments", payload(user, site, listOf(unit)) + ("requestId" to id), admin)
        assertThat(response.statusCode()).isEqualTo(201)
        val shipment = json(response)
        assertThat(request("PUT", "/api/v1/requests/$id/status", mapOf("status" to "IN_PROGRESS"), admin).statusCode()).isEqualTo(200)
        val blocked = request("PUT", "/api/v1/requests/$id/status", mapOf("status" to "RESOLVED"), admin)
        assertThat(blocked.statusCode()).isEqualTo(409)
        assertThat(json(blocked)["code"]).isEqualTo("PENDING_SHIPMENTS")
        ready(admin, shipment["id"])
        assertThat(receive(admin, shipment["id"], rows(shipment)).statusCode()).isEqualTo(201)
        assertThat(request("POST", "/api/v1/requests/$id/cancel", actor = user).statusCode()).isEqualTo(409)
        assertThat(request("PUT", "/api/v1/requests/$id/status", mapOf("status" to "RESOLVED"), admin).statusCode()).isEqualTo(200)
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
