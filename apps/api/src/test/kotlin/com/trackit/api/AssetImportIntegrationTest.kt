package com.trackit.api

import com.trackit.api.identity.RoleName
import com.trackit.api.notifications.*
import com.trackit.api.imports.*
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import java.io.ByteArrayOutputStream
import java.io.ByteArrayInputStream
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
    properties = ["spring.application.name=trackit-import-tests"])
@org.springframework.test.annotation.DirtiesContext(classMode=org.springframework.test.annotation.DirtiesContext.ClassMode.AFTER_CLASS)
class AssetImportIntegrationTest {
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    lateinit var securityRateLimits: com.trackit.api.security.RateLimits

    @Autowired lateinit var jdbc: JdbcTemplate
    @Autowired lateinit var mapper: ObjectMapper
    @Autowired lateinit var passwords: PasswordEncoder
    @Autowired lateinit var flyway: Flyway
    @Value("\${local.server.port}") var port: Int = 0

    @Autowired lateinit var alerts: AlertService
    @Autowired lateinit var excel: ExcelInventoryFile
    @Autowired lateinit var cleanupImports: ImportCleanup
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
            delete("delete from trackit.asset_import_batches where user_id=?", users)
            delete("delete from trackit.asset_documents where asset_id=?", assets)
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
    @ValueSource(strings=["ADMIN","IT_SUPPORT"])
    fun `operators list only their own import batches before pagination`(role:String) {
        val actor=fixture(RoleName.valueOf(role));val other=fixture(RoleName.ADMIN);val defaults=defaults()
        val id=json(upload(actor,workbook(listOf(listOf("Equipo","Modelo","GOOD"))),defaults))["id"]
        upload(actor,workbook(listOf(listOf("Otro","Modelo","NEW"))),defaults)
        upload(other,workbook(listOf(listOf("Ajeno","Modelo","NEW"))),defaults)
        val response=request("GET","/api/v1/asset-imports?size=1",actor=actor)
        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(json(response)["totalElements"]).isEqualTo(2)
        assertThat(json(response)["items"] as List<*>).hasSize(1)
        assertThat(request("POST","/api/v1/asset-imports/$id/confirm",mapOf("selectedRows" to listOf(2)),actor).statusCode()).isEqualTo(200)
        val rows=json(request("GET","/api/v1/asset-imports",actor=actor))["items"] as List<*>
        assertThat(rows.map { (it as Map<*,*>)["id"] }).contains(id)
        assertThat(rows.map { it as Map<*,*> }.single { it["id"]==id }["importedCount"]).isEqualTo(1)
        assertThat(request("GET","/api/v1/asset-imports?page=-1",actor=actor).statusCode()).isEqualTo(400)
    }

    @ParameterizedTest
    @ValueSource(strings=["HR","MANAGER","EMPLOYEE"])
    fun `batch listing cannot bypass import role permissions`(role:String) {
        assertThat(request("GET","/api/v1/asset-imports",actor=fixture(RoleName.valueOf(role))).statusCode()).isEqualTo(403)
        assertThat(request("GET","/api/v1/asset-imports").statusCode()).isEqualTo(401)
    }

