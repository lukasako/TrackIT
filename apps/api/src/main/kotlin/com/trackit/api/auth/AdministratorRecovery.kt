package com.trackit.api.auth

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.IdentityWriteLock
import com.trackit.api.identity.RoleName
import com.trackit.api.identity.UserRepository
import com.trackit.api.identity.UserRoleRepository
import com.trackit.api.identity.UserStatus
import com.trackit.api.traceability.AuditEntityType
import com.trackit.api.traceability.AuditLog
import com.trackit.api.traceability.AuditLogRepository
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.SpringApplication
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.annotation.Profile
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.Locale
import kotlin.system.exitProcess

@Service
class AdministratorRecovery(
    private val users: UserRepository,
    private val roles: UserRoleRepository,
    private val sessions: AuthSessionRepository,
    private val events: AuditLogRepository,
    private val passwords: PasswordEncoder,
    private val auth: AuthService,
    private val identityLock: IdentityWriteLock,
    private val clock: Clock
) {
    @Transactional
    fun recover(email: String, password: String) {
        auth.validatePassword(password)
        identityLock.acquire()
        val user = users.findLockedByEmail(email.trim().lowercase(Locale.ROOT))
            ?: throw ApiFailure(404, "RECOVERY_TARGET_INVALID", "Se requiere una cuenta ADMIN activa existente.")
        if (user.status != UserStatus.ACTIVE || roles.findByUser_Id(user.id)?.role?.name != RoleName.ADMIN) {
            throw ApiFailure(409, "RECOVERY_TARGET_INVALID", "Se requiere una cuenta ADMIN activa existente.")
        }
        val now = clock.instant()
        check(users.updatePasswordHash(user.id, requireNotNull(passwords.encode(password)), now) == 1)
        sessions.revokeAll(user.id, now)
        events.save(AuditLog(actor = user, entityType = AuditEntityType.USER, entityId = user.id,
            action = "USER_PASSWORD_RECOVERED", result = "SUCCESS",
            description = "Acceso administrativo recuperado desde la consola del servidor; sesiones revocadas."))
    }
}

@Component
@Profile("admin-recovery")
class AdministratorRecoveryRunner(
    private val recovery: AdministratorRecovery,
    private val context: ConfigurableApplicationContext,
    @Value("\${RECOVERY_EMAIL:}") private val email: String,
    @Value("\${RECOVERY_PASSWORD:}") private val password: String
) : ApplicationRunner {
    override fun run(args: ApplicationArguments) {
        recovery.recover(email, password)
        println("Contraseña del ADMIN actualizada y sesiones anteriores revocadas.")
        exitProcess(SpringApplication.exit(context))
    }
}
