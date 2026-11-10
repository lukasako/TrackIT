package com.trackit.api

import com.trackit.api.assignments.AssetAssignment
import com.trackit.api.assignments.AssetAssignmentRepository
import com.trackit.api.identity.*
import com.trackit.api.inventory.*
import com.trackit.api.locations.*
import com.trackit.api.traceability.*
import jakarta.persistence.EntityManager
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.dao.DataAccessException
import org.springframework.data.domain.PageRequest
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.sql.SQLException
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.sql.DataSource

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Transactional
class CorePersistenceTest {
    @Autowired lateinit var users: UserRepository
    @Autowired lateinit var userRoles: UserRoleRepository
    @Autowired lateinit var roles: RoleRepository
    @Autowired lateinit var locations: LocationRepository
    @Autowired lateinit var categories: AssetCategoryRepository
    @Autowired lateinit var assets: AssetRepository
    @Autowired lateinit var assignments: AssetAssignmentRepository
    @Autowired lateinit var documents: AssetDocumentRepository
    @Autowired lateinit var events: AuditLogRepository
    @Autowired lateinit var entityManager: EntityManager
    @Autowired lateinit var jdbc: JdbcTemplate
    @Autowired lateinit var dataSource: DataSource
    @Autowired lateinit var transactionManager: PlatformTransactionManager

    private val instant = Instant.parse("2026-01-01T10:00:00Z")
    private val assignmentSql = """
        insert into trackit.asset_assignments
        (id, asset_id, user_id, assigned_by_user_id, assigned_at, assigned_condition, created_at)
        values (?, ?, ?, ?, ?, 'GOOD', ?)
    """.trimIndent()

    @Test
    fun `entities round trip with relationships and separate asset condition`() {
        val fixture = fixture()
        val role = roles.findByName(RoleName.EMPLOYEE)!!
        userRoles.saveAndFlush(UserRole(user = fixture.user, role = role))
        val assignment = assignments.saveAndFlush(
            AssetAssignment(asset = fixture.asset, user = fixture.user, assignedBy = fixture.user,
                assignedCondition = AssetCondition.GOOD, assignedAt = instant)
        )
        val document = documents.saveAndFlush(
            AssetDocument(asset = fixture.asset, fileName = "test-reference.txt", fileUrl = "private/test-reference",
                documentType = DocumentType.OTHER, uploadedBy = fixture.user)
        )
        jdbc.update("insert into trackit.asset_renewals(id,asset_id,due_date,recorded_by_user_id,created_at) values (?,?,?::date,?,now())",UUID.randomUUID(),fixture.asset.id,"2027-01-01",fixture.user.id)
        entityManager.clear()
        val loaded = assets.findById(fixture.asset.id).orElseThrow()
        assertThat(loaded.status).isEqualTo(AssetStatus.ACTIVE)
        assertThat(loaded.condition).isEqualTo(AssetCondition.GOOD)
        assertThat(loaded.renewalDate).isEqualTo(LocalDate.of(2027, 1, 1))
        assertThat(loaded.category.id).isEqualTo(fixture.category.id)
        assertThat(loaded.location.id).isEqualTo(fixture.location.id)
        assertThat(users.findByEmail(fixture.user.email)?.id).isEqualTo(fixture.user.id)
        assertThat(userRoles.findByUser_Id(fixture.user.id)?.role?.name).isEqualTo(RoleName.EMPLOYEE)
        assertThat(assignments.findByAsset_IdAndReturnedAtIsNull(fixture.asset.id)?.id).isEqualTo(assignment.id)
        assertThat(documents.findById(document.id).orElseThrow().uploadedBy.id).isEqualTo(fixture.user.id)
    }

    @Test
    fun `a user cannot have two different roles simultaneously`() {
        val user = fixture().user
        userRoles.saveAndFlush(UserRole(user = user, role = roles.findByName(RoleName.EMPLOYEE)!!))
        assertSqlState("23505") {
            jdbc.update("insert into trackit.user_roles (id, user_id, role_id, created_at) values (?, ?, ?, ?)",
                UUID.randomUUID(), user.id, roles.findByName(RoleName.MANAGER)!!.id, java.sql.Timestamp.from(instant))
        }
    }

    @Test
    fun `email normalization and uniqueness are enforced by PostgreSQL`() {
        val user = fixture().user
        assertSqlState("23505") {
            jdbc.update("insert into trackit.users (id, first_name, last_name, email, password_hash, status, created_at, updated_at) " +
                "select ?, first_name, last_name, email, password_hash, status, created_at, updated_at from trackit.users where id = ?",
                UUID.randomUUID(), user.id)
        }
    }

