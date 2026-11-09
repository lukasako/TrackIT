# Track IT API

Base Kotlin/Spring Boot compartida por web y mobile. Incluye contenedores, migraciones, entidades y repositorios del núcleo de usuarios, roles, ubicaciones, inventario, asignaciones y trazabilidad. Incluye autenticación JWT y autorización de consultas personales, sesiones y catálogo de roles. Los demás endpoints de negocio se incorporarán por módulos.

## Versiones

- Java 21.0.13 mediante Eclipse Temurin, independiente del Java local.
- Spring Boot 4.1.2; Kotlin 2.3.21.
- Gradle Wrapper 8.14.3 con checksum de distribución.
- PostgreSQL 17.11, imagen bookworm.
- Imágenes de JDK/JRE y PostgreSQL fijadas por digest, sin depender de etiquetas mutables.
- Spring Security, Spring Data JPA, Hibernate, Flyway y JDBC administrados por el BOM de Spring Boot.

No se modifican dependencias de web/mobile. Los UUID del catálogo son técnicos y estables; no representan usuarios. El catálogo contiene ADMIN, IT_SUPPORT, HR, MANAGER y EMPLOYEE.

## Arranque local

Desde la raíz del repositorio:

```sh
node apps/api/scripts/configure-local-env.mjs
```

El comando genera las credenciales y la clave JWT que falten, sin mostrar sus valores ni reemplazar valores existentes. Requiere Node.js, también utilizado por los frontends. `.env` permanece excluido de Git y con permisos solo para su propietario. Como alternativa, copiar `.env.example` y completar la configuración manualmente.

Para una instalación existente, ejecutar también este comando antes de reconstruir: conserva las contraseñas actuales y agrega la clave JWT si falta. Nunca compartir el `.env` para evaluar el proyecto; cada entorno debe generar el suyo.

```sh
docker compose up --build -d --wait
curl --fail http://localhost:8080/actuator/health/readiness
```

La respuesta informa `UP` cuando API y conexión a PostgreSQL están disponibles. No existe acceso demo, login de formulario ni autenticación Basic. Los recursos protegidos requieren JWT: responden 401 sin sesión válida y 403 cuando el rol no tiene permisos. El resto de los módulos sigue cerrado hasta implementar sus contratos.

```sh
docker compose ps
docker compose logs --tail=100 api
docker compose down
```

`down` conserva el volumen PostgreSQL. No ejecutar `down -v` si se desea conservar información.

PostgreSQL no publica un puerto del host. Para consultar el catálogo con la cuenta de aplicación sin imprimir su contraseña:

```sh
docker compose exec db sh -c 'PGPASSWORD="$DB_APP_PASSWORD" psql -h 127.0.0.1 -U trackit_app -d trackit -c "select id, name from trackit.roles order by name"'
```

## Migraciones y permisos

El script `infra/postgres/01-create-roles.sh` inicializa las cuentas y el esquema cuando el volumen está vacío. No aplica las migraciones de negocio ni se vuelve a ejecutar al reiniciar un volumen existente.

- `postgres`: inicialización administrativa del contenedor; no lo usa la API.
- `trackit_migrator`: propietario del esquema `trackit`, empleado por Flyway.
- `trackit_app`: lectura/escritura de negocio sin permisos para crear tablas ni alterar `flyway_schema_history`.

Flyway aplica las migraciones pendientes antes de iniciar JPA. V1 crea el catálogo de roles; V2 incorpora usuarios, inventario y trazabilidad; V3 agrega sesiones revocables y hashes de renovación. Los cambios de contraseña o estado de usuario revocan sus sesiones en la base, incluso si la modificación se realiza desde otro proceso autorizado. Hibernate utiliza `ddl-auto=validate` y Open Session in View está desactivado. Nunca modificar una migración aplicada: agregar una versión nueva.

En esta etapa local, el proceso API recibe las credenciales de migración y runtime de forma separada. Antes de despliegue productivo se deberá ejecutar Flyway en un trabajo previo y quitar las credenciales DDL del proceso API; este Compose no acredita configuración productiva final.

Cambiar contraseñas en `.env` no rota las cuentas de un volumen existente. Coordinar una rotación explícita de contraseñas de PostgreSQL y configuración antes de reiniciar; no eliminar el volumen como mecanismo de rotación.

