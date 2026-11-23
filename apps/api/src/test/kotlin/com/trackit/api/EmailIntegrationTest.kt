package com.trackit.api

import com.trackit.api.mail.*
import com.trackit.api.identity.IdentityWriteLock
import com.trackit.api.notifications.NotificationEvents
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

@SpringBootTest(properties=["trackit.mail.enabled=true","trackit.mail.initial-delay-ms=86400000","trackit.mail.username=test-only","trackit.mail.from=sender@example.invalid","trackit.mail.web-origin=https://trackit.uno"])
class EmailIntegrationTest {
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    lateinit var securityRateLimits: com.trackit.api.security.RateLimits

    companion object {
        private val password=java.nio.file.Files.createTempFile("trackit-mail-test-",".secret").also { java.nio.file.Files.writeString(it,"test-only-password") }
        @JvmStatic @DynamicPropertySource fun properties(registry:DynamicPropertyRegistry) { registry.add("trackit.mail.password-file") { password.toString() } }
        @JvmStatic @AfterAll fun removePassword() { java.nio.file.Files.deleteIfExists(password) }
    }
    @Autowired lateinit var jdbc:JdbcTemplate
    @Autowired lateinit var lock:IdentityWriteLock
    @Autowired lateinit var securityEvents:com.trackit.api.security.SecurityEvents
    @Autowired lateinit var tx:PlatformTransactionManager
    private val users=mutableListOf<UUID>()
    private val settings=EmailProperties().apply { enabled=true;monthlyLimit=2;hourlyLimit=2 }
    private val clock=Clock.fixed(Instant.parse("2026-11-12T12:00:00Z"),ZoneOffset.UTC)
    private fun queue(at:Clock=clock)=EmailQueue(jdbc,lock,at,settings,securityEvents)
    private fun <T> transaction(action:()->T):T?=TransactionTemplate(tx).execute { action() }
    private fun user():UUID {
        val id=UUID.randomUUID();users.add(id)
        jdbc.update("insert into trackit.users(id,first_name,last_name,email,password_hash,status,created_at,updated_at) values (?,'Correo','Prueba',?,'unused-test-hash','ACTIVE',now(),now())",id,"mail-$id@example.invalid")
        return id
    }
    private fun emit(user:UUID,service:EmailQueue=queue()):UUID {
        transaction { NotificationEvents(jdbc,service).asset(UUID.randomUUID(),user,UUID.randomUUID(),"TEST",false) }
        return jdbc.queryForObject("select id from trackit.notifications where user_id=? order by created_at desc,id desc limit 1",UUID::class.java,user)!!
    }
    @AfterEach fun clean() {
        users.forEach { jdbc.update("delete from trackit.notifications where user_id=?",it);jdbc.update("delete from trackit.users where id=?",it) }
        jdbc.update("delete from trackit.email_budgets")
    }
    @Test fun `email is transactional and disabled mode does not backfill historical notices`() {
        val person=user();settings.enabled=false;emit(person)
        assertThat(jdbc.queryForObject("select count(*) from trackit.email_deliveries",Long::class.java)).isZero()
        settings.enabled=true
        TransactionTemplate(tx).executeWithoutResult { status -> NotificationEvents(jdbc,queue()).asset(UUID.randomUUID(),person,UUID.randomUUID(),"TEST",false);status.setRollbackOnly() }
        assertThat(jdbc.queryForObject("select count(*) from trackit.email_deliveries",Long::class.java)).isZero()
        val notification=emit(person)
        assertThat(jdbc.queryForObject("select notification_id from trackit.email_deliveries",UUID::class.java)).isEqualTo(notification)
    }
    @Test fun `claim budgets are persistent and replies are fenced by their lease`() {
        val person=user();emit(person);emit(person);emit(person)
        val first=transaction { queue().claim() }!!
        transaction { queue().finish(first,EmailOutcome(EmailResult.SENT)) }
        transaction { queue().finish(first,EmailOutcome(EmailResult.RETRY,"SMTP_451")) }
        assertThat(jdbc.queryForObject("select status from trackit.email_deliveries where id=?",String::class.java,first.id)).isEqualTo("SENT")
        assertThat(transaction { queue().claim() }).isNotNull()
        assertThat(transaction { queue().claim() }).isNull()
        assertThat(jdbc.queryForObject("select sum(attempts) from trackit.email_budgets where bucket like 'MONTH:%'",Long::class.java)).isEqualTo(2)
    }
    @Test fun `changed email and inactive users cancel queued delivery`() {
        val person=user();val notification=emit(person)
        jdbc.update("update trackit.users set email=? where id=?","changed-$person@example.invalid",person)
        assertThat(transaction { queue().claim() }).isNull()
        assertThat(jdbc.queryForObject("select status from trackit.email_deliveries where notification_id=?",String::class.java,notification)).isEqualTo("CANCELLED")
        emit(person);jdbc.update("update trackit.users set status='INACTIVE' where id=?",person)
        assertThat(transaction { queue().claim() }).isNull()
    }
    @Test fun `concurrent workers cannot exceed shared quota or claim the same delivery`() {
        val person=user();repeat(4) { emit(person) }
        val workers=java.util.concurrent.Executors.newFixedThreadPool(4)
        try {
            val results=(1..4).map { workers.submit<EmailClaim?> { transaction { queue().claim() } } }
                .mapNotNull { it.get(10,java.util.concurrent.TimeUnit.SECONDS) }
            assertThat(results).hasSize(2)
            assertThat(results.map { it.id }.toSet()).hasSize(2)
            assertThat(jdbc.queryForObject("select attempts from trackit.email_budgets where bucket like 'MONTH:%'",Int::class.java)).isEqualTo(2)
        } finally { workers.shutdownNow() }
    }
    @Test fun `expired in flight leases become unknown and are never automatically resent`() {
        val person=user();emit(person);val claim=transaction { queue().claim() }!!
        val later=Clock.offset(clock,java.time.Duration.ofMinutes(11))
        assertThat(transaction { queue(later).claim() }).isNull()
        assertThat(jdbc.queryForObject("select status from trackit.email_deliveries where id=?",String::class.java,claim.id)).isEqualTo("UNKNOWN")
        transaction { queue().finish(claim,EmailOutcome(EmailResult.SENT)) }
        assertThat(jdbc.queryForObject("select status from trackit.email_deliveries where id=?",String::class.java,claim.id)).isEqualTo("UNKNOWN")
    }
    @Test fun `temporary rejection retries with delay while unknown outcomes stop`() {
        val person=user();emit(person);val claim=transaction { queue().claim() }!!
        transaction { queue().finish(claim,EmailOutcome(EmailResult.RETRY,"SMTP_451")) }
        assertThat(transaction { queue().claim() }).isNull()
        val next=transaction { queue(Clock.offset(clock,java.time.Duration.ofMinutes(2))).claim() }!!
        transaction { queue().finish(next,EmailOutcome(EmailResult.UNKNOWN,"private address and credentials")) }
        assertThat(jdbc.queryForObject("select last_error from trackit.email_deliveries where id=?",String::class.java,next.id)).isEqualTo("PROVIDER_ERROR")
        assertThat(transaction { queue().claim() }).isNull()
    }
    @Test fun `trial allowance is not renewed when the calendar month changes`() {
        settings.stopAt=Instant.parse("2027-01-01T00:00:00Z")
        val person=user()
        repeat(2) { emit(person);val claim=transaction { queue().claim() }!!;transaction { queue().finish(claim,EmailOutcome(EmailResult.SENT)) } }
        val nextMonth=Clock.fixed(Instant.parse("2026-12-12T12:00:00Z"),ZoneOffset.UTC)
        emit(person,queue(nextMonth))
        assertThat(transaction { queue(nextMonth).claim() }).isNull()
    }
    @Test fun `trial stop date prevents enqueuing or sending and budget resets only in a new UTC bucket`() {
        val person=user();settings.hourlyLimit=1;emit(person);val claim=transaction { queue().claim() }!!
        transaction { queue().finish(claim,EmailOutcome(EmailResult.SENT)) };emit(person)
        assertThat(transaction { queue().claim() }).isNull()
        assertThat(transaction { queue(Clock.offset(clock,java.time.Duration.ofHours(1))).claim() }).isNotNull()
        settings.stopAt=clock.instant();emit(person)
        assertThat(transaction { queue().claim() }).isNull()
        assertThat(jdbc.queryForObject("select count(*) from trackit.email_deliveries",Long::class.java)).isEqualTo(2)
    }
}