    @Test
    fun `noncanonical emails cannot bypass uniqueness`() {
        val user = fixture().user
        assertSqlState("23514") {
            jdbc.update("update trackit.users set email = upper(email) where id = ?", user.id)
        }
    }

    @Test
    fun `categories do not duplicate when capitalization or whitespace changes`() {
        val category = fixture().category
        assertSqlState("23505") {
            jdbc.update("insert into trackit.asset_categories (id, name, created_at) values (?, ?, ?)",
                UUID.randomUUID(), " ${category.name.uppercase()} ", java.sql.Timestamp.from(instant))
        }
    }

    @Test
    fun `optional serial numbers can repeat null while present values must be unique`() {
        val fixture = fixture()
        assets.saveAndFlush(asset(fixture.location, fixture.category, null))
        assets.saveAndFlush(asset(fixture.location, fixture.category, null))
        val serial = "serial-${UUID.randomUUID()}"
        val original = assets.saveAndFlush(asset(fixture.location, fixture.category, serial))
        assertSqlState("23505") {
            jdbc.update("update trackit.assets set serial_number = ? where id = ?", " ${serial.uppercase()} ", fixture.asset.id)
        }
        assertThat(original.id).isNotNull()
    }

    @Test
    fun `assignment history survives a physical return and new assignment`() {
        val fixture = fixture()
        val first = assignments.saveAndFlush(AssetAssignment(asset = fixture.asset, user = fixture.user,
            assignedBy = fixture.user, assignedCondition = AssetCondition.GOOD, assignedAt = instant))
        jdbc.update("update trackit.asset_assignments set returned_at = ?, returned_condition = 'FAIR', returned_by_user_id = ? where id = ?",
            java.sql.Timestamp.from(instant.plusSeconds(60)), fixture.user.id, first.id)
        entityManager.clear()
        val second = assignments.saveAndFlush(AssetAssignment(asset = fixture.asset, user = fixture.user,
            assignedBy = fixture.user, assignedCondition = AssetCondition.FAIR, assignedAt = instant.plusSeconds(120)))
        entityManager.clear()
        assertThat(assignments.findById(first.id).orElseThrow().returnedCondition).isEqualTo(AssetCondition.FAIR)
        assertThat(assignments.findByAsset_IdAndReturnedAtIsNull(fixture.asset.id)?.id).isEqualTo(second.id)
        assertThat(jdbc.queryForObject("select count(*) from trackit.asset_assignments where asset_id = ?", Long::class.java, fixture.asset.id))
            .isEqualTo(2)
    }

    @ParameterizedTest
    @ValueSource(booleans = [true, false])
    fun `incomplete returns and backward dates are rejected`(backwardDate: Boolean) {
        val fixture = fixture()
        val assignment = assignments.saveAndFlush(AssetAssignment(asset = fixture.asset, user = fixture.user,
            assignedBy = fixture.user, assignedCondition = AssetCondition.GOOD, assignedAt = instant))
        assertSqlState("23514") {
            if (backwardDate) {
                jdbc.update("update trackit.asset_assignments set returned_at = ?, returned_condition = 'GOOD', returned_by_user_id = ? where id = ?",
                    java.sql.Timestamp.from(instant.minusSeconds(60)), fixture.user.id, assignment.id)
            } else {
                jdbc.update("update trackit.asset_assignments set returned_at = ? where id = ?",
                    java.sql.Timestamp.from(instant.plusSeconds(60)), assignment.id)
            }
        }
    }

    @Test
    fun `history prevents deleting the assigned user`() {
        val fixture = fixture()
        assignments.saveAndFlush(AssetAssignment(asset = fixture.asset, user = fixture.user,
            assignedBy = fixture.user, assignedCondition = AssetCondition.GOOD, assignedAt = instant))
        assertSqlState("23503") { jdbc.update("delete from trackit.users where id = ?", fixture.user.id) }
    }

    @Test
    fun `coordinates must be valid pairs`() {
        val location = fixture().location
        assertSqlState("23514") {
            jdbc.update("update trackit.locations set latitude = 95, longitude = 0 where id = ?", location.id)
        }
    }

