# Track IT — Avance del backend

Fecha: 9 de noviembre de 2026. Rama: `codex/backend-foundation`.

El usuario autorizó comenzar la implementación del plan. Se trabaja por entregas verificables; esa autorización no requiere volver a aprobar cada paso rutinario del mismo alcance. Los frontends no se modifican en esta primera entrega.

## Primera entrega

- Backend Kotlin/Spring Boot en `apps/api`, dentro del repositorio existente.
- Gradle Wrapper y build multietapa con Java 21.
- Compose local de API y PostgreSQL con healthchecks y volumen persistente.
- Esquema `trackit`, cuentas separadas para migración y runtime, credenciales fuera de Git.
- Flyway V1 para catálogo de cinco roles, entidad JPA y repositorio correspondientes.
- Hibernate valida el esquema sin modificarlo automáticamente.
- Acceso cerrado salvo endpoints mínimos de salud; sin usuarios ni credenciales demo.
- Pruebas contra PostgreSQL real en un proyecto Compose aislado y temporal.

## Validación

- Compilación bootJar con Java 21: correcta.
- Configuración Compose de desarrollo y pruebas: válida.
- Wrapper JAR y distribución Gradle contrastados con los checksums oficiales.
- Seis pruebas de integración con PostgreSQL 17.11: correctas (sin H2).
- Permisos reales verificados: app y migrador sin superusuario; app sin CREATE en el esquema.
- Imagen final multietapa: construida correctamente, ejecutando con UID 999 (sin root).
- API y PostgreSQL saludables después del arranque y de detener/volver a arrancar ambos contenedores.
- Readiness responde `{"status":"UP"}` en `http://127.0.0.1:8080/actuator/health/readiness`.
- Volumen persistente verificado: cinco roles después del reinicio; versión, éxito y fecha de instalación Flyway idénticos antes/después, sin reaplicar V1.
- Frontends sin modificaciones. `.env` local excluido de Git y con permisos 0600.
- Herramientas verificadas: Docker 29.9.3 y Compose 5.7.0; JRE 21.0.13.

## Alcance pendiente

El esquema completo del DER, entidades/repositorios restantes, login JWT y autorización de negocio, usuarios, inventario, asignaciones, ciclo del empleado, solicitudes, logística, notificaciones, alertas, mapas/reportes, integración de clientes y despliegue final siguen pendientes. El único catálogo implementado en esta entrega es Role; no se presenta una migración parcial como si fuera toda la base final.

Las pruebas y la seguridad se incorporan desde cada módulo. El punto final de pruebas/seguridad/despliegue consolida esas evidencias, no inicia recién allí la validación.

Para arrancar o ejecutar pruebas ver `apps/api/README.md`. El Compose actual corresponde a desarrollo local; la separación del trabajo de migración antes de API se completará al preparar despliegue.

## Commits

- `56b50e8`: documentación y DER acordados antes de implementar.
- `77da39a`: base de backend, infraestructura y pruebas de integración.

La primera ejecución de pruebas detectó un import de test no disponible; se corrigió la inyección del puerto y la ejecución posterior pasó los seis casos. Las pruebas exitosas utilizaron el backend compilado y el código de test vigente montado en modo lectura sobre la base temporal. El contenedor de ejecución final se construyó por separado y pasó el smoke test y el reinicio persistente.