    @ParameterizedTest
    @ValueSource(strings=["ADMIN","IT_SUPPORT"])
    fun `operators preview Excel without creating assets then confirm chosen valid rows atomically`(role:String) {
        val actor=fixture(RoleName.valueOf(role));val defaults=defaults()
        val response=upload(actor,workbook(listOf(listOf("Notebook","Model","GOOD"),listOf("","Model","GOOD"),listOf("Monitor","Model","NEW"))),defaults)
        assertThat(response.statusCode()).isEqualTo(201)
        val preview=json(response);val id=preview["id"]
        assertThat(preview["validRows"]).isEqualTo(2);assertThat(preview["invalidRows"]).isEqualTo(1)
        assertThat(countAssets(defaults.first)).isZero()
        assertThat(request("GET","/api/v1/asset-imports/$id",actor=actor).statusCode()).isEqualTo(200)
        val result=request("POST","/api/v1/asset-imports/$id/confirm",mapOf("selectedRows" to listOf(2)),actor)
        assertThat(result.statusCode()).isEqualTo(200)
        assertThat(json(result)["importedCount"]).isEqualTo(1)
        assertThat(json(result)["skippedCount"]).isEqualTo(2)
        assertThat(countAssets(defaults.first)).isEqualTo(1)
        val created=jdbc.queryForMap("select name,model,status,condition from trackit.assets where category_id=?",defaults.first)
        assertThat(created["status"]).isEqualTo("ACTIVE");assertThat(created["condition"]).isEqualTo("GOOD")
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where user_id=? and action='ASSET_IMPORTED'",Long::class.java,actor.id)).isEqualTo(1)
        val replay=request("POST","/api/v1/asset-imports/$id/confirm",mapOf("selectedRows" to listOf(2)),actor)
        assertThat(json(replay)).isEqualTo(json(result))
        assertThat(countAssets(defaults.first)).isEqualTo(1)
        assertThat(jdbc.queryForObject("select payload::text from trackit.asset_import_batches where id=?",String::class.java,UUID.fromString(id as String))).isEqualTo("[]")
        val receipt=request("GET","/api/v1/asset-imports/$id/result",actor=actor)
        assertThat(receipt.statusCode()).isEqualTo(200)
        assertThat(json(receipt)["rejectedRows"] as List<*>).hasSize(2)
        assertThat(request("POST","/api/v1/asset-imports/$id/confirm",mapOf("selectedRows" to listOf(4)),actor).statusCode()).isEqualTo(409)
    }

    @Test
    fun `template is a valid workbook with required headers text serial and validation lists`() {
        val actor=fixture(RoleName.IT_SUPPORT)
        val response=client.send(HttpRequest.newBuilder(URI.create("http://localhost:$port/api/v1/asset-imports/template")).header("Authorization","Bearer ${token(actor)}").GET().build(),HttpResponse.BodyHandlers.ofByteArray())
        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(response.headers().firstValue("content-disposition").orElse("")).contains(".xlsx")
        XSSFWorkbook(ByteArrayInputStream(response.body())).use { book ->
            val sheet=book.getSheet("Activos")
            assertThat((0..2).map { sheet.getRow(0).getCell(it).stringCellValue }).containsExactly("nombre","modelo","condicion")
            assertThat(sheet.dataValidations).hasSize(2)
            assertThat(sheet.getColumnStyle(5).dataFormatString).isEqualTo("@")
            assertThat(book.getSheet("Instrucciones")).isNotNull()
            assertThat(sheet.paneInformation.isFreezePane).isTrue()
        }
    }

    @Test
    fun `optional fields overrides and blank rows retain physical row numbers and leading zeros`() {
        val actor=fixture(RoleName.ADMIN);val default=defaults();val override=defaults()
        val bytes=workbook(listOf(emptyList(),listOf("Phone","M1","FAIR",override.first.toString(),override.second.toString(),"000123","16","512","INACTIVE","Notes")))
        val preview=json(upload(actor,bytes,default));val rows=preview["rows"] as List<*>
        assertThat((rows.single() as Map<*,*>)["rowNumber"]).isEqualTo(3)
        assertThat(request("POST","/api/v1/asset-imports/${preview["id"]}/confirm",mapOf("selectedRows" to listOf(3)),actor).statusCode()).isEqualTo(200)
        val created=jdbc.queryForMap("select serial_number,ram,storage,status,category_id,location_id from trackit.assets where category_id=?",override.first)
        assertThat(created["serial_number"]).isEqualTo("000123");assertThat(created["ram"]).isEqualTo("16")
        assertThat(created["status"]).isEqualTo("INACTIVE");assertThat(created["location_id"]).isEqualTo(override.second)
        assertThat(countAssets(default.first)).isZero()
    }

    @ParameterizedTest
    @ValueSource(strings=["name","model","condition","status","category","site","serial-numeric","formula","long-text","control"])
    fun `row errors identify invalid cells and never allow their confirmation`(scenario:String) {
        val actor=fixture(RoleName.IT_SUPPORT);val defaults=defaults()
        val row=mutableListOf<Any?>("Name","Model","GOOD","","","serial","","","","")
        when(scenario) {
            "name" -> row[0]="";"model" -> row[1]="";"condition" -> row[2]="BROKEN";"status" -> row[8]="SHIPPED"
            "category" -> row[3]=UUID.randomUUID().toString();"site" -> row[4]=UUID.randomUUID().toString();"serial-numeric" -> row[5]=123.0
            "formula" -> row[0]=Formula("1+1");"long-text" -> row[0]="x".repeat(121);else -> row[0]="bad\ntext"
        }
        val response=upload(actor,workbook(listOf(row)),defaults)
        assertThat(response.statusCode()).isEqualTo(201)
        val preview=json(response)
        assertThat(preview["invalidRows"]).isEqualTo(1)
        assertThat(((preview["rows"] as List<*>).single() as Map<*,*>)["errors"] as List<*>).isNotEmpty()
        assertThat(request("POST","/api/v1/asset-imports/${preview["id"]}/confirm",mapOf("selectedRows" to listOf(2)),actor).statusCode()).isEqualTo(400)
        assertThat(countAssets(defaults.first)).isZero()
    }