    @Test
    fun `audit events are scoped chronologically to a resource`() {
        val fixture = fixture()
        val firstId = UUID.fromString("00000000-0000-0000-0000-000000000010")
        val secondId = UUID.fromString("00000000-0000-0000-0000-000000000020")
        for (id in listOf(secondId, firstId)) {
            events.save(AuditLog(id = id, actor = fixture.user, entityType = AuditEntityType.ASSET,
                entityId = fixture.asset.id, action = "ASSET_CONDITION_CHANGED", result = "SUCCESS", createdAt = instant))
        }
        events.save(AuditLog(actor = fixture.user, entityType = AuditEntityType.USER,
            entityId = fixture.user.id, action = "USER_CREATED", result = "SUCCESS", createdAt = instant))
        entityManager.flush()
        entityManager.clear()
        val history = events.findByEntityTypeAndEntityIdOrderByCreatedAtAscIdAsc(
            AuditEntityType.ASSET, fixture.asset.id, PageRequest.of(0, 10))
        assertThat(history.content.map { it.id }).containsExactly(firstId, secondId)
        assertThat(history.totalElements).isEqualTo(2)
    }

    @ParameterizedTest
    @ValueSource(strings = ["update trackit.audit_logs set result = 'CHANGED'", "delete from trackit.audit_logs", "truncate trackit.audit_logs"])
    fun `runtime cannot modify or erase audit events`(sql: String) {
        assertSqlState("42501") { jdbc.execute(sql) }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    fun `concurrent assignments allow exactly one active assignment`() {
        val fixture = TransactionTemplate(transactionManager).execute { fixture() }
        val ready = CountDownLatch(2)
        val executor = Executors.newFixedThreadPool(2)
        try {
            val futures = (1..2).map {
                executor.submit<String> {
                    dataSource.connection.use { connection ->
                        connection.autoCommit = false
                        try {
                            connection.createStatement().use { it.execute("set local lock_timeout = '5s'") }
                            connection.prepareStatement(assignmentSql).use { statement ->
                                statement.setObject(1, UUID.randomUUID())
                                statement.setObject(2, fixture.asset.id)
                                statement.setObject(3, fixture.user.id)
                                statement.setObject(4, fixture.user.id)
                                statement.setTimestamp(5, java.sql.Timestamp.from(instant))
                                statement.setTimestamp(6, java.sql.Timestamp.from(instant))
                                ready.countDown()
                                check(ready.await(10, TimeUnit.SECONDS))
                                statement.executeUpdate()
                            }
                            connection.commit()
                            "COMMITTED"
                        } catch (exception: SQLException) {
                            connection.rollback()
                            exception.sqlState
                        }
                    }
                }
            }
            assertThat(futures.map { it.get(20, TimeUnit.SECONDS) }).containsExactlyInAnyOrder("COMMITTED", "23505")
            assertThat(jdbc.queryForObject("select count(*) from trackit.asset_assignments where asset_id = ? and returned_at is null",
                Long::class.java, fixture.asset.id)).isEqualTo(1)
        } finally {
            executor.shutdownNow()
            check(executor.awaitTermination(10, TimeUnit.SECONDS))
            TransactionTemplate(transactionManager).executeWithoutResult {
                jdbc.update("delete from trackit.asset_assignments where asset_id = ?", fixture.asset.id)
                jdbc.update("delete from trackit.assets where id = ?", fixture.asset.id)
                jdbc.update("delete from trackit.asset_categories where id = ?", fixture.category.id)
                jdbc.update("delete from trackit.users where id = ?", fixture.user.id)
                jdbc.update("delete from trackit.locations where id = ?", fixture.location.id)
            }
        }
    }

    private fun fixture(): Fixture {
        val location = locations.saveAndFlush(Location(name = "Test office", type = LocationType.OFFICE,
            country = "Test", province = "Test", city = "Test", address = "Test", status = "ACTIVE"))
        val category = categories.saveAndFlush(AssetCategory(name = "Test-${UUID.randomUUID()}"))
        val user = users.saveAndFlush(User(firstName = "Test", lastName = "User",
            email = "test-${UUID.randomUUID()}@example.invalid",
            passwordHash = requireNotNull(BCryptPasswordEncoder(4).encode(UUID.randomUUID().toString())), location = location))
        return Fixture(location, category, user, assets.saveAndFlush(asset(location, category, null)))
    }

    private fun asset(location: Location, category: AssetCategory, serial: String?) = Asset(
        assetTag = "TEST-${UUID.randomUUID()}", name = "Test asset", model = "Test model", serialNumber = serial,
        condition = AssetCondition.GOOD, category = category, location = location)

    private fun assertSqlState(expected: String, action: () -> Unit) {
        val exception = assertThrows(DataAccessException::class.java) { action() }
        assertThat((exception.mostSpecificCause as SQLException).sqlState).isEqualTo(expected)
    }

    private class Fixture(val location: Location, val category: AssetCategory, val user: User, val asset: Asset)
}
