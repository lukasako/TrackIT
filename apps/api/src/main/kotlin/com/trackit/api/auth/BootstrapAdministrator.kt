package com.trackit.api.auth

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.RoleName
import com.trackit.api.identity.RoleRepository
import com.trackit.api.identity.User
import com.trackit.api.identity.UserRepository
import com.trackit.api.identity.UserRole
import com.trackit.api.identity.UserRoleRepository
import com.trackit.api.traceability.AuditEntityType
import com.trackit.api.traceability.AuditLog
import com.trackit.api.traceability.AuditLogRepository
import jakarta.validation.Validator
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.SpringApplication
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.annotation.Profile
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.Locale
import java.util.UUID
import kotlin.system.exitProcess

@Service
class BootstrapAdministrator(
    private val users: UserRepository,
    private val roles: RoleRepository,
    private val userRoles: UserRoleRepository,
    private val events: AuditLogRepository,
    private val passwords: PasswordEncoder,
    private val auth: AuthService,
    private val validator: Validator,
    private val jdbc: JdbcTemplate
) {
    @Transactional
    fun create(firstName: String, lastName: String, email: String, password: String): UUID {
        val validFirstName = com.trackit.api.identity.PersonNames.required(firstName, "El nombre")
        val validLastName = com.trackit.api.identity.PersonNames.required(lastName, "El apellido")
        val normalized = email.trim().lowercase(Locale.ROOT)
        if (firstName.trim().length !in 1..100 || lastName.trim().length !in 1..100 ||
            validator.validate(LoginInput(normalized, password, ClientType.MOBILE)).isNotEmpty()) {
            throw ApiFailure(400, "BOOTSTRAP_INVALID", "Revisá los datos del administrador inicial.")
        }
        auth.validatePassword(password)
        jdbc.execute("select pg_advisory_xact_lock(7469261)")
        if (users.count() != 0L) throw ApiFailure(409, "BOOTSTRAP_CLOSED", "La inicialización solo está disponible antes de crear usuarios.")
        val role = roles.findByName(RoleName.ADMIN) ?: error("Catálogo de roles incompleto.")
        val user = users.saveAndFlush(User(firstName = validFirstName, lastName = validLastName, email = normalized,
            passwordHash = requireNotNull(passwords.encode(password))))
        userRoles.saveAndFlush(UserRole(user = user, role = role))
        events.save(AuditLog(actor = user, entityType = AuditEntityType.USER, entityId = user.id,
            action = "USER_CREATED", result = "SUCCESS", description = "Administrador inicial creado."))
        return user.id
    }
}

@Component
@Profile("bootstrap")
class BootstrapRunner(
    private val bootstrap: BootstrapAdministrator,
    private val context: ConfigurableApplicationContext,
    @Value("\${BOOTSTRAP_FIRST_NAME:}") private val firstName: String,
    @Value("\${BOOTSTRAP_LAST_NAME:}") private val lastName: String,
    @Value("\${BOOTSTRAP_EMAIL:}") private val email: String,
    @Value("\${BOOTSTRAP_PASSWORD:}") private val password: String
) : ApplicationRunner {
    override fun run(args: ApplicationArguments) {
        bootstrap.create(firstName, lastName, email, password)
        println("Administrador inicial creado correctamente.")
        exitProcess(SpringApplication.exit(context))
    }
}