## Pruebas con PostgreSQL real

El proyecto Compose de pruebas es independiente, sin puertos publicados y con almacenamiento temporal. Las credenciales conocidas de ese archivo son exclusivamente para esa base desechable, nunca para desarrollo persistente o despliegue.

```sh
docker compose -f compose.test.yaml up --build --abort-on-container-exit --exit-code-from api-test
docker compose -f compose.test.yaml down
```

Las pruebas verifican persistencia e integridad, JWT, renovación y reutilización de tokens, cierre de sesión, contraseña, permisos de los cinco roles, acceso a sesiones propias, CORS y protección CSRF web. Los datos de prueba son sintéticos, viven solo en la base temporal y no se cargan en desarrollo. Una ejecución que falla devuelve código distinto de cero; revisar la salida antes de bajar los contenedores. No se utiliza H2.

Con JDK 21 y PostgreSQL ya disponibles también se puede usar `./gradlew test`, definiendo DB_URL, DB_APP_PASSWORD, DB_MIGRATOR_PASSWORD, JWT_SECRET_BASE64 y CORS_ALLOWED_ORIGINS para el origen local de pruebas. Usar una base exclusiva de pruebas, inicializada con el mismo esquema y cuentas; no apuntar las pruebas a una instalación con datos reales. Compose de pruebas ya configura ese aislamiento.

## Acceso desde iPhone o Android físico

La API se publica por defecto solo en `127.0.0.1:8080`. Para pruebas autorizadas en LAN, configurar `API_BIND_ADDRESS=0.0.0.0` en `.env` y usar el hostname/IP LAN de la computadora en la configuración por entorno del cliente. El teléfono debe alcanzar esa red; su `localhost` es el teléfono.

No se agregan IPs al código frontend. Las futuras integraciones usarán VITE_API_BASE_URL y EXPO_PUBLIC_API_BASE_URL. CORS solo admite los orígenes explícitos de CORS_ALLOWED_ORIGINS; por defecto, http://localhost:5173. Si la web usa otro origen, configurarlo explícitamente. No usar comodines. La APK de entrega requerirá un endpoint accesible y HTTPS.

## Estructura

`src/main/kotlin/com/trackit/api` organiza el código en identity, locations, inventory, assignments y traceability, además del arranque y seguridad. `src/main/resources/db/migration` conserva las migraciones. La documentación de diseño y decisiones se mantiene en el chat del proyecto; este README reúne las instrucciones de ejecución.

AuditLog se conserva para CU-34, sin pantalla independiente. La cuenta de ejecución solo puede insertar y consultar sus eventos, no modificarlos ni borrarlos. Las tablas de negocio se crean vacías: no hay usuarios iniciales ni credenciales de demostración. Checklists, solicitudes, envíos y notificaciones se incorporarán en migraciones posteriores. Las consultas de perfil y sesiones ya aplican autorización por identidad; las operaciones de los demás módulos todavía no están implementadas.

## Actualizar una instalación local

```sh
docker compose up --build -d --wait
```

El mismo comando aplica migraciones nuevas sin borrar el volumen existente. No editar migraciones ya aplicadas. Conservar las credenciales actuales del entorno. Para una evaluación desde cero, seguir Arranque local y ejecutar los clientes con las instrucciones del README raíz. No versionar datos personales, archivos privados ni credenciales para facilitar la evaluación.

## Crear el administrador inicial

Después de construir y arrancar la API, desde la raíz y en una terminal POSIX (macOS, Linux o WSL):

```sh
sh apps/api/scripts/create-admin.sh
```

El comando solicita nombre, apellido, correo y contraseña; la contraseña no se muestra ni se pasa como argumento con su valor. Solo permite inicializar una base sin usuarios. Crea el usuario, su único rol ADMIN y el evento de trazabilidad en una transacción. No existen credenciales predeterminadas, registro público ni creación automática al arrancar la API. No guardar esos datos en el repositorio.

## Contrato de autenticación