    @Test
    fun `duplicates inside workbook and inventory are rejected case insensitively`() {
        val actor=fixture(RoleName.ADMIN);val defaults=defaults()
        val rows=listOf(listOf("One","M","GOOD","","","ABC"),listOf("Two","M","GOOD","",""," abc "))
        assertThat(json(upload(actor,workbook(rows),defaults))["invalidRows"]).isEqualTo(2)
        val fresh=json(upload(actor,workbook(listOf(rows[0])),defaults))
        assertThat(request("POST","/api/v1/asset-imports/${fresh["id"]}/confirm",mapOf("selectedRows" to listOf(2)),actor).statusCode()).isEqualTo(200)
        assertThat(json(upload(actor,workbook(listOf(rows[1])),defaults))["invalidRows"]).isEqualTo(1)
    }

    @Test
    fun `name lookups support active records and reject ambiguous or inactive sites`() {
        val actor=fixture(RoleName.ADMIN);val defaults=defaults()
        val category=jdbc.queryForObject("select name from trackit.asset_categories where id=?",String::class.java,defaults.first)!!
        val bytes=workbook(listOf(listOf("One","M","NEW",category,"Test base")))
        assertThat(json(upload(actor,bytes,null))["validRows"]).isEqualTo(1)
        location()
        assertThat(json(upload(actor,bytes,null))["invalidRows"]).isEqualTo(1)
        jdbc.update("update trackit.asset_categories set active=false where id=?",defaults.first)
        assertThat(json(upload(actor,workbook(listOf(listOf("One","M","NEW"))),defaults))["invalidRows"]).isEqualTo(1)
    }

    @ParameterizedTest
    @ValueSource(strings=["category","site","serial"])
    fun `confirmation revalidates changes since preview and rolls back every selected row`(scenario:String) {
        val actor=fixture(RoleName.ADMIN);val defaults=defaults()
        val preview=json(upload(actor,workbook(listOf(listOf("One","M","NEW","","","first"),listOf("Two","M","GOOD","","","second"))),defaults))
        when(scenario) {
            "category" -> jdbc.update("update trackit.asset_categories set active=false where id=?",defaults.first)
            "site" -> jdbc.update("update trackit.locations set status='INACTIVE' where id=?",defaults.second)
            else -> { val existing=asset();jdbc.update("update trackit.assets set serial_number='SECOND' where id=?",existing) }
        }
        assertThat(request("POST","/api/v1/asset-imports/${preview["id"]}/confirm",mapOf("selectedRows" to listOf(2,3)),actor).statusCode()).isEqualTo(409)
        assertThat(countAssets(defaults.first)).isZero()
        assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where user_id=? and action='ASSET_IMPORTED'",Long::class.java,actor.id)).isZero()
    }

    @Test
    fun `batch ownership expiration discard and quota protect temporary source data`() {
        val actor=fixture(RoleName.ADMIN);val other=fixture(RoleName.IT_SUPPORT);val defaults=defaults();val bytes=workbook(listOf(listOf("One","M","NEW")))
        val preview=json(upload(actor,bytes,defaults));val id=preview["id"]
        assertThat(request("GET","/api/v1/asset-imports/$id",actor=other).statusCode()).isEqualTo(404)
        assertThat(request("POST","/api/v1/asset-imports/$id/confirm",mapOf("selectedRows" to listOf(2)),other).statusCode()).isEqualTo(404)
        assertThat(request("DELETE","/api/v1/asset-imports/$id",actor=other).statusCode()).isEqualTo(404)
        jdbc.update("update trackit.asset_import_batches set created_at=now()-interval '2 days',expires_at=now()-interval '1 day' where id=?",UUID.fromString(id as String))
        assertThat(request("GET","/api/v1/asset-imports/$id",actor=actor).statusCode()).isEqualTo(410)
        cleanupImports.purgeExpired()
        assertThat(request("GET","/api/v1/asset-imports/$id",actor=actor).statusCode()).isEqualTo(404)
        val next=json(upload(actor,bytes,defaults))["id"]
        assertThat(request("DELETE","/api/v1/asset-imports/$next",actor=actor).statusCode()).isEqualTo(204)
        repeat(10) { assertThat(upload(actor,bytes,defaults).statusCode()).isEqualTo(201) }
        assertThat(upload(actor,bytes,defaults).statusCode()).isEqualTo(409)
    }

