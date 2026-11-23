package com.trackit.api

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import java.sql.DriverManager
import java.sql.SQLException
import java.util.UUID

@EnabledIfEnvironmentVariable(named = "RUN_SECURITY_UPGRADE_TEST", matches = "true")
class SecuritySchemaUpgradeTest {
    @Test
    fun `V18 preserves queued notifications and enforces reset invalidation and exclusive delivery sources`() {
        val url = requireNotNull(System.getenv("DB_URL"))
        check(url.contains("db-test:5432/"))
        val password = requireNotNull(System.getenv("DB_MIGRATOR_PASSWORD"))
        DriverManager.getConnection(url, "trackit_migrator", password).use { connection ->
            connection.createStatement().use { statement ->
                statement.executeQuery("select to_regclass('trackit.flyway_schema_history') is null").use { it.next(); check(it.getBoolean(1)) }
            }
        }
        fun flyway(target: String) = Flyway.configure().dataSource(url, "trackit_migrator", password)
            .schemas("trackit").defaultSchema("trackit").locations("classpath:db/migration").target(target).load()
        flyway("17").migrate()
        val user = UUID.randomUUID()
        val notification = UUID.randomUUID()
        val delivery = UUID.randomUUID()
        DriverManager.getConnection(url, "trackit_migrator", password).use { connection ->
            fun execute(sql: String, vararg values: Any) {
                connection.prepareStatement(sql).use { statement ->
                    values.forEachIndexed { i, value -> statement.setObject(i + 1, value) }
                    statement.executeUpdate()
                }
            }
            execute("insert into trackit.users(id,first_name,last_name,email,password_hash,status,created_at,updated_at) values (?,'Test','Upgrade',?,'test-only-hash','ACTIVE',now(),now())", user, "$user@example.invalid")
            execute("insert into trackit.user_roles(id,user_id,role_id,created_at) select ?,?,id,now() from trackit.roles where name='EMPLOYEE'", UUID.randomUUID(), user)
            execute("insert into trackit.notifications(id,user_id,title,message,type,created_at) values (?,?,'Fixture','Fixture','SYSTEM',now())", notification, user)
            execute("insert into trackit.email_deliveries(id,notification_id,recipient_email,status,next_attempt_at,created_at) values (?,?,?,'PENDING',now(),now())", delivery, notification, "$user@example.invalid")
            flyway("18").migrate()
            connection.prepareStatement("select notification_id,password_reset_id,status from trackit.email_deliveries where id=?").use { statement ->
                statement.setObject(1, delivery)
                statement.executeQuery().use { row ->
                    check(row.next())
                    assertThat(row.getObject(1)).isEqualTo(notification)
                    assertThat(row.getObject(2)).isNull()
                    assertThat(row.getString(3)).isEqualTo("PENDING")
                }
            }
            assertThatThrownBy {
                execute("insert into trackit.email_deliveries(id,recipient_email,status,next_attempt_at,created_at) values (?,?,'PENDING',now(),now())", UUID.randomUUID(), "$user@example.invalid")
            }.isInstanceOf(SQLException::class.java)
            val reset = UUID.randomUUID()
            execute("insert into trackit.password_resets(id,user_id,requested_by_user_id,requested_role,recipient_email,token_hash,token_ciphertext,created_at,expires_at) values (?,?,?,'EMPLOYEE',?,?,'test-only-cipher',now(),now()+interval '30 minutes')", reset, user, user, "$user@example.invalid", "a".repeat(64))
            execute("update trackit.users set status='INACTIVE' where id=?", user)
            connection.prepareStatement("select consumed_at is not null and token_ciphertext is null from trackit.password_resets where id=?").use { statement ->
                statement.setObject(1, reset)
                statement.executeQuery().use { row -> check(row.next());assertThat(row.getBoolean(1)).isTrue() }
            }
        }
        assertThat(flyway("18").migrate().migrationsExecuted).isZero()
    }
}