| Método y ruta | Uso y permisos |
|---|---|
| POST /api/v1/auth/login | Credenciales reales; crea una sesión WEB o MOBILE |
| POST /api/v1/auth/refresh | Renueva acceso y rota el token de renovación |
| POST /api/v1/auth/logout | Revoca la sesión asociada a la renovación; repetible con 204 |
| GET /api/v1/me | Perfil del usuario autenticado, nunca un userId del cliente |
| PUT /api/v1/me/password | Contraseña actual y nueva; revoca todas las sesiones del usuario |
| GET /api/v1/me/sessions | Sesiones vigentes del usuario autenticado, sin tokens ni hashes |
| DELETE /api/v1/me/sessions/{id} | Revoca una sesión propia; responde 404 ante una ajena |
| GET /api/v1/roles | Catálogo permitido a ADMIN e IT_SUPPORT |
| GET /api/v1/openapi | Contrato OpenAPI JSON, permitido a ADMIN e IT_SUPPORT |

Los recursos protegidos reciben `Authorization: Bearer <accessToken>`. Los JWT duran hasta 15 minutos; la sesión tiene un máximo absoluto de 7 días. Cada petición valida firma, expiración, emisor, audiencia, usuario activo, sesión vigente y rol actual. Una modificación de rol no conserva los privilegios anteriores del JWT.

Login recibe JSON con `email`, `password` y `clientType` (`WEB` o `MOBILE`; por defecto WEB). Devuelve `accessToken`, `tokenType`, `expiresIn` y `user`. El perfil incluye el rol único y `roles` con un elemento para facilitar la futura adaptación de los clientes. No devuelve hashes ni credenciales. Campos desconocidos o entradas inválidas reciben 400.

### Web

Login, refresh y logout web requieren un Origin incluido en CORS_ALLOWED_ORIGINS y el encabezado `X-Trackit-CSRF: 1`. La combinación de origen explícito y encabezado no simple protege las operaciones que usan cookies; una solicitud sin esa protección se rechaza.

El token de renovación se entrega exclusivamente mediante cookie HttpOnly, SameSite=Strict y restringida a `/api/v1/auth`; no aparece en el JSON web. El cliente debe usar solicitudes con credenciales para conservar la cookie. Refresh y logout se envían sin token en el cuerpo y no necesitan un Bearer vigente. El acceso permanece en memoria, sin localStorage.

AUTH_COOKIE_SECURE debe ser true con HTTPS. El generador local lo establece en false únicamente para pruebas HTTP en localhost; esto no es configuración de producción. La cookie Strict presupone web y API en el mismo sitio; planificar el dominio del despliegue antes de integrar.

### Mobile

Enviar clientType=MOBILE al iniciar sesión. El JSON incluye también refreshToken. Para refresh o logout enviar JSON con el campo refreshToken, sin cookie. Su almacenamiento seguro se integrará posteriormente en el cliente mobile; no usar variables públicas ni código fuente para guardarlo.

No mezclar cookie web y refreshToken en el cuerpo. Los mecanismos están vinculados al tipo de sesión y no son intercambiables. Ambas aplicaciones comparten API, datos y reglas.

### Renovación, contraseñas y errores

La renovación es de un solo uso. Reutilizar un token consumido revoca la sesión completa, también los JWT ya emitidos. El cliente debe centralizar el refresh: dos renovaciones simultáneas con el mismo token provocan revocación. No reintentar automáticamente un token antiguo si la respuesta se perdió.

Logout invalida acceso de inmediato; cambiar contraseña o estado de actividad revoca todas las sesiones. La contraseña nueva exige al menos 8 caracteres con mayúsculas, minúsculas, números y símbolos; BCrypt admite como máximo 72 bytes UTF-8. Los cambios no registran contraseñas ni sus hashes en AuditLog.

Los errores de autenticación tienen código y mensaje seguros, sin credenciales ni detalles internos. Existe un límite de intentos de login por dirección y cuenta, con 429 y Retry-After. Es un límite en memoria por instancia; su estado se reinicia al reiniciar el proceso. Antes de un despliegue con múltiples réplicas deberá complementarse con control compartido o del proxy.

Las respuestas de autenticación no se cachean. La clave JWT está fuera de Git; cambiarla invalida los JWT firmados con la clave anterior. Los tokens de renovación se almacenan solo como hashes y conservan sus marcas de consumo para detectar reutilización.

## Referencias de compatibilidad

- [Spring Boot: requisitos de Java y Gradle](https://docs.spring.io/spring-boot/system-requirements.html).
- [Spring Security: validación JWT](https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html).
- [OWASP: protección CSRF mediante encabezados y CORS](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html#employing-custom-request-headers-for-ajaxapi).