    @Test
    fun `concurrent repeated confirmation creates each physical asset once`() {
        val actor=fixture(RoleName.IT_SUPPORT);val defaults=defaults()
        val preview=json(upload(actor,workbook(listOf(listOf("Same name","M","NEW"),listOf("Same name","M","NEW"))),defaults))
        val id=preview["id"];token(actor)
        val results=concurrently(List(2) { { request("POST","/api/v1/asset-imports/$id/confirm",mapOf("selectedRows" to listOf(2,3)),actor) } })
        assertThat(results.map { it.statusCode() }).containsOnly(200)
        assertThat(json(results[0])).isEqualTo(json(results[1]))
        assertThat(countAssets(defaults.first)).isEqualTo(2)
    }

    @ParameterizedTest
    @ValueSource(strings=["missing-header","duplicate-header","unknown-header","empty","too-many","wrong-extension","bad-bytes"])
    fun `invalid workbooks are rejected without creating preview records`(scenario:String) {
        val actor=fixture(RoleName.ADMIN);val defaults=defaults()
        val headers=when(scenario) { "missing-header" -> listOf("nombre");"duplicate-header" -> listOf("nombre","modelo","condicion","nombre");"unknown-header" -> listOf("nombre","modelo","condicion","cantidad");else -> null }
        val bytes=when(scenario) { "bad-bytes" -> "not an excel file".toByteArray();"empty" -> workbook(emptyList());"too-many" -> workbook(List(1001) { listOf("One","M","NEW") });else -> workbook(listOf(listOf("One","M","NEW")),headers) }
        val response=upload(actor,bytes,defaults,if(scenario=="wrong-extension") "file.xls" else "file.xlsx")
        assertThat(response.statusCode()).isEqualTo(if(scenario=="too-many") 413 else 400)
        assertThat(jdbc.queryForObject("select count(*) from trackit.asset_import_batches where user_id=?",Long::class.java,actor.id)).isZero()
    }

    @ParameterizedTest
    @ValueSource(strings=["HR","MANAGER","EMPLOYEE"])
    fun `nonoperators cannot import Excel or consult documentary references`(role:String) {
        val user=fixture(RoleName.valueOf(role));val defaults=defaults();val unit=asset()
        assertThat(upload(user,workbook(listOf(listOf("One","M","GOOD"))),defaults).statusCode()).isEqualTo(403)
        assertThat(request("GET","/api/v1/asset-imports/template",actor=user).statusCode()).isEqualTo(403)
        assertThat(request("GET","/api/v1/assets/$unit/references",actor=user).statusCode()).isEqualTo(403)
    }

    @Test
    fun `reference metadata and comments are authorized by asset and preserve contextual history`() {
        val actor=fixture(RoleName.IT_SUPPORT);val unit=asset();val other=asset()
        val body=mapOf("name" to "Warranty","url" to "https://documents.example.invalid/warranty","type" to "WARRANTY","comments" to "Private notes")
        val created=request("POST","/api/v1/assets/$unit/references",body,actor)
        assertThat(created.statusCode()).isEqualTo(201)
        val id=json(created)["id"]
        assertThat(json(created)["recordedByUserId"]).isEqualTo(actor.id.toString())
        assertThat(request("GET","/api/v1/assets/$other/references/$id",actor=actor).statusCode()).isEqualTo(404)
        assertThat(request("POST","/api/v1/assets/$unit/references",body,actor).statusCode()).isEqualTo(409)
        assertThat(request("PUT","/api/v1/assets/$unit/references/$id",body+("comments" to "Updated notes"),actor).statusCode()).isEqualTo(200)
        val before=items(request("GET","/api/v1/assets/$unit/history",actor=actor))
        assertThat(before.map { it["action"] }).containsExactly("ASSET_REFERENCE_ADDED","ASSET_REFERENCE_UPDATED")
        assertThat(before.toString()).doesNotContain("Private notes","Updated notes","documents.example.invalid")
        request("PUT","/api/v1/assets/$unit/references/$id",body+("comments" to "Updated notes"),actor)
        assertThat(items(request("GET","/api/v1/assets/$unit/history",actor=actor))).hasSize(2)
        assertThat(items(request("GET","/api/v1/assets/$unit/references",actor=actor))).hasSize(1)
        assertThat(request("DELETE","/api/v1/assets/$unit/references/$id",actor=actor).statusCode()).isEqualTo(405)
    }

