package com.trackit.api

import com.trackit.api.auth.RecoveryEmailLinks
import com.trackit.api.auth.RecoveryTokenCipher
import com.trackit.api.identity.RoleName
import com.trackit.api.imports.AssetImportService
import com.trackit.api.imports.ExcelInventoryFile
import com.trackit.api.mail.EmailGateway
import com.trackit.api.security.*
import org.assertj.core.api.Assertions.*
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.EnumSource
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.databind.ObjectMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Clock
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties=["trackit.mail.enabled=true","trackit.mail.username=test-only","trackit.mail.from=sender@example.invalid","trackit.mail.web-origin=https://trackit.uno","trackit.mail.password-file=/tmp/not-read-by-mocked-gateway","trackit.mail.initial-delay-ms=86400000","trackit.push.enabled=false"])
@ExtendWith(OutputCaptureExtension::class)
class SecurityControlsIntegrationTest {
    @Autowired lateinit var jdbc:JdbcTemplate
    @Autowired lateinit var flyway:org.flywaydb.core.Flyway
    @Autowired lateinit var mapper:ObjectMapper
    @Autowired lateinit var passwords:PasswordEncoder
    @Autowired lateinit var limits:RateLimits
    @Autowired lateinit var store:RateLimitStore
    @Autowired lateinit var events:SecurityEvents
    @Autowired lateinit var links:RecoveryEmailLinks
    @Autowired lateinit var cipher:RecoveryTokenCipher
    @Autowired lateinit var imports:AssetImportService
    @Autowired lateinit var auth:com.trackit.api.auth.AuthService
    @Autowired lateinit var queue:com.trackit.api.mail.EmailQueue
    @Autowired lateinit var tx:PlatformTransactionManager
    @MockitoBean lateinit var gateway:EmailGateway
    @MockitoSpyBean lateinit var excel:ExcelInventoryFile
    @Value("\${local.server.port}") var port:Int=0
    private val client=HttpClient.newHttpClient()
    private val users=mutableListOf<Person>()
    private val tokens=mutableMapOf<UUID,String>()
    private val requests=mutableListOf<UUID>()
    @AfterEach fun cleanup() {
        org.mockito.Mockito.reset(excel)
        requests.forEach {
            jdbc.update("delete from trackit.request_comments where request_id=?",it)
            jdbc.update("delete from trackit.request_assets where request_id=?",it)
            jdbc.update("delete from trackit.request_items where request_id=?",it)
            jdbc.update("delete from trackit.requests where id=?",it)
        }
        users.forEach { u ->
            jdbc.update("delete from trackit.email_deliveries where password_reset_id in (select id from trackit.password_resets where user_id=? or requested_by_user_id=?)",u.id,u.id)
            jdbc.update("delete from trackit.password_resets where user_id=? or requested_by_user_id=?",u.id,u.id)
            jdbc.update("delete from trackit.notifications where user_id=?",u.id)
            jdbc.update("delete from trackit.device_tokens where user_id=?",u.id)
            jdbc.update("delete from trackit.asset_import_batches where user_id=?",u.id)
            jdbc.update("delete from trackit.auth_refresh_tokens where session_id in (select id from trackit.auth_sessions where user_id=?)",u.id)
            jdbc.update("delete from trackit.auth_sessions where user_id=?",u.id)
            flyway.configuration.dataSource.connection.use { connection ->
                connection.prepareStatement("delete from trackit.audit_logs where user_id=?").use { it.setObject(1,u.id);it.executeUpdate() }
            }
            jdbc.update("delete from trackit.user_roles where user_id=?",u.id)
            jdbc.update("delete from trackit.users where id=?",u.id)
        }
        jdbc.update("delete from trackit.security_rate_limits")
    }
    @Test fun `request quota is shared between web and mobile aliases and isolated per user`() {
        val user=person(RoleName.EMPLOYEE);person(RoleName.ADMIN)
        repeat(30) { n ->
            val response=call("POST",if(n%2==0) "/me/requests" else "/requests", mapOf("type" to "SUPPORT","title" to "Isolated quota $n","description" to "Security fixture"),user)
            assertThat(response.statusCode()).isEqualTo(201);requests.add(UUID.fromString(body(response)["id"] as String))
        }
        val denied=call("POST","/me/requests",mapOf("type" to "SUPPORT","title" to "Blocked","description" to "Security fixture"),user)
        assertThat(denied.statusCode()).isEqualTo(429)
        assertThat(denied.headers().firstValue("Retry-After").orElse("")).isEqualTo("300")
        val other=person(RoleName.EMPLOYEE)
        val accepted=call("POST","/requests",mapOf("type" to "SUPPORT","title" to "Other account","description" to "Security fixture"),other)
        assertThat(accepted.statusCode()).isEqualTo(201);requests.add(UUID.fromString(body(accepted)["id"] as String))
    }
    @Test fun `comment quota spans personal and shared paths`() {
        val user=person(RoleName.EMPLOYEE)
        val response=call("POST","/me/requests",mapOf("type" to "SUPPORT","title" to "Comment fixture","description" to "Security fixture"),user)
        val id=UUID.fromString(body(response)["id"] as String).also(requests::add)
        repeat(10) { n -> assertThat(call("POST",if(n%2==0) "/requests/$id/comments" else "/me/requests/$id/comments",mapOf("body" to "Message $n"),user).statusCode()).isEqualTo(201) }
        assertThat(call("POST","/me/requests/$id/comments",mapOf("body" to "Limit"),user).statusCode()).isEqualTo(429)
        assertThat(jdbc.queryForObject("select count(*) from trackit.request_comments where request_id=?",Long::class.java,id)).isEqualTo(10)
    }
    @Test fun `device limit preserves updates and allows replacement after disabling`() {
        val user=person(RoleName.EMPLOYEE);val ids=mutableListOf<String>()
        repeat(5) {
            val response=call("PUT","/me/devices/${UUID.randomUUID()}",mapOf("platform" to "ANDROID","token" to "native-test-${UUID.randomUUID()}"),user)
            assertThat(response.statusCode()).isEqualTo(200);ids.add(body(response)["id"] as String)
        }
        assertThat(call("PUT","/me/devices/${UUID.randomUUID()}",mapOf("platform" to "ANDROID","token" to "native-test-${UUID.randomUUID()}"),user).statusCode()).isEqualTo(429)
        assertThat(call("DELETE","/me/devices/${ids.first()}",actor=user).statusCode()).isEqualTo(204)
        assertThat(call("PUT","/me/devices/${UUID.randomUUID()}",mapOf("platform" to "ANDROID","token" to "native-test-${UUID.randomUUID()}"),user).statusCode()).isEqualTo(200)
    }
    @Test fun `persistent account limit survives different IPs and service instances`() {
        val email="isolated-${UUID.randomUUID()}@example.invalid"
        repeat(20) { n -> limits.login(email,"192.0.2.${n/5+1}") }
        assertThatThrownBy { limits.login(email,"192.0.2.99") }.isInstanceOf(com.trackit.api.exception.ApiFailure::class.java)
        val key="persist-${UUID.randomUUID()}";val budget=RateBudget(key,1,300)
        assertThat(store.take(listOf(budget))).isTrue()
        assertThat(RateLimitStore(jdbc,events,Clock.systemUTC()).take(listOf(budget))).isFalse()
        assertThat(jdbc.queryForObject("select count(*) from trackit.security_rate_limits where key_hash like ?",Long::class.java,"%")!!).isGreaterThan(0)
    }
    @Test fun `concurrent budgets admit exactly the configured number`() {
        val executor=Executors.newFixedThreadPool(8);val key="concurrent-${UUID.randomUUID()}"
        try {
            val results=(1..12).map { executor.submit<Boolean> { store.take(listOf(RateBudget(key,5,300))) } }.map { it.get(15,TimeUnit.SECONDS) }
            assertThat(results.count { it }).isEqualTo(5)
        } finally { executor.shutdownNow() }
    }
    @Test fun `session cap prevents additional sessions without invalidating existing access`() {
        val user=person(RoleName.EMPLOYEE)
        val input=com.trackit.api.auth.LoginInput(user.email,user.password,com.trackit.api.auth.ClientType.MOBILE)
        repeat(20) { auth.login(input) }
        val failure=catchThrowable { auth.login(input) } as com.trackit.api.exception.ApiFailure
        assertThat(failure.status).isEqualTo(429)
        assertThat(jdbc.queryForObject("select count(*) from trackit.auth_sessions where user_id=? and revoked_at is null",Long::class.java,user.id)).isEqualTo(20)
    }
    @Test fun `refresh rotations share an account quota`() {
        val user=person(RoleName.EMPLOYEE)
        var issued=auth.login(com.trackit.api.auth.LoginInput(user.email,user.password,com.trackit.api.auth.ClientType.MOBILE))
        repeat(60) {
            limits.refresh(issued.rawRefreshToken,"192.0.2.25")
            issued=requireNotNull(auth.refresh(issued.rawRefreshToken,com.trackit.api.auth.ClientType.MOBILE))
        }
        val failure=catchThrowable { limits.refresh(issued.rawRefreshToken,"192.0.2.26") } as com.trackit.api.exception.ApiFailure
        assertThat(failure.status).isEqualTo(429)
    }
    @Test fun `recovery is encrypted delivered only through mail single use and revokes sessions`(output:CapturedOutput) {
        val admin=person(RoleName.ADMIN);val user=person(RoleName.EMPLOYEE);val oldToken=token(user)
        val requested=call("PUT","/users/${user.id}/password",mapOf("currentPassword" to admin.password),admin)
        assertThat(requested.statusCode()).isEqualTo(204);assertThat(requested.body()).isEmpty()
        val claim=requireNotNull(queue.claim())
        assertThat(claim.passwordResetId).isNotNull()
        assertThat(claim.notificationId).isNull()
        assertThat(claim.recipient).isEqualTo(user.email)
        assertThat(queue.eligible(claim.id)).isTrue()
        queue.finish(claim,com.trackit.api.mail.EmailOutcome(com.trackit.api.mail.EmailResult.SENT))
        val id=jdbc.queryForObject("select id from trackit.password_resets where user_id=?",UUID::class.java,user.id)!!
        val link=links.link(id);val raw=link.substringAfter("#token=")
        assertThat(link).startsWith("https://trackit.uno/restablecer-contrasena#token=")
        assertThat(jdbc.queryForObject("select token_ciphertext from trackit.password_resets where id=?",String::class.java,id)).doesNotContain(raw)
        assertThat(jdbc.queryForObject("select token_hash from trackit.password_resets where id=?",String::class.java,id)).isEqualTo(cipher.hash(raw))
        assertThat(call("GET","/me",bearer=oldToken).statusCode()).isEqualTo(200)
        val next="OwnerOnly-${UUID.randomUUID()}!9"
        assertThat(confirm(raw,next).statusCode()).isEqualTo(204)
        assertThat(call("GET","/me",bearer=oldToken).statusCode()).isEqualTo(401)
        assertThat(confirm(raw,next).statusCode()).isEqualTo(400)
        assertThat(login(user,next).statusCode()).isEqualTo(200)
        assertThat(login(user,user.password).statusCode()).isEqualTo(401)
        assertThat(jdbc.queryForObject("select token_ciphertext from trackit.password_resets where id=?",String::class.java,id)).isNull()
        assertThat(output.all).doesNotContain(raw,admin.password,next,user.email)
        assertThat(output.all).contains("PASSWORD_RESET_REQUESTED","PASSWORD_RESET_COMPLETED")
    }
    @ParameterizedTest @EnumSource(RoleName::class)
    fun `recovery reauthenticates and enforces the actor target matrix`(role:RoleName) {
        val actor=person(role)
        for(targetRole in RoleName.entries) {
            val target=person(targetRole)
            val allowed=(role==RoleName.ADMIN && targetRole!=RoleName.ADMIN)||(role==RoleName.IT_SUPPORT && targetRole in setOf(RoleName.HR,RoleName.MANAGER,RoleName.EMPLOYEE))
            val response=call("PUT","/users/${target.id}/password",mapOf("currentPassword" to actor.password),actor)
            assertThat(response.statusCode()).describedAs("%s recovering %s",role,targetRole).isEqualTo(if(allowed)204 else 403)
        }
        if(role in setOf(RoleName.ADMIN,RoleName.IT_SUPPORT)) {
            val target=person(RoleName.EMPLOYEE)
            assertThat(call("PUT","/users/${target.id}/password",mapOf("currentPassword" to "Incorrect9!"),actor).statusCode()).isEqualTo(403)
            assertThat(call("PUT","/users/${actor.id}/password",mapOf("currentPassword" to actor.password),actor).statusCode()).isEqualTo(409)
        }
    }
    @ParameterizedTest @ValueSource(strings=["expired","email","inactive","role","password"])
    fun `account changes and expiry invalidate recovery`(scenario:String) {
        val admin=person(RoleName.ADMIN);val user=person(RoleName.EMPLOYEE)
        assertThat(call("PUT","/users/${user.id}/password",mapOf("currentPassword" to admin.password),admin).statusCode()).isEqualTo(204)
        val id=jdbc.queryForObject("select id from trackit.password_resets where user_id=?",UUID::class.java,user.id)!!
        val raw=links.link(id).substringAfter("#token=")
        when(scenario) {
            "expired" -> jdbc.update("update trackit.password_resets set created_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' where id=?",id)
            "email" -> jdbc.update("update trackit.users set email=? where id=?","changed-${UUID.randomUUID()}@example.invalid",user.id)
            "inactive" -> jdbc.update("update trackit.users set status='INACTIVE' where id=?",user.id)
            "role" -> jdbc.update("update trackit.user_roles set role_id=(select id from trackit.roles where name='HR') where user_id=?",user.id)
            else -> jdbc.update("update trackit.users set password_hash=? where id=?",passwords.encode("ChangedOnly42!"),user.id)
        }
        assertThat(confirm(raw,"ReplacementOnly42!").statusCode()).isEqualTo(400)
    }
    @Test fun `recovery rejects weak passwords missing origin and incorrect confirmations`() {
        val admin=person(RoleName.ADMIN);val user=person(RoleName.EMPLOYEE)
        assertThat(call("PUT","/users/${user.id}/password",mapOf("currentPassword" to admin.password),admin).statusCode()).isEqualTo(204)
        val id=jdbc.queryForObject("select id from trackit.password_resets where user_id=?",UUID::class.java,user.id)!!
        val raw=links.link(id).substringAfter("#token=")
        assertThat(confirm(raw,"weak").statusCode()).isEqualTo(400)
        assertThat(call("POST","/auth/password-reset/confirm",mapOf("token" to raw,"newPassword" to "ReplacementOnly42!")).statusCode()).isEqualTo(403)
        assertThat(call("PUT","/users/${user.id}/password",mapOf("currentPassword" to admin.password),admin).statusCode()).isEqualTo(429)
    }
    @Test fun `excel parsing holds neither a transaction nor the global write lock`() {
        val admin=person(RoleName.ADMIN);val bytes=imports.template(admin.id)
        val entered=CountDownLatch(1);val release=CountDownLatch(1);val transactional=java.util.concurrent.atomic.AtomicBoolean(true)
        org.mockito.Mockito.doAnswer { invocation -> transactional.set(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive());entered.countDown();check(release.await(10,TimeUnit.SECONDS));invocation.callRealMethod() }
            .`when`(excel).parse(bytes,"fixture.xlsx")
        val executor=Executors.newSingleThreadExecutor()
        try {
            val future=executor.submit { runCatching { imports.preview(admin.id,bytes,"fixture.xlsx",null,null) } }
            check(entered.await(10,TimeUnit.SECONDS))
            assertThat(transactional.get()).isFalse()
            val free=TransactionTemplate(tx).execute { jdbc.queryForObject("select pg_try_advisory_xact_lock(7469262)",Boolean::class.java) }
            assertThat(free).isTrue();release.countDown();future.get(10,TimeUnit.SECONDS)
        } finally { release.countDown();executor.shutdownNow() }
    }
    private fun person(role:RoleName):Person {
        val user=Person(UUID.randomUUID(),"security-${UUID.randomUUID()}@example.invalid","Fixture-${UUID.randomUUID()}!9")
        users.add(user)
        jdbc.update("insert into trackit.users(id,first_name,last_name,email,password_hash,status,created_at,updated_at) values (?,'Security','Fixture',?,?,'ACTIVE',now(),now())",user.id,user.email,passwords.encode(user.password))
        jdbc.update("insert into trackit.user_roles(id,user_id,role_id,created_at) select ?,?,id,now() from trackit.roles where name=?",UUID.randomUUID(),user.id,role.name)
        return user
    }
    private fun token(user:Person)=tokens.getOrPut(user.id) { body(login(user,user.password))["accessToken"] as String }
    private fun login(user:Person,password:String)=call("POST","/auth/login",mapOf("email" to user.email,"password" to password,"clientType" to "MOBILE"))
    private fun confirm(token:String,password:String)=call("POST","/auth/password-reset/confirm",mapOf("token" to token,"newPassword" to password),headers=mapOf("Origin" to "http://localhost:5173","X-Trackit-CSRF" to "1"))
    private fun call(method:String,path:String,input:Any?=null,actor:Person?=null,bearer:String?=null,headers:Map<String,String> = emptyMap()):HttpResponse<String> {
        val builder=HttpRequest.newBuilder(URI.create("http://localhost:$port/api/v1$path"))
        val jwt=bearer?:actor?.let(::token);if(jwt!=null)builder.header("Authorization","Bearer $jwt")
        headers.forEach { (key,value)->builder.header(key,value) }
        if(input!=null)builder.header("Content-Type","application/json")
        builder.method(method,if(input==null)HttpRequest.BodyPublishers.noBody() else HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(input)))
        return client.send(builder.build(),HttpResponse.BodyHandlers.ofString())
    }
    private fun body(response:HttpResponse<String>):Map<*,*> = mapper.readValue(response.body(),Map::class.java)
    private class Person(val id:UUID,val email:String,val password:String)
}
