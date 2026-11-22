package com.trackit.api

import org.assertj.core.api.Assertions.assertThat
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import java.sql.DriverManager
import java.util.UUID

@EnabledIfEnvironmentVariable(named = "RUN_OFFBOARDING_UPGRADE_TEST", matches = "true")
class OffboardingSchemaUpgradeTest {
    @Test
    fun `upgrade preserves existing links and historical tasks without fabricating receipts or loss confirmations`() {
        val url = requireNotNull(System.getenv("DB_URL"))
        check(url.contains("db-test:5432/"))
        val password = requireNotNull(System.getenv("DB_MIGRATOR_PASSWORD"))
        DriverManager.getConnection(url, "trackit_migrator", password).use { connection ->
            connection.createStatement().use { statement ->
                statement.executeQuery("select to_regclass('trackit.flyway_schema_history') is null").use { it.next(); check(it.getBoolean(1)) }
            }
        }
        fun flyway(target: String) = Flyway.configure().dataSource(url, "trackit_migrator", password).schemas("trackit").defaultSchema("trackit")
            .locations("classpath:db/migration").target(target).load()
        flyway("16").migrate()
        val user = UUID.randomUUID()
        val category = UUID.randomUUID()
        val location = UUID.randomUUID()
        val asset = UUID.randomUUID()
        val assignment = UUID.randomUUID()
        val open = UUID.randomUUID()
        val completed = UUID.randomUUID()
        DriverManager.getConnection(url, "trackit_migrator", password).use { connection ->
            fun execute(sql: String, vararg values: Any) {
                connection.prepareStatement(sql).use { statement -> values.forEachIndexed { i, value -> statement.setObject(i + 1, value) }; statement.executeUpdate() }
            }
            execute("insert into trackit.users (id,first_name,last_name,email,password_hash,status,created_at,updated_at) values (?,'Test','Upgrade',?,'test-only-hash','ACTIVE',now(),now())", user, "$user@example.invalid")
            execute("insert into trackit.asset_categories (id,name,created_at) values (?, 'Upgrade',now())", category)
            execute("insert into trackit.locations (id,name,type,country,province,city,address,status,created_at) values (?,'Upgrade','OFFICE','Test','Test','Test','Test','ACTIVE',now())", location)
            execute("insert into trackit.assets (id,asset_tag,name,model,status,condition,category_id,location_id,created_at,updated_at) values (?,'UPGRADE','Test','Test','LOST','GOOD',?,?,now(),now())", asset, category, location)
            execute("insert into trackit.asset_assignments (id,asset_id,user_id,assigned_by_user_id,assigned_at,assigned_condition,returned_at,returned_by_user_id,closure_reason,created_at) values (?,?,?,?,now(),'GOOD',now(),?,'ASSET_LOST',now())", assignment, asset, user, user, user)
            for ((id, status) in listOf(open to "IN_PROGRESS", completed to "COMPLETED")) {
                execute("insert into trackit.employee_lifecycles (id,user_id,type,status,start_date,target_date,created_by_user_id,created_at,updated_at,completed_at) values (?,?,'OFFBOARDING',?,current_date,current_date,?,now(),now(),case when ?='COMPLETED' then now() else null end)", id, user, status, user, status)
                execute("insert into trackit.lifecycle_tasks (id,lifecycle_id,code,title,description,required,position) values (?,?,'assets','Recuperar activos','Texto histórico',true,0)", UUID.randomUUID(), id)
                execute("insert into trackit.lifecycle_assignments (id,lifecycle_id,assignment_id) values (?,?,?)", UUID.randomUUID(), id, assignment)
            }
        }
        flyway("17").migrate()
        DriverManager.getConnection(url, "trackit_migrator", password).use { connection ->
            connection.createStatement().use { statement ->
                statement.executeQuery("select count(*) from trackit.lifecycle_assignments where recovery_outcome is null and recovery_reason is null and resolved_at is null and resolved_by_user_id is null").use { it.next(); assertThat(it.getInt(1)).isEqualTo(2) }
                statement.executeQuery("select t.description,l.status from trackit.lifecycle_tasks t join trackit.employee_lifecycles l on l.id=t.lifecycle_id").use {
                    while (it.next()) assertThat(it.getString(1)).isEqualTo(if (it.getString(2) == "COMPLETED") "Texto histórico" else "Registrar la devolución de los activos o documentar las pérdidas con confirmación de ADMIN/Soporte.")
                }
                statement.executeQuery("select closure_reason, returned_condition from trackit.asset_assignments").use { it.next(); assertThat(it.getString(1)).isEqualTo("ASSET_LOST"); assertThat(it.getString(2)).isNull() }
            }
        }
    }
}