    @ParameterizedTest
    @ValueSource(strings=["http://example.invalid/file","file:///etc/passwd","javascript:alert(1)","https://user:secret@example.invalid/file","not a url"])
    fun `invalid reference protocols and embedded credentials are rejected`(url:String) {
        val actor=fixture(RoleName.ADMIN);val unit=asset()
        val response=request("POST","/api/v1/assets/$unit/references",mapOf("name" to "Test","url" to url,"type" to "OTHER"),actor)
        assertThat(response.statusCode()).isEqualTo(400)
        assertThat(response.body()).doesNotContain("secret","passwd")
        assertThat(items(request("GET","/api/v1/assets/$unit/references",actor=actor))).isEmpty()
    }

    @Test
    fun `fifty worksheet rows create fifty independently identified physical assets`() {
        val actor=fixture(RoleName.IT_SUPPORT);val defaults=defaults()
        val preview=json(upload(actor,workbook(List(50) { listOf("Notebook","M","GOOD") }),defaults))
        assertThat(preview["validRows"]).isEqualTo(50)
        val result=request("POST","/api/v1/asset-imports/${preview["id"]}/confirm",mapOf("selectedRows" to (2..51).toList()),actor)
        assertThat(result.statusCode()).isEqualTo(200)
        assertThat(json(result)["importedCount"]).isEqualTo(50)
        assertThat(jdbc.queryForObject("select count(distinct asset_tag) from trackit.assets where category_id=?",Long::class.java,defaults.first)).isEqualTo(50)
    }

    @Test
    fun `invalid selections cannot import any part of a fresh preview`() {
        val actor=fixture(RoleName.ADMIN);val defaults=defaults()
        val preview=json(upload(actor,workbook(listOf(listOf("One","M","GOOD"))),defaults))
        listOf(emptyList(),listOf(null),listOf(1),listOf(999),listOf(2,2)).forEach {
            assertThat(request("POST","/api/v1/asset-imports/${preview["id"]}/confirm",mapOf("selectedRows" to it),actor).statusCode()).isEqualTo(400)
        }
        assertThat(countAssets(defaults.first)).isZero()
    }

    @ParameterizedTest
    @ValueSource(strings=["macro","archive-size","structure"])
    fun `embedded macros and oversized expanded content are refused before parsing`(scenario:String) {
        val actor=fixture(RoleName.ADMIN);val defaults=defaults()
        val original=workbook(listOf(listOf("One","M","GOOD")))
        val bytes=ByteArrayOutputStream().also { output ->
            java.util.zip.ZipOutputStream(output).use { zip ->
                java.util.zip.ZipInputStream(ByteArrayInputStream(original)).use { input ->
                    while(true) { val entry=input.nextEntry ?: break;zip.putNextEntry(java.util.zip.ZipEntry(entry.name));input.copyTo(zip);zip.closeEntry() }
                }
                zip.putNextEntry(java.util.zip.ZipEntry(if(scenario=="macro") "xl/vbaProject.bin" else "xl/oversized.xml"))
                zip.write(if(scenario=="macro") byteArrayOf(1) else if(scenario=="structure") ("<root>"+"<x/>".repeat(100001)+"</root>").toByteArray() else ByteArray(11*1024*1024) { 32 });zip.closeEntry()
            }
        }.toByteArray()
        assertThat(upload(actor,bytes,defaults).statusCode()).isEqualTo(if(scenario=="macro") 400 else 413)
        assertThat(countAssets(defaults.first)).isZero()
    }

