package com.trackit.api

import org.assertj.core.api.Assertions.assertThat
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder
import java.sql.Connection
import java.sql.DriverManager
import java.time.Instant
import java.util.UUID

@EnabledIfEnvironmentVariable(named = "RUN_REQUEST_UPGRADE_TEST", matches = "true")
class RequestSchemaUpgradeTest {
    @Test
    fun `versioned upgrades preserve requests and renewal history through optional approval in V15`() {
        val url = requireNotNull(System.getenv("DB_URL"))
        val password = requireNotNull(System.getenv("DB_MIGRATOR_PASSWORD"))
        DriverManager.getConnection(url, "trackit_migrator", password).use { connection ->
            connection.createStatement().use { statement ->
                statement.executeQuery("select to_regclass('trackit.flyway_schema_history') is null").use {
                    it.next()
                    check(it.getBoolean(1)) { "Esta prueba requiere una base de pruebas nueva y exclusiva." }
                }
            }
        }
        fun flyway(target: String): Flyway = Flyway.configure().dataSource(url, "trackit_migrator", password)
            .schemas("trackit").defaultSchema("trackit").locations("classpath:db/migration").target(target).load()
        flyway("8").migrate()
        DriverManager.getConnection(url, "trackit_migrator", password).use { connection ->
            fun execute(sql: String, vararg values: Any?) {
                connection.prepareStatement(sql).use { statement ->
                    values.forEachIndexed { index, value -> statement.setObject(index + 1, value) }
                    statement.executeUpdate()
                }
            }
            val oldManager = UUID.randomUUID()
            val currentManager = UUID.randomUUID()
            val user = UUID.randomUUID()
            val hash = BCryptPasswordEncoder().encode("Test!9a-${UUID.randomUUID()}")
            listOf(oldManager, currentManager, user).forEach { id ->
                execute("insert into trackit.users (id,first_name,last_name,email,password_hash,status,created_at,updated_at) values (?,'Test','User',?,?,'ACTIVE',now(),now())", id, "$id@example.invalid", hash)
            }
            listOf(oldManager, currentManager).forEach { id -> execute("insert into trackit.user_roles (id,user_id,role_id,created_at) select ?,?,id,now() from trackit.roles where name='MANAGER'", UUID.randomUUID(), id) }
            execute("insert into trackit.user_roles (id,user_id,role_id,created_at) select ?,?,id,now() from trackit.roles where name='EMPLOYEE'", UUID.randomUUID(), user)
            execute("update trackit.users set manager_id=? where id=?", currentManager, user)
            val support = UUID.randomUUID()
            val pending = UUID.randomUUID()
            val approved = UUID.randomUUID()
            val rejected = UUID.randomUUID()
            val ambiguous = UUID.randomUUID()
            val created = java.sql.Timestamp.from(Instant.parse("2026-11-01T10:00:00Z"))
            val changed = java.sql.Timestamp.from(Instant.parse("2026-11-01T11:00:00Z"))
            fun request(id: UUID, type: String, status: String, approver: UUID? = null) {
                execute("insert into trackit.requests (id,title,description,type,status,requested_by_user_id,approved_by_user_id,approval_date,created_at,updated_at) values (?,'Legacy test','Original description',?,?,?,?,?,?,?)",
                    id, type, status, user, approver, if (approver == null) null else changed, created, changed)
            }
            request(support, "SUPPORT", "SUBMITTED")
            request(pending, "NEW_ASSET", "PENDING_APPROVAL")
            request(approved, "ASSET_CHANGE", "APPROVED", oldManager)
            request(rejected, "NEW_ASSET", "REJECTED")
            request(ambiguous, "NEW_ASSET", "REJECTED")
            fun rejection(id: UUID, texts: List<String>) {
                texts.forEach { body -> execute("insert into trackit.request_comments (id,request_id,user_id,message,created_at) values (?,?,?,?,?)", UUID.randomUUID(), id, oldManager, body, changed) }
                execute("insert into trackit.audit_logs (id,user_id,entity_type,entity_id,action,result,created_at) values (?,?,'REQUEST',?,'REQUEST_REJECTED','SUCCESS',?)", UUID.randomUUID(), oldManager, id, changed)
            }
            rejection(rejected, listOf("Known rejection reason"))
            rejection(ambiguous, listOf("First observation", "Second observation"))
            val location = UUID.randomUUID()
            val category = UUID.randomUUID()
            val asset = UUID.randomUUID()
            execute("insert into trackit.locations (id,name,type,country,province,city,address,status,created_at) values (?,'Test','OFFICE','Test','Test','Test','Test','ACTIVE',now())", location)
            execute("insert into trackit.asset_categories (id,name,created_at) values (?,'Legacy category',now())", category)
            execute("insert into trackit.assets (id,asset_tag,name,model,status,condition,category_id,location_id,created_at,updated_at) values (?,?,'Test','Test','ACTIVE','GOOD',?,?,now(),now())", asset, "Legacy-$asset", category, location)
            execute("insert into trackit.request_assets (id,request_id,asset_id,created_at) values (?,?,?,?)", UUID.randomUUID(), approved, asset, created)
            execute("insert into trackit.asset_assignments (id,asset_id,user_id,assigned_by_user_id,assigned_at,assigned_condition,created_at) values (?,?,?,?,now(),'GOOD',now())", UUID.randomUUID(), asset, user, oldManager)
            execute("insert into trackit.employee_lifecycles (id,user_id,type,status,start_date,target_date,created_by_user_id,created_at,updated_at) values (?,?,'OFFBOARDING','IN_PROGRESS',current_date,current_date+7,?,now(),now())", UUID.randomUUID(), user, oldManager)
            execute("insert into trackit.asset_documents(id,asset_id,file_name,file_url,document_type,uploaded_by_user_id,created_at) values (?,?,'Legacy warranty','https://documents.example.invalid/legacy','WARRANTY',?,now())", UUID.randomUUID(), asset, oldManager)
            val originalSql = "select id,title,description,type,status,requested_by_user_id,approved_by_user_id,assigned_to_user_id,approval_date,resolved_at,created_at,updated_at from trackit.requests order by id"
            val before = rows(connection, originalSql)
            val comments = rows(connection, "select * from trackit.request_comments order by id")
            val audits = rows(connection, "select * from trackit.audit_logs order by id")
            val references = rows(connection, "select * from trackit.request_assets order by id")
            val previousMigrations = rows(connection, "select version,checksum,installed_on from trackit.flyway_schema_history order by installed_rank")
            assertThat(flyway("9").migrate().migrationsExecuted).isEqualTo(1)
            assertThat(rows(connection, originalSql)).isEqualTo(before)
            assertThat(rows(connection, "select * from trackit.request_comments order by id")).isEqualTo(comments)
            assertThat(rows(connection, "select * from trackit.audit_logs order by id")).isEqualTo(audits)
            assertThat(rows(connection, "select * from trackit.request_assets order by id")).isEqualTo(references)
            assertThat(rows(connection, "select version,checksum,installed_on from trackit.flyway_schema_history where version <> '9' order by installed_rank")).isEqualTo(previousMigrations)
            assertThat(rows(connection, "select distinct priority from trackit.requests")).isEqualTo(listOf(listOf("MEDIUM")))
            val codes = rows(connection, "select code from trackit.requests order by code").map { it.single() }
            assertThat(codes).containsExactly("SOL-0001", "SOL-0002", "SOL-0003", "SOL-0004", "SOL-0005")
            assertThat(rows(connection, "select approval_manager_id from trackit.requests where id='$approved'")).isEqualTo(listOf(listOf(oldManager.toString())))
            assertThat(rows(connection, "select approval_manager_id from trackit.requests where id='$pending'")).isEqualTo(listOf(listOf(currentManager.toString())))
            assertThat(rows(connection, "select rejection_reason from trackit.requests where id='$rejected'")).isEqualTo(listOf(listOf("Known rejection reason")))
            assertThat(rows(connection, "select rejection_reason from trackit.requests where id='$ambiguous'")).isEqualTo(listOf(listOf(null)))
            assertThat(rows(connection, "select count(*) from trackit.request_items")).isEqualTo(listOf(listOf("0")))
            assertThat(rows(connection, "select nextval('trackit.request_code_sequence')")).isEqualTo(listOf(listOf("6")))
            assertThat(flyway("9").validateWithResult().validationSuccessful).isTrue()
            val tables = listOf("users", "user_roles", "locations", "asset_categories", "assets", "asset_assignments",
                "employee_lifecycles", "requests", "request_assets", "request_comments", "request_items", "audit_logs", "asset_documents")
            val populatedV9 = tables.associateWith { rows(connection, "select * from trackit.$it order by id") }
            val migrationsV9 = rows(connection, "select version,checksum,installed_on from trackit.flyway_schema_history order by installed_rank")
            assertThat(flyway("10").migrate().migrationsExecuted).isEqualTo(1)
            assertThat(tables.associateWith { rows(connection, "select * from trackit.$it order by id") }).isEqualTo(populatedV9)
            assertThat(rows(connection, "select version,checksum,installed_on from trackit.flyway_schema_history where version <> '10' order by installed_rank")).isEqualTo(migrationsV9)
            listOf("shipments", "shipment_assets", "shipment_receipts", "shipment_receipt_items", "lifecycle_shipments").forEach {
                assertThat(rows(connection, "select count(*) from trackit.$it")).isEqualTo(listOf(listOf("0")))
            }
            assertThat(flyway("10").validateWithResult().validationSuccessful).isTrue()
            val columns = tables.associateWith { table ->
                rows(connection, "select column_name from information_schema.columns where table_schema='trackit' and table_name='$table' order by ordinal_position").map { requireNotNull(it.single()) }
            }
            val beforeV11 = tables.associateWith { rows(connection, "select ${requireNotNull(columns[it]).joinToString(",")} from trackit.$it order by id") }
            val migrationsV10 = rows(connection, "select version,checksum,installed_on from trackit.flyway_schema_history order by installed_rank")
            assertThat(flyway("11").migrate().migrationsExecuted).isEqualTo(1)
            assertThat(tables.associateWith { rows(connection, "select ${requireNotNull(columns[it]).joinToString(",")} from trackit.$it order by id") }).isEqualTo(beforeV11)
            assertThat(rows(connection, "select minimum_stock from trackit.asset_categories")).isEqualTo(listOf(listOf("0")))
            assertThat(rows(connection, "select version,checksum,installed_on from trackit.flyway_schema_history where version <> '11' order by installed_rank")).isEqualTo(migrationsV10)
            listOf("notifications", "alerts", "alert_acknowledgements", "asset_renewals", "device_tokens", "push_deliveries").forEach {
                assertThat(rows(connection, "select count(*) from trackit.$it")).isEqualTo(listOf(listOf("0")))
            }
            assertThat(flyway("11").validateWithResult().validationSuccessful).isTrue()
            val columnsV11 = tables.associateWith { table -> rows(connection, "select column_name from information_schema.columns where table_schema='trackit' and table_name='$table' order by ordinal_position").map { requireNotNull(it.single()) } }
            val beforeV12 = tables.associateWith { rows(connection, "select ${requireNotNull(columnsV11[it]).joinToString(",")} from trackit.$it order by id") }
            val migrationsV11 = rows(connection, "select version,checksum,installed_on from trackit.flyway_schema_history order by installed_rank")
            assertThat(flyway("12").migrate().migrationsExecuted).isEqualTo(1)
            assertThat(tables.associateWith { rows(connection, "select ${requireNotNull(columnsV11[it]).joinToString(",")} from trackit.$it order by id") }).isEqualTo(beforeV12)
            assertThat(rows(connection, "select comments from trackit.asset_documents")).isEqualTo(listOf(listOf(null)))
            assertThat(rows(connection, "select count(*) from trackit.asset_import_batches")).isEqualTo(listOf(listOf("0")))
            assertThat(rows(connection, "select version,checksum,installed_on from trackit.flyway_schema_history where version <> '12' order by installed_rank")).isEqualTo(migrationsV11)
            assertThat(flyway("12").validateWithResult().validationSuccessful).isTrue()
            execute("update trackit.assets set renewal_date='2030-01-01' where id=?",asset)
            fun legacyAsset(date:String?):UUID {
                val id=UUID.randomUUID()
                execute("insert into trackit.assets(id,asset_tag,name,model,status,condition,category_id,location_id,renewal_date,created_at,updated_at) values (?,?,'Test','Test','ACTIVE','GOOD',?,?,?::date,now(),now())",id,"Renewal-$id",category,location,date)
                return id
            }
            fun recordedRenewal(id:UUID,date:String,completed:Boolean) {
                execute("insert into trackit.asset_renewals(id,asset_id,due_date,recorded_by_user_id,created_at,renewed_at,completed_by_user_id) values (?,?,?::date,?,now()-interval '2 hours',case when ? then now()-interval '1 hour' end,?)",UUID.randomUUID(),id,date,oldManager,completed,if(completed) oldManager else null)
            }
            val conflict=legacyAsset("2031-01-01");recordedRenewal(conflict,"2032-01-01",false)
            val completedMatch=legacyAsset("2033-01-01");recordedRenewal(completedMatch,"2033-01-01",true)
            val completedOther=legacyAsset("2034-01-01");recordedRenewal(completedOther,"2035-01-01",true)
            val historyOnly=legacyAsset(null);recordedRenewal(historyOnly,"2036-01-01",false)
            val unchangedColumns=columnsV11.getValue("assets").filter { it!="renewal_date" }.joinToString(",")
            val assetsBefore=rows(connection,"select $unchangedColumns from trackit.assets order by id")
            val recordedBefore=rows(connection,"select * from trackit.asset_renewals order by id")
            val historyColumns=rows(connection,"select column_name from information_schema.columns where table_schema='trackit' and table_name='asset_renewals' order by ordinal_position").map { requireNotNull(it.single()) }.joinToString(",")
            val previousVersions=rows(connection,"select version,checksum,installed_on from trackit.flyway_schema_history order by installed_rank")
            assertThat(flyway("13").migrate().migrationsExecuted).isEqualTo(1)
            assertThat(rows(connection,"select $unchangedColumns from trackit.assets order by id")).isEqualTo(assetsBefore)
            assertThat(rows(connection,"select $historyColumns from trackit.asset_renewals where not legacy order by id")).isEqualTo(recordedBefore)
            assertThat(rows(connection,"select count(*) from trackit.asset_renewals where legacy and recorded_by_user_id is null")).isEqualTo(listOf(listOf("3")))
            assertThat(rows(connection,"select count(*) from trackit.asset_renewals where asset_id='$conflict' and legacy and cancelled_at is not null")).isEqualTo(listOf(listOf("1")))
            listOf(asset to "2030-01-01",conflict to "2032-01-01",completedMatch to null,completedOther to "2034-01-01",historyOnly to "2036-01-01").forEach { (id,date) ->
                assertThat(rows(connection,"select renewal_date from trackit.assets where id='$id'")).isEqualTo(listOf(listOf(date)))
            }
            assertThat(rows(connection,"select version,checksum,installed_on from trackit.flyway_schema_history where version <> '13' order by installed_rank")).isEqualTo(previousVersions)
            assertThat(flyway("13").validateWithResult().validationSuccessful).isTrue()
            assertThat(flyway("14").migrate().migrationsExecuted).isEqualTo(1)
            val requestColumns = rows(connection,"select column_name from information_schema.columns where table_schema='trackit' and table_name='requests' order by ordinal_position").map { requireNotNull(it.single()) }.joinToString(",")
            val requestsBeforeV15 = rows(connection,"select $requestColumns from trackit.requests order by id")
            val migrationsBeforeV15 = rows(connection,"select version,checksum,installed_on from trackit.flyway_schema_history order by installed_rank")
            assertThat(flyway("15").migrate().migrationsExecuted).isEqualTo(1)
            assertThat(rows(connection,"select $requestColumns from trackit.requests order by id")).isEqualTo(requestsBeforeV15)
            assertThat(rows(connection,"select count(*) from trackit.requests where approval_requested_by_user_id is not null")).isEqualTo(listOf(listOf("0")))
            assertThat(rows(connection,"select version,checksum,installed_on from trackit.flyway_schema_history where version <> '15' order by installed_rank")).isEqualTo(migrationsBeforeV15)
            org.junit.jupiter.api.assertThrows<java.sql.SQLException> { execute("update trackit.requests set status='PENDING_APPROVAL' where id=?", support) }
            execute("update trackit.requests set status='PENDING_APPROVAL',approval_requested_by_user_id=?,approval_manager_id=? where id=?",oldManager,currentManager,support)
            org.junit.jupiter.api.assertThrows<java.sql.SQLException> { execute("update trackit.requests set status='IN_PROGRESS' where id=?",support) }
            assertThat(flyway("15").migrate().migrationsExecuted).isZero()
            assertThat(flyway("15").validateWithResult().validationSuccessful).isTrue()
            val assignmentColumns = rows(connection,"select column_name from information_schema.columns where table_schema='trackit' and table_name='asset_assignments' order by ordinal_position").map { requireNotNull(it.single()) }.joinToString(",")
            val beforeClosures = rows(connection,"select $assignmentColumns from trackit.asset_assignments order by id")
            assertThat(flyway("16").migrate().migrationsExecuted).isEqualTo(1)
            assertThat(rows(connection,"select $assignmentColumns from trackit.asset_assignments order by id")).isEqualTo(beforeClosures)
            assertThat(rows(connection,"select count(*) from trackit.asset_assignments where closure_reason is not null")).isEqualTo(listOf(listOf("0")))
            assertThat(flyway("16").migrate().migrationsExecuted).isZero()
            assertThat(flyway("16").validateWithResult().validationSuccessful).isTrue()


        }
    }

    private fun rows(connection: Connection, sql: String): List<List<String?>> = connection.createStatement().use { statement ->
        statement.executeQuery(sql).use { result -> buildList {
            while (result.next()) add((1..result.metaData.columnCount).map { result.getObject(it)?.toString() })
        } }
    }
}