    @Test
    fun `database failure after an earlier insert rolls back assets events and batch completion`() {
        val actor=fixture(RoleName.ADMIN);val defaults=defaults()
        val preview=json(upload(actor,workbook(listOf(listOf("First","M","NEW"),listOf("Blocked","M","NEW"))),defaults))
        flyway.configuration.dataSource.connection.use { connection ->
            connection.createStatement().use { statement ->
                statement.execute("create function trackit.test_import_failure() returns trigger language plpgsql as 'begin if NEW.category_id = ''${defaults.first}''::uuid and NEW.name = ''Blocked'' then raise exception ''Test failure'' using errcode=''23514''; end if; return NEW; end;'")
                statement.execute("create trigger test_import_failure before insert on trackit.assets for each row execute function trackit.test_import_failure()")
                try {
                    assertThat(request("POST","/api/v1/asset-imports/${preview["id"]}/confirm",mapOf("selectedRows" to listOf(2,3)),actor).statusCode()).isEqualTo(409)
                    assertThat(countAssets(defaults.first)).isZero()
                    assertThat(jdbc.queryForObject("select count(*) from trackit.audit_logs where user_id=?",Long::class.java,actor.id)).isZero()
                    assertThat(request("GET","/api/v1/asset-imports/${preview["id"]}",actor=actor).statusCode()).isEqualTo(200)
                } finally { statement.execute("drop trigger test_import_failure on trackit.assets");statement.execute("drop function trackit.test_import_failure()") }
            }
        }
    }

    @Test
    fun `oversized uploads and anonymous requests have sanitized errors`() {
        val actor=fixture(RoleName.ADMIN);val defaults=defaults()
        assertThat(upload(null,workbook(listOf(listOf("One","M","GOOD"))),defaults).statusCode()).isEqualTo(401)
        val result=upload(actor,ByteArray(5*1024*1024+1),defaults)
        assertThat(result.statusCode()).isEqualTo(413)
        assertThat(result.body()).doesNotContain("org.apache","/tmp")
        assertThat(request("POST","/api/v1/asset-imports/preview",mapOf("file" to "wrong transport"),actor).statusCode()).isEqualTo(415)
    }

    private fun defaults():Pair<UUID,UUID> {
        val id=UUID.randomUUID().also(categories::add)
        jdbc.update("insert into trackit.asset_categories(id,name,created_at) values (?,?,now())",id,"Category-$id")
        return id to location()
    }
    private fun countAssets(category:UUID)=requireNotNull(jdbc.queryForObject("select count(*) from trackit.assets where category_id=?",Long::class.java,category))
    private val headers=listOf("nombre","modelo","condicion","categoria","sede","serie","ram","almacenamiento","estado","comentarios")
    private data class Formula(val value:String)
    private fun workbook(rows:List<List<Any?>>,columns:List<String>? = null):ByteArray {
        XSSFWorkbook().use { book ->
            val sheet=book.createSheet("Activos");val header=sheet.createRow(0)
            (columns?:headers).forEachIndexed { i,name -> header.createCell(i).setCellValue(name) }
            rows.forEachIndexed { i,values -> val row=sheet.createRow(i+1);values.forEachIndexed { j,value -> if(value!=null) { val cell=row.createCell(j);when(value) { is Number -> cell.setCellValue(value.toDouble());is Formula -> cell.cellFormula=value.value;else -> cell.setCellValue(value.toString()) } } } }
            return ByteArrayOutputStream().also(book::write).toByteArray()
        }
    }
    private fun upload(actor:Person?,bytes:ByteArray,defaults:Pair<UUID,UUID>?,filename:String="assets.xlsx"):HttpResponse<String> {
        val boundary="trackit-${UUID.randomUUID()}";val out=ByteArrayOutputStream()
        fun text(value:String) { out.write(value.toByteArray(Charsets.UTF_8)) }
        text("--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"$filename\"\r\nContent-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n\r\n")
        out.write(bytes);text("\r\n--$boundary--\r\n")
        val query=defaults?.let { "?categoryId=${it.first}&locationId=${it.second}" }.orEmpty()
        val builder=HttpRequest.newBuilder(URI.create("http://localhost:$port/api/v1/asset-imports/preview$query")).timeout(Duration.ofSeconds(30)).header("Content-Type","multipart/form-data; boundary=$boundary")
        actor?.let { builder.header("Authorization","Bearer ${token(it)}") }
        return client.send(builder.POST(HttpRequest.BodyPublishers.ofByteArray(out.toByteArray())).build(),HttpResponse.BodyHandlers.ofString())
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
