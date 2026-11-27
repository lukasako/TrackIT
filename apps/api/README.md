# Track IT API

Base Kotlin/Spring Boot compartida por web y mobile. Incluye contenedores, migraciones, entidades y repositorios del núcleo de usuarios, roles, ubicaciones, inventario, asignaciones y trazabilidad. Incluye autenticación JWT, consultas personales, sesiones y gestión autorizada de usuarios, roles, activos, categorías, asignaciones, devoluciones, onboarding, offboarding, solicitudes y aprobaciones, además de consultas personales para ambos clientes. Los demás endpoints de negocio se incorporarán por módulos.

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

Flyway aplica las migraciones pendientes antes de iniciar JPA. V1 crea el catálogo de roles; V2 incorpora usuarios, inventario y trazabilidad; V3 agrega sesiones revocables y hashes de renovación; V4 incorpora los campos laborales opcionales department y position; V5 agrega la secuencia de códigos de activo y la validación del estado operativo al abrir una asignación; V6 agrega active y updated_at a categorías, conserva las existentes activas e inicializa su fecha de actualización con created_at; V7 incorpora procesos de empleado, tareas, necesidades de equipamiento y vínculos con asignaciones; V8 agrega solicitudes, activos relacionados y comentarios; V9 incorpora códigos de solicitud, prioridad, responsable de aprobación, motivo de rechazo e ítems solicitados; V10 incorpora envíos, reservas, recepciones parciales y vínculos logísticos con procesos; V11 agrega notificaciones, alertas, renovaciones, dispositivos y entregas push; V12 incorpora lotes técnicos de importación y comentarios de referencias documentales; V13 unifica planificación e historial de renovaciones y protege la fecha proyectada del activo. Los cambios de contraseña o estado de usuario revocan sus sesiones en la base, incluso si la modificación se realiza desde otro proceso autorizado. Hibernate utiliza `ddl-auto=validate` y Open Session in View está desactivado. Nunca modificar una migración aplicada: agregar una versión nueva.

En esta etapa local, el proceso API recibe las credenciales de migración y runtime de forma separada. Antes de despliegue productivo se deberá ejecutar Flyway en un trabajo previo y quitar las credenciales DDL del proceso API; este Compose no acredita configuración productiva final.

Cambiar contraseñas en `.env` no rota las cuentas de un volumen existente. Coordinar una rotación explícita de contraseñas de PostgreSQL y configuración antes de reiniciar; no eliminar el volumen como mecanismo de rotación.

## Pruebas con PostgreSQL real

El proyecto Compose de pruebas es independiente, sin puertos publicados y con almacenamiento temporal. Las credenciales conocidas de ese archivo son exclusivamente para esa base desechable, nunca para desarrollo persistente o despliegue.

```sh
docker compose -f compose.test.yaml up --build --abort-on-container-exit --exit-code-from api-test
docker compose -f compose.test.yaml down
```

Las pruebas verifican persistencia e integridad, JWT, renovación y reutilización de tokens, cierre de sesión, contraseña, permisos de los cinco roles, acceso a sesiones propias, CORS y protección CSRF web. También verifican gestión de usuarios, permisos por recurso, consultas limitadas al equipo, cambios concurrentes de administradores, duplicados, trazabilidad y conservación de asignaciones y ubicaciones compartidas. Los datos de prueba son sintéticos, viven solo en la base temporal y no se cargan en desarrollo. Una ejecución que falla devuelve código distinto de cero; revisar la salida antes de bajar los contenedores. No se utiliza H2.

Con JDK 21 y PostgreSQL ya disponibles también se puede usar `./gradlew test`, definiendo DB_URL, DB_APP_PASSWORD, DB_MIGRATOR_PASSWORD, JWT_SECRET_BASE64 y CORS_ALLOWED_ORIGINS para el origen local de pruebas. Usar una base exclusiva de pruebas, inicializada con el mismo esquema y cuentas; no apuntar las pruebas a una instalación con datos reales. Compose de pruebas ya configura ese aislamiento.

## Acceso desde iPhone o Android físico

La API se publica por defecto solo en `127.0.0.1:8080`. Para pruebas autorizadas en LAN, configurar `API_BIND_ADDRESS=0.0.0.0` en `.env` y usar el hostname/IP LAN de la computadora en la configuración por entorno del cliente. El teléfono debe alcanzar esa red; su `localhost` es el teléfono.

No se agregan IPs al código frontend. Las futuras integraciones usarán VITE_API_BASE_URL y EXPO_PUBLIC_API_BASE_URL. CORS solo admite los orígenes explícitos de CORS_ALLOWED_ORIGINS; por defecto, http://localhost:5173. Si la web usa otro origen, configurarlo explícitamente. No usar comodines. La APK de entrega requerirá un endpoint accesible y HTTPS.

## Estructura

`src/main/kotlin/com/trackit/api` organiza el código en identity, locations, inventory, assignments, lifecycle, requests, shipments, notifications, analytics, imports y traceability, además del arranque y seguridad. `src/main/resources/db/migration` conserva las migraciones. La documentación de diseño y decisiones se mantiene en el chat del proyecto; este README reúne las instrucciones de ejecución.

AuditLog se conserva para CU-34, sin pantalla independiente. La cuenta de ejecución solo puede insertar y consultar sus eventos, no modificarlos ni borrarlos. Las tablas de negocio se crean vacías: no hay usuarios iniciales ni credenciales de demostración. Los checklists se persisten desde V7, solicitudes desde V8–V9, envíos desde V10 y notificaciones/alertas desde V11. Cada bloque documenta abajo sus contratos, autorización y límites de integración.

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
| POST /api/v1/auth/password-reset/confirm | Enlace de un solo uso y nueva contraseña del titular; revoca sesiones al completar |
| GET /api/v1/me/sessions | Sesiones vigentes del usuario autenticado, sin tokens ni hashes |
| DELETE /api/v1/me/sessions/{id} | Revoca una sesión propia; responde 404 ante una ajena |
| GET /api/v1/roles | Catálogo permitido a ADMIN, IT_SUPPORT y HR |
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

## Gestión de usuarios y roles

Todas las rutas requieren Bearer JWT. Los permisos se comprueban nuevamente en el servidor según el rol actual.

| Método y ruta | Uso y permisos |
|---|---|
| GET /api/v1/users | Directorio paginado: ADMIN, IT_SUPPORT y HR; MANAGER solo su cuenta y colaboradores directos |
| GET /api/v1/users/{id} | Detalle con el mismo alcance; fuera del equipo del Manager responde 404 |
| POST /api/v1/users | Alta por ADMIN, IT_SUPPORT o HR según rol permitido; responde 201 y Location |
| PUT /api/v1/users/{id} | Reemplazo de datos personales/laborales por ADMIN, IT_SUPPORT o HR según cuenta |
| PUT /api/v1/users/{id}/status | Estado ACTIVE o INACTIVE por ADMIN/IT_SUPPORT; HR sólo INACTIVE en cuentas no privilegiadas |
| PUT /api/v1/users/{id}/role | Reemplazo del único rol por ADMIN o IT_SUPPORT |
| PUT /api/v1/users/{id}/password | Solicita enlace de recuperación con contraseña actual del operador; responde 204 sin cambiar la clave del destinatario |
| GET /api/v1/users/{id}/history | Trazabilidad del usuario seleccionado, solo ADMIN e IT_SUPPORT |

ADMIN puede gestionar todos los roles. IT_SUPPORT solo puede crear o modificar cuentas HR, MANAGER y EMPLOYEE y asignar esos roles. No puede editar, inactivar ni cambiar roles de cuentas ADMIN/IT_SUPPORT. HR puede crear cuentas HR, MANAGER y EMPLOYEE, editar sus datos personales/laborales e inactivarlas desde Usuarios; no puede gestionar ADMIN/IT_SUPPORT, reactivar cuentas, cambiar roles existentes ni restablecer contraseñas. Para HR, assignable en el catálogo indica los roles permitidos al crear, no permiso para cambiar el rol de cuentas existentes. No puede inactivar su propia cuenta. La inactivación conserva asignaciones e historiales: no equivale a recuperar equipos ni a cerrar un egreso. MANAGER tiene consulta; EMPLOYEE utiliza `/api/v1/me`. El catálogo `/api/v1/roles` incluye `assignable` según el operador; la API verifica el permiso aunque el cliente ignore ese indicador.

El restablecimiento administrativo recibe `currentPassword`: ADMIN/Soporte confirma su propia contraseña y el destinatario recibe un enlace personal de 30 minutos y un solo uso. ADMIN puede solicitarlo para otros roles salvo ADMIN; Soporte únicamente para HR, MANAGER y EMPLOYEE. Nadie utiliza esta operación sobre su propia cuenta: para eso existe `/me/password`, con contraseña actual. El destinatario activo elige su nueva contraseña en `/restablecer-contrasena`; la confirmación pública es `POST /api/v1/auth/password-reset/confirm` con `token` y `newPassword`, Origin web válido y cabecera CSRF. Se exige SMTP habilitado y vigente; si falta, devuelve 503 sin modificar contraseña ni sesiones. Al completar se aplica BCrypt, se revocan todas las sesiones y se conserva el historial sin secretos. El token se almacena con hash y una copia cifrada para la cola; el enlace utiliza fragmento y no se registra en logs. Cambiar email, rol, estado o contraseña invalida enlaces pendientes.

El alta recibe firstName, lastName, email, password y role; admite phone, employeeId, department, position, managerId y ubicación opcionales. El correo se normaliza y debe ser único. La contraseña aplica la política de autenticación, se guarda con BCrypt y nunca se devuelve. La cuenta nace ACTIVE con exactamente un vínculo de rol. No existe registro público.

Nombre y apellido admiten únicamente letras Unicode, tildes y espacios, con un máximo de 100 caracteres por campo. Se rechazan números, símbolos, guiones, apóstrofos y caracteres de control. La regla se aplica al alta, la edición y la creación del administrador inicial. Se normalizan las tildes a NFC y se eliminan los espacios al principio y al final. Un nombre con caracteres no permitidos devuelve HTTP 400 con código `INVALID_PERSON_NAME` y un mensaje específico. No se modifican los registros existentes automáticamente, al editarlos deben cumplir la regla. Los datos laborales, domicilios y nombres de activos conservan sus validaciones propias.

El PUT de perfil requiere firstName, lastName y email. Los demás campos editables omitidos quedan vacíos: enviar los que se quieran conservar. Rol, estado y contraseña usan sus operaciones específicas; incluirlos en este cuerpo responde 400. Las respuestas contienen role y roles con exactamente un elemento para adaptar ambos clientes. No se exponen entidades JPA ni credenciales.

Para ubicación, enviar locationId existente o un objeto location con country, province, city y address; no ambos. El objeto admite name, type (por defecto HOME), postalCode y coordenadas completas opcionales. Un cambio de dirección crea otra ubicación sin modificar registros compartidos por usuarios o activos. Repetir los mismos datos conserva la ubicación. Sin locationId ni location se quita la referencia del usuario.

Un responsable nuevo debe ser un usuario activo con rol MANAGER. Se rechazan autorreferencias y ciclos; antes de quitar el rol MANAGER se deben reasignar sus colaboradores. No se permite inactivar la propia cuenta ni dejar al sistema sin un ADMIN activo, también ante cambios concurrentes.

La inactivación revoca las sesiones; la reactivación requiere un nuevo login. Cambiar el rol actualiza los permisos incluso para JWT ya emitidos. Inactivar una cuenta conserva sus asignaciones e historial: la devolución de equipos y el egreso corresponden a los módulos siguientes. No se expone borrado físico ni se reasignan colaboradores automáticamente.

El directorio admite q, status, role, page (desde 0), size (1–100), sort y direction (asc/desc). sort permite fullName, email, createdAt, status, department y position. Devuelve items, page, size, totalElements y totalPages; los filtros y totales respetan el alcance autorizado antes de paginar. El historial usa el mismo formato con page y size y orden cronológico.

El alta, edición, cambio de rol y estado registran actor, fecha, recurso y acción en la misma transacción. La edición conserva nombres de campos modificados y referencias técnicas; no duplica datos personales ni contraseñas en esos eventos. Repetir un cambio de rol o estado ya aplicado no agrega eventos. La consulta de historial pertenece al recurso; no hay un módulo independiente de auditoría.

## Activos y categorías

| Método y ruta | Uso y permisos |
|---|---|
| GET /api/v1/assets | Inventario paginado: ADMIN/IT_SUPPORT/HR global; MANAGER solo activos del equipo |
| POST /api/v1/assets | Alta con código generado en servidor, ADMIN e IT_SUPPORT |
| GET /api/v1/assets/{id} | Detalle con el mismo alcance del listado; 404 fuera del equipo del Manager |
| PUT /api/v1/assets/{id} | Reemplazo de datos editables, ADMIN e IT_SUPPORT |
| PUT /api/v1/assets/{id}/state | Cambio de estado y/o condición, ADMIN e IT_SUPPORT |
| GET /api/v1/assets/{id}/history | Acciones del activo seleccionado, ADMIN e IT_SUPPORT |
| GET /api/v1/asset-categories | Catálogo paginado, ADMIN e IT_SUPPORT |
| POST /api/v1/asset-categories | Alta de categoría, ADMIN e IT_SUPPORT |
| GET /api/v1/asset-categories/{id} | Detalle de categoría, ADMIN e IT_SUPPORT |
| PUT /api/v1/asset-categories/{id} | Edición de categoría, ADMIN e IT_SUPPORT |
| PUT /api/v1/asset-categories/{id}/status | Activación/desactivación mediante active, ADMIN e IT_SUPPORT |
| GET /api/v1/asset-categories/{id}/history | Acciones de la categoría seleccionada, ADMIN e IT_SUPPORT |
| GET /api/v1/me/assets | Activos con asignación abierta al usuario autenticado, cualquier rol |
| GET /api/v1/me/assets/{id} | Detalle de un activo propio actualmente asignado; 404 si no pertenece al usuario |

La decisión aprobada amplía la consulta de CU-11: HR consulta todos los activos; MANAGER consulta exclusivamente activos con asignación abierta a sus colaboradores directos. El servidor aplica este alcance antes de filtros, conteos, paginación y detalle. No incluye activos en stock, asignaciones finalizadas ni colaboradores indirectos. Los activos propios del Manager se consultan en /api/v1/me/assets. Cambiar parámetros o identificadores no amplía ese alcance. Las lecturas del inventario y su asignación actual usan una transacción con snapshot consistente. La escritura y los historiales de acciones siguen reservados a ADMIN/IT_SUPPORT; la administración y consulta del catálogo de categorías conserva esos roles de CU-12. Los frontends mantienen sus datos demostrativos hasta su integración acordada.

Alta y PUT de activo reciben name, model, categoryId, status y condition; admiten serialNumber, ram, storage, notes y renewalDate opcionales. El PUT reemplaza los campos editables: los opcionales omitidos quedan vacíos. No acepta id, code ni assignedUserId. La identidad UUID y el código AST-0001 generado por secuencia son inmutables, también ante solicitudes concurrentes. Los saltos de numeración son normales si una transacción se revierte. V5 inicia la secuencia después de los códigos numéricos existentes, sin renumerar activos.

Se debe enviar locationId existente o un objeto location con name, country, province, city y address, nunca ambos. location admite type (por defecto OFFICE), postalCode y un par completo de coordenadas opcionales. Se puede registrar así la primera ubicación sin cargar datos de demostración. El detalle y listado administrativo devuelven locationId y el nombre de ubicación base; no domicilios de personas. Editar la ubicación mediante sus datos crea otra fila sin alterar ubicaciones compartidas; repetir los mismos datos conserva la referencia existente.

Las categorías reciben name (2–60 caracteres) y description opcional (hasta 240). Se crean activas y devuelven active y updatedAt. El endpoint /status requiere JSON con active como booleano. Desactivar conserva los activos vinculados y su historial, e impide seleccionar esa categoría al crear un activo o cambiar su clasificación. Se permite editar un activo que conserve su categoría inactiva. Reactivar habilita nuevas vinculaciones. Repetir el mismo estado no agrega eventos ni cambia updatedAt; editar datos sí actualiza esa fecha. La desactivación y la validación de categoría al guardar activos bloquean la misma fila para coordinar operaciones concurrentes. No se expone borrado físico de activos ni categorías. No se permiten duplicados de nombre ignorando espacios exteriores y mayúsculas. Se persiste la relación por categoryId: renombrar una categoría actualiza su nombre en las consultas de activos sin modificar identidades o asignaciones. El número de serie es opcional; vacío se guarda como null y, cuando existe, debe ser único ignorando mayúsculas y espacios exteriores.

status utiliza ACTIVE, INACTIVE o LOST. condition utiliza NEW, GOOD, FAIR o POOR y se administra por separado. El cambio de estado recibe status y/o condition y exige al menos uno. No existe un estado operativo ASSIGNED: la asignación se deriva de una relación abierta y se devuelve como assignedUserId en las consultas administrativas. Actualizar un activo no asigna, devuelve ni reasigna equipos.

PostgreSQL impide abrir una asignación de un activo INACTIVE o LOST y bloquea la fila del activo al comprobarlo para coordinarse con cambios concurrentes de estado. Un cambio de estado no cierra asignaciones existentes; se permite registrar su devolución. Los endpoints de asignación y devolución aplican además la validación del destinatario activo y conservan la identidad de cada movimiento.

El listado admite q, categoryId, status, condition, assigned, page, size, sort y direction. page empieza en 0 y size permite 1–100. sort admite code, name, createdAt, updatedAt, renewalDate, status y condition; direction es asc/desc. q busca en código, nombre, modelo, serie, categoría y nombre de ubicación. El orden por code es textual. Categorías admiten q, active (omitido incluye ambos estados), page y size; historiales y consultas propias admiten page y size. Todos devuelven items, page, size, totalElements y totalPages.

Los cambios y sus eventos se confirman o revierten en una misma transacción. El historial incluye actor, acción, recurso, fecha y metadatos técnicos de estado, condición, categoría, ubicación y renovación, además de nombres de campos editados. No duplica comentarios internos ni domicilios en los eventos. Un PUT sin cambios no agrega eventos. Este historial de acciones se complementa con el historial específico de asignaciones. V13 conecta esta fecha con el historial específico de renovaciones y su proyección de solo lectura.

Las consultas propias usan exclusivamente la identidad de la sesión y las asignaciones abiertas; no admiten un userId para elegir otra persona. Su detalle contiene identificación, características, estado, condición y fecha de asignación; excluye comentarios internos, ubicaciones y datos de otros usuarios. Los valores visuales de la maqueta mobile, como “Asignado”, deberán adaptarse a esta separación entre estado y asignación durante la integración. No se agrega seguimiento GPS ni almacenamiento de archivos en este bloque.

## Asignaciones y devoluciones

| Método y ruta | Uso |
|---|---|
| GET /api/v1/assignments | Listado de asignaciones abiertas y devueltas, con búsqueda y filtros |
| GET /api/v1/assignments/{id} | Detalle del movimiento seleccionado |
| POST /api/v1/assignments | Asignación individual; responde 201 y Location |
| POST /api/v1/assignments/batch | Asignación de entre 1 y 50 activos diferentes, en una transacción; responde 201 con items |
| POST /api/v1/assignments/{id}/return | Devolución de esa asignación; responde 200 |
| POST /api/v1/assignments/{id}/reassign | Devolución y nueva asignación atómicas; responde 200 con returned y assigned |
| GET /api/v1/assets/{id}/assignments | Historial específico del activo, paginado y ordenado cronológicamente |

Todas estas operaciones requieren ADMIN o IT_SUPPORT, incluidas las consultas de historial de CU-15. La consulta global de inventario de HR y la consulta de equipo de MANAGER conservan sus alcances anteriores; no habilitan el directorio de asignaciones ni sus comentarios. Cualquier usuario autenticado consulta sus activos actualmente asignados mediante /api/v1/me/assets. La web y mobile permanecen sin cambios hasta su integración acordada.

El alta individual recibe assetId, userId y notes opcional (hasta 1000 caracteres). El lote recibe assetIds, userId y notes; rechaza listas vacías, elementos nulos, duplicados y más de 50 activos. El resultado del lote conserva el orden solicitado. Si un activo no existe o no está disponible, se revierte todo el lote, incluidos fechas y eventos de los activos procesados antes del error.

El destinatario debe existir y estar ACTIVE; puede tener cualquiera de los cinco roles. Asignar equipos a una cuenta ADMIN/IT_SUPPORT no concede permisos para modificar esa cuenta o su rol. El activo debe estar ACTIVE y sin otra asignación abierta. Su categoría inactiva no invalida una clasificación ya existente. La fecha, el responsable y la condición de entrega se obtienen de la sesión, del reloj del servidor y del activo bloqueado; no se aceptan esos valores desde el cliente.

La devolución recibe returnedCondition (NEW, GOOD, FAIR o POOR), returnNotes opcional (hasta 1000 caracteres) y locationId opcional. Se conservan destinatario, fecha, responsable y condición originales; se agregan los datos de recepción y se actualiza la condición actual del activo. locationId debe referenciar una ubicación registrada activa; si se omite, se conserva la ubicación base. Se puede devolver el equipo de un usuario inactivo y devolver un activo LOST/INACTIVE. La recepción no cambia automáticamente su estado operativo a ACTIVE.

La reasignación recibe userId del nuevo destinatario, returnedCondition, returnNotes, notes y locationId opcionales. Exige un destinatario diferente y activo y un activo ACTIVE. Cierra el registro anterior, registra la recepción y crea una nueva asignación con otro UUID, usando la condición recién recibida. La fecha de inicio nueva coincide con el cierre anterior. Una falla revierte ambos movimientos y los cambios del activo; también puede hacerse devolución y posterior alta como operaciones separadas.

El identificador de devolución o reasignación corresponde al registro de asignación, no al activo. Operar sobre una asignación ya cerrada responde 409 y nunca afecta una asignación nueva de ese equipo. Reintentar una creación que ya se confirmó responde 409 mientras exista la asignación abierta. Si se perdió una respuesta, consultar el detalle/listado antes de repetir la operación. No hay edición ni borrado físico de movimientos por API.

El status de una asignación se deriva de returnedAt: ACTIVE si está abierta, RETURNED si tiene devolución. No se almacena una segunda bandera. Las respuestas incluyen identificadores, responsables, fechas, condiciones, notes y returnNotes; asset y recipient contienen resúmenes explícitos para mostrar código/modelo y datos autorizados del destinatario. Los nombres y datos del usuario reflejan su ficha actual; los identificadores y fechas del movimiento se conservan. No se devuelven contraseñas, hashes ni domicilios.

El listado admite q, status (ACTIVE/RETURNED), assetId, userId, page (desde 0), size (1–100), sort (assignedAt, returnedAt o createdAt) y direction (asc/desc). Por defecto ordena por assignedAt descendente. q busca código/nombre/modelo del activo, nombre/correo del destinatario, nombre del operador y observaciones de asignación/devolución. El historial por activo admite page y size y devuelve ambos estados; un activo sin movimientos devuelve items vacío y un activo inexistente responde 404. Las consultas paginadas usan items, page, size, totalElements y totalPages.

Los cambios usan bloqueos transaccionales coordinados con la gestión de usuarios y bloquean el activo antes de modificar su asignación. Esto permite validar al destinatario frente a su inactivación y coordinar asignaciones con cambios de estado operativo. La restricción única parcial de PostgreSQL sigue impidiendo dos asignaciones abiertas del mismo activo. Los lotes bloquean los activos en orden estable. Se rechazan fechas del servidor anteriores a movimientos ya registrados; no se admite cargar fechas históricas desde estos endpoints.

Cada asignación y recepción registra un evento contextual ASSET_ASSIGNED o ASSET_RETURNED en /api/v1/assets/{id}/history, dentro de la misma transacción. Los eventos conservan referencias técnicas, actor, condición y ubicación de recepción; los comentarios permanecen en el movimiento y no se duplican en esos eventos. No se agrega un módulo independiente de auditoría. Este bloque utiliza el esquema existente de V1–V6 y no modifica migraciones aplicadas. Los procesos de empleado vinculan las asignaciones mediante V7; V10 incorpora envíos y recepciones parciales. V11 incorpora notificaciones persistidas y preparación de push.

## Onboarding y offboarding

| Método y ruta | Uso |
|---|---|
| GET /api/v1/employee-lifecycles | Listado con q, type, status, userId, page y size |
| GET /api/v1/employee-lifecycles/{id} | Detalle, checklist, requerimientos y contadores |
| POST /api/v1/employee-lifecycles | Inicio de proceso sobre un usuario registrado; responde 201 y Location |
| PUT /api/v1/employee-lifecycles/{id} | Reemplazo de fechas planificadas y notes |
| PUT /api/v1/employee-lifecycles/{id}/requirements | Reemplazo de necesidades por categoría para onboarding |
| PUT /api/v1/employee-lifecycles/{id}/tasks/{taskId} | Completar o reabrir una tarea con completed |
| GET /api/v1/employee-lifecycles/{id}/assignments | Resúmenes de asignaciones vinculadas al proceso |
| PUT /api/v1/employee-lifecycles/{id}/assignments/{assignmentId} | Vincular una asignación; repetible sin duplicar el vínculo |
| GET /api/v1/employee-lifecycles/{id}/pending-assets | Asignaciones todavía abiertas durante un offboarding no completado |
| POST /api/v1/employee-lifecycles/{id}/complete | Cierre validado del proceso |
| POST /api/v1/employee-lifecycles/{id}/cancel | Cancelación conservando tareas y relaciones |
| POST /api/v1/employee-lifecycles/{id}/reactivate | Reactivación de un proceso cancelado |
| GET /api/v1/employee-lifecycles/{id}/history | Acciones del proceso; solo ADMIN/IT_SUPPORT |

ADMIN, HR e IT_SUPPORT coordinan procesos y consultan todos. MANAGER consulta únicamente los de sus colaboradores directos y participa en las tareas autorizadas. El servidor aplica ese alcance antes de búsqueda, filtros, conteos y paginación, y responde 404 para procesos ajenos. EMPLOYEE no tiene acceso a este módulo, tampoco a su propio proceso. La consulta personal de activos mantiene /api/v1/me/assets. page comienza en 0 y size permite 1–100. El listado ordena por creación descendente e incluye el checklist; el detalle agrega requirements, linkedAssignmentCount y pendingAssignmentCount. Los listados paginados conservan items, page, size, totalElements y totalPages.

| Actor | Tareas que puede completar o reabrir |
|---|---|
| ADMIN | Todas |
| HR | account, orientation, date, documentation, confirmation |
| IT_SUPPORT | access, equipment, delivery, assets |
| MANAGER | account, orientation, date, dentro de su equipo |

Manager no inicia, edita, cierra, cancela ni reactiva procesos. Solo ADMIN/IT_SUPPORT vinculan manualmente asignaciones. Los resúmenes de equipos del proceso, visibles a quienes consultan ese proceso, excluyen comentarios internos de asignación/devolución, domicilios y credenciales; no conceden acceso al historial global de asignaciones de CU-15. Los historiales de acciones siguen reservados a ADMIN/IT_SUPPORT conforme a CU-34.

El alta recibe userId, type (ONBOARDING/OFFBOARDING), startDate, targetDate y notes opcional (hasta 1000 caracteres). targetDate debe ser igual o posterior a startDate. Las fechas son planificación, no fechas de ejecución impuestas por el cliente. La cuenta se registra previamente mediante /api/v1/users por ADMIN/IT_SUPPORT; iniciar un proceso no duplica usuarios ni concede a HR permisos generales de edición de cuentas. Onboarding requiere usuario activo. Offboarding admite también usuarios ya inactivos para recuperar sus equipos pendientes.

Cada proceso nace IN_PROGRESS con sus cinco tareas del frontend, guardadas como registros propios. Las tareas tienen UUID y code estable, orden, obligatoriedad, estado, fecha y responsable de completado. No se aceptan tareas, required, estado, fechas de completado ni responsables arbitrarios desde el cliente. Una tarea reabierta conserva los eventos anteriores y limpia su completado actual. No hay editor de plantillas ni módulo genérico de auditoría.

Solo puede haber un proceso IN_PROGRESS del mismo tipo por usuario, respaldado por un índice único parcial. Se conservan los procesos previos, incluso cancelados. Cancelar no devuelve equipos ni cambia la cuenta. Reactivar conserva el checklist y comprueba nuevamente unicidad y elegibilidad. Un proceso COMPLETED permanece cerrado; las operaciones repetidas de cierre/cancelación/reactivación ya aplicadas no duplican eventos. No existe borrado físico por API.

Onboarding admite requirements en el alta o mediante PUT con items. Cada elemento contiene categoryId, quantity (1–100) y description opcional (hasta 1000 caracteres); se permiten hasta 50 categorías diferentes. Una nueva necesidad requiere categoría activa. Reemplazar conserva la identidad de las necesidades que mantienen su categoría; se pueden mantener referencias existentes a categorías luego inactivadas. Los requerimientos vacíos permiten incorporaciones que no necesitan equipamiento.

Soporte realiza las asignaciones mediante sus endpoints y las vincula al proceso. La asignación debe pertenecer al empleado. Para onboarding debe estar abierta al vincularla. fulfilledQuantity y remainingQuantity se calculan sobre las asignaciones vinculadas que siguen abiertas y cuyos activos están ACTIVE; no sobre simples marcas del checklist ni sobre equipos de otras personas. Confirmar delivery valida las necesidades actuales. Cerrar revalida todas las tareas obligatorias, cantidades y, si hay equipamiento requerido, la confirmación de entrega. Los contadores de necesidades reflejan el estado actual de los vínculos; las fechas y estados históricos del proceso y movimientos se conservan.

Offboarding toma inicialmente las asignaciones abiertas del usuario y calcula pendientes en la base en cada consulta o intento de cierre. Las devoluciones se registran en el módulo de asignaciones, con condición y ubicación de recepción, incluso parcialmente. Marcar assets como completada exige que no queden asignaciones abiertas. El cierre vuelve a comprobarlo aunque esa tarea se hubiera completado antes; marcar un activo LOST no equivale a devolverlo. Se conservan también vínculos con asignaciones devueltas durante el proceso. Un offboarding completado no muestra como pendientes los activos de un eventual reingreso posterior.

Completar offboarding inactiva la cuenta en la misma transacción y conserva sus datos, roles y movimientos. El trigger de sesiones revoca sus tokens. HR/Soporte pueden cerrar egresos de HR, MANAGER y EMPLOYEE; solo ADMIN puede cerrar egresos de ADMIN/IT_SUPPORT. Se aplica la misma política de protección del último ADMIN activo y de la propia cuenta que en gestión de usuarios. Si la cuenta ya estaba inactiva, se cierra el proceso sin crear otra transición de usuario. Una falla de validación revierte el proceso, la inactivación y sus eventos. Los cambios se coordinan mediante el mismo bloqueo transaccional que usuarios y asignaciones, evitando que un alta de asignación y un cierre de egreso confirmen un resultado incompatible.

V7 crea employee_lifecycles, lifecycle_tasks, lifecycle_asset_requirements y lifecycle_assignments con UUID, claves foráneas, restricciones de fechas y completado, unicidad de tareas/categorías por proceso y de vínculos. PostgreSQL rechaza vínculos de asignaciones de otra persona. Se registran eventos contextuales de creación, edición, tareas, necesidades, vínculos y estados, sin copiar notes o descripciones privadas al historial. Los vínculos y movimientos existentes se conservan al cerrar un proceso.

Este bloque coordina preparación y entrega mediante tareas y asignaciones reales. V10 implementa LifecycleShipment y las modalidades SHIPMENT/OFFICE_PICKUP junto con las operaciones de envíos y recepciones. La web integra estos contratos; mobile conserva el alcance personal de la companion y no replica la administración de procesos.

## Solicitudes y aprobaciones

| Método y ruta | Uso |
|---|---|
| GET /api/v1/requests | Listado autorizado con búsqueda, filtros y paginación |
| POST /api/v1/requests | Alta del usuario autenticado; responde 201 y Location |
| GET /api/v1/requests/item-categories | Categorías activas para formularios; solo id y name, cualquier usuario autenticado |
| GET /api/v1/requests/{id} | Detalle, referencias a activos y acciones permitidas |
| POST /api/v1/requests/{id}/approval-request | ADMIN/Soporte solicita aprobación adicional para soporte/acceso |
| POST /api/v1/requests/{id}/decision | Aprobación o rechazo por el Manager responsable |
| PUT /api/v1/requests/{id}/status | Gestión operativa por ADMIN/IT_SUPPORT |
| PUT /api/v1/requests/{id}/assignee | Asignación a un ADMIN/IT_SUPPORT activo |
| POST /api/v1/requests/{id}/cancel | Cancelación propia antes de comenzar la gestión |
| GET /api/v1/requests/{id}/comments | Comentarios cronológicos paginados |
| POST /api/v1/requests/{id}/comments | Comentario con autor y fecha tomados del servidor |
| GET /api/v1/requests/{id}/history | Trazabilidad del recurso, solo ADMIN/IT_SUPPORT |
| GET /api/v1/me/requests | Solo solicitudes del usuario autenticado, para cualquier rol |
| GET /api/v1/me/requests/{id} | Detalle propio; 404 ante una solicitud ajena |
| GET /api/v1/me/requests/{id}/comments | Comentarios de una solicitud propia |
| POST /api/v1/me/requests/{id}/comments | Mensaje propio, autor obtenido de la sesión; incluso ADMIN recibe 404 ante una solicitud ajena |

ADMIN/IT_SUPPORT consultan todas las solicitudes. MANAGER consulta las propias y las de sus colaboradores directos actuales. HR y EMPLOYEE consultan solo las propias. Los filtros, conteos y paginación se aplican después de limitar el alcance en la consulta. El parámetro requesterId no permite ampliar permisos. Las rutas /me mantienen consulta propia incluso para ADMIN/IT_SUPPORT y Manager. Un recurso fuera del alcance devuelve 404; las acciones no autorizadas devuelven 403.

El contrato definitivo aprobado usa los tipos del DER: SUPPORT, ASSET_CHANGE, NEW_ASSET y ACCESS_REQUEST. Los estados son SUBMITTED, PENDING_APPROVAL, APPROVED, REJECTED, IN_PROGRESS, WAITING_USER, RESOLVED, CLOSED y CANCELLED. Web y mobile utilizan estos mismos tipos y estados; el backend rechaza valores de maquetas anteriores como ASSET.

El alta recibe type, title (hasta 160 caracteres), description (hasta 5000), priority opcional (LOW/MEDIUM/HIGH/URGENT; por defecto MEDIUM), assetIds opcional (hasta 50 UUID diferentes) y requestedItems. No acepta code, solicitante, responsable, estado, aprobador, approvalManagerId, rejectionReason ni fechas desde el cliente. title y description son obligatorios; description y comentarios permiten texto multilínea. El usuario autenticado debe estar activo. El código SOL-0001 lo genera una secuencia del servidor y permanece inmutable, también en solicitudes concurrentes. Los saltos de numeración por transacciones revertidas son normales.

requestedItems admite hasta 50 elementos con categoryId, description no vacía (hasta 1000 caracteres) y quantity entera entre 1 y 20. NEW_ASSET exige al menos uno; ASSET_CHANGE puede incluirlos para describir reemplazos y sigue requiriendo referencias a los equipos existentes. SUPPORT/ACCESS_REQUEST rechazan ítems de equipamiento para conservar el flujo de aprobación. Cada ítem tiene UUID y posición asignados por el servidor; se conserva el orden de entrada y se permiten varios modelos de la misma categoría. Solo se admiten categorías existentes activas al crear la solicitud. La desactivación posterior no elimina ni modifica líneas ya enviadas. Los ítems y el contenido enviado son inmutables; no se ofrecen ediciones que alteren una solicitud ya aprobada. Las cantidades fraccionarias se rechazan al deserializar entradas numéricas enteras.

El formulario obtiene identificadores y nombres mediante /api/v1/requests/item-categories, con q, page y size; no necesita permisos para administrar categorías y no obtiene descripciones internas ni stock desde esa consulta. El detalle incorpora requestedItems con categoría, descripción, cantidad y posición. RequestItem representa una necesidad; RequestAsset continúa representando equipos concretos existentes. Aprobar necesidades no crea ni asigna equipos automáticamente.


SUPPORT y ACCESS_REQUEST nacen SUBMITTED y van directamente a Soporte; ADMIN/IT_SUPPORT pueden pedir después la aprobación adicional documentada más abajo. ASSET_CHANGE y NEW_ASSET nacen PENDING_APPROVAL y requieren un Manager activo, con rol MANAGER y diferente del solicitante. ASSET_CHANGE debe referenciar al menos un equipo existente. Las referencias deben estar dentro del alcance del actor: ADMIN/IT_SUPPORT/HR tienen la consulta de inventario aprobada; MANAGER puede referenciar sus equipos y los de su equipo directo; EMPLOYEE solo equipos actualmente asignados a su cuenta. Las referencias no reservan, asignan, devuelven ni trasladan activos. Su detalle excluye ubicaciones, asignaciones actuales, comentarios internos y datos de terceros.

La decisión recibe approved y reason opcional, obligatorio al rechazar. Solo el Manager actual del solicitante puede decidir, nunca sobre una solicitud propia. ADMIN/IT_SUPPORT no pueden sustituir esa aprobación. Cambiar de Manager surte efecto sobre las solicitudes pendientes: el anterior pierde acceso y el actual puede decidir. approvalManagerId registra el responsable asignado al presentar la solicitud. Si cambia el equipo, la decisión autorizada del Manager actual actualiza ese dato y registra la reasignación; el anterior no conserva permisos por estar en esa columna. managerId refleja la relación actual del usuario. Se conserva el aprobador real y approvalDate; rejectionReason guarda el motivo del rechazo, que también queda como comentario con autor/fecha. Los eventos de decisión no duplican ese texto privado. Una decisión repetida responde 409. Se impide aprobar equipos para un solicitante inactivo, pero su Manager puede rechazar la solicitud pendiente.

La gestión operativa permite SUBMITTED/APPROVED → IN_PROGRESS; IN_PROGRESS → WAITING_USER/RESOLVED; WAITING_USER → IN_PROGRESS/RESOLVED; RESOLVED → IN_PROGRESS/CLOSED. Reabrir una RESOLVED es una acción explícita del operador y limpia resolvedAt. CLOSED es terminal y conserva la fecha de resolución. REJECTED y CANCELLED también son terminales. El endpoint de estado no permite aprobar, rechazar ni cancelar saltándose las operaciones específicas. Repetir el estado actual es una lectura sin otro evento.

Al comenzar la gestión, se registra el operador como responsable si no existe uno elegible. Un responsable elegido explícitamente debe ser ADMIN/IT_SUPPORT y estar activo; no se asigna trabajo a empleados ni a cuentas inactivas. Las solicitudes de activos pendientes de aprobación no admiten asignación operativa. Solo el solicitante puede cancelar, en SUBMITTED, PENDING_APPROVAL o APPROVED; después del inicio debe tratarse mediante Soporte. Repetir una cancelación ya aplicada no duplica el evento.

Los comentarios son compartidos por los participantes autorizados de la solicitud; no existe un canal interno separado. El cuerpo recibe body, hasta 1000 caracteres, y rechaza autores/fechas arbitrarios. No se admiten comentarios nuevos en REJECTED, CANCELLED o CLOSED; los anteriores siguen disponibles. La devolución de un comentario nuevo responde 201. No hay edición ni borrado físico de solicitudes o comentarios por API.

El listado admite q, type, status, priority, requesterId, assignedToId, page (desde 0), size (1–100), sort (createdAt/updatedAt/status/code) y direction (asc/desc); por defecto ordena por creación descendente con UUID como desempate. q busca código, título, descripción y nombre/correo del solicitante dentro del alcance autorizado. El orden por code es textual. /me admite q, type, status, priority, page y size. Comentarios e historiales admiten page y size y orden cronológico. Los listados devuelven items, page, size, totalElements y totalPages. El detalle incluye commentCount; los comentarios se cargan mediante su endpoint paginado. allowedActions ayuda al cliente a presentar controles; los permisos se comprueban nuevamente al ejecutar cada acción.

V8 crea requests, request_assets y request_comments; V9 agrega request_items y amplía requests. Se mantienen UUID, claves foráneas, unicidad de referencias por solicitud, integridad de aprobación/fechas/resolución y restricciones de estados por tipo. PostgreSQL impide autoaprobaciones y estados operativos de solicitudes de activos sin una aprobación registrada. Los cambios y sus eventos se confirman en la misma transacción, con bloqueos coordinados con usuarios y asignaciones. Las decisiones y la competencia entre cancelación/inicio se serializan; una falla no deja comentarios ni eventos parciales.

Los eventos de creación, decisión, estado, responsable, cancelación y comentarios se conservan por solicitud, con actor y fecha, sin copiar descripciones, motivos ni cuerpos privados al historial. Este bloque no incorpora una pantalla independiente de auditoría. V11 conecta notificaciones persistidas y la preparación de push. V14 agrega el correo transaccional opcional para estos eventos, sujeto a configuración SMTP. No se crean envíos ni asignaciones de activos automáticamente al aprobar o resolver una solicitud.

### Actualización V8 a V9, V10, V11, V12 y V13

V9 conserva identificadores, tipos, estados, fechas, referencias, comentarios y eventos existentes. Asigna códigos en orden de created_at/UUID e inicializa priority con MEDIUM, ya que V8 no almacenaba prioridad. approval_manager_id se obtiene del aprobador registrado, del actor del rechazo o, para pendientes, del Manager disponible durante la actualización; no reconstruye un responsable de presentación que V8 nunca guardó. Si no hay datos suficientes, permanece vacío hasta una decisión autorizada.

El motivo antiguo solo se copia a rejection_reason si hay exactamente un comentario del actor del rechazo con la fecha de actualización de esa solicitud. Si es ambiguo, el campo queda vacío y los comentarios originales permanecen intactos. No se inventan motivos ni ítems para solicitudes anteriores. Las validaciones nuevas de ítems se aplican a nuevas presentaciones; las solicitudes existentes siguen disponibles con su descripción original. V1–V8 no se modifican.

La suite habitual omite RequestSchemaUpgradeTest porque necesita una base nueva y exclusiva. Para ejecutar esa prueba adicional con datos sintéticos de V8, desde la raíz:

```sh
docker compose -p trackit-request-upgrade -f compose.test.yaml down
docker compose -p trackit-request-upgrade -f compose.test.yaml up -d --wait db-test
docker compose -p trackit-request-upgrade -f compose.test.yaml build api-test
docker compose -p trackit-request-upgrade -f compose.test.yaml run --rm --no-deps --entrypoint ./gradlew -e RUN_REQUEST_UPGRADE_TEST=true api-test test --tests '*RequestSchemaUpgradeTest' --no-daemon
docker compose -p trackit-request-upgrade -f compose.test.yaml down
```

Ese proyecto utiliza PostgreSQL temporal separado. La prueba se niega a trabajar si encuentra migraciones aplicadas: no ejecutar el indicador especial contra una base con datos reales. Valida códigos, revisión asignada y rechazos recuperables o ambiguos, y compara íntegramente los campos y registros anteriores antes y después de V9. Luego aplica V10 y verifica que usuarios, inventario, asignaciones, procesos, solicitudes e historiales se conserven sin cambios. La misma prueba aplica V11, comprueba la conservación de columnas anteriores e inicialización de minimum_stock y verifica que las seis tablas nuevas estén vacías. Finalmente aplica V12 y comprueba que se conserven referencias documentales y datos anteriores, inicializando comments vacío y los lotes sin registros. Luego valida la reconciliación de fechas e historiales de renovaciones de V13 con datos heredados y sin modificar otros campos de los activos.

## Referencias de compatibilidad

- [Spring Boot: requisitos de Java y Gradle](https://docs.spring.io/spring-boot/system-requirements.html).
- [Spring Security: validación JWT](https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html).
- [OWASP: protección CSRF mediante encabezados y CORS](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html#employing-custom-request-headers-for-ajaxapi).

### Envíos y recepciones

V10 incorpora shipments, shipment_assets, shipment_receipts, shipment_receipt_items y lifecycle_shipments. Agrega código único, origen y destino registrados, solicitud opcional, reservas por equipo y restricciones de integridad para recepciones parciales. No modifica V1–V9 ni agrega datos demostrativos.

ADMIN/IT_SUPPORT administran los envíos y registran las recepciones. ADMIN/IT_SUPPORT/HR consultan globalmente; MANAGER consulta los propios y los de su equipo directo; EMPLOYEE solo los propios. Los endpoints /me siempre usan el usuario de la sesión, incluso para roles con acceso global. Recursos fuera de alcance responden 404. Solo ADMIN/IT_SUPPORT consultan el historial contextual.

| Método | Recurso | Operación |
| --- | --- | --- |
| GET, POST | /api/v1/shipments | Consulta paginada o creación |
| GET | /api/v1/shipments/sites | Oficinas y depósitos activos para gestores |
| GET, PUT | /api/v1/shipments/{id} | Detalle o reemplazo de metadatos |
| PUT | /api/v1/shipments/{id}/status | Transición operativa |
| GET, POST | /api/v1/shipments/{id}/receipts | Recepciones cronológicas o confirmación de unidades |
| GET | /api/v1/shipments/{id}/history | Acciones del envío |
| GET | /api/v1/me/shipments | Consulta personal paginada |
| GET | /api/v1/me/shipments/{id} | Detalle personal |
| GET | /api/v1/me/shipments/{id}/receipts | Recepciones del envío propio |
| GET | /api/v1/employee-lifecycles/{id}/shipments | Logística del proceso dentro del alcance autorizado |

La consulta general acepta q, status, deliveryMethod, direction, purpose, recipientId, page y size (1–100). Ordena por creación descendente y UUID. q busca código, seguimiento, destinatario y destino. Las consultas personales aceptan q, status, page y size; la consulta de sedes acepta q, page y size. Todas devuelven el formato paginado habitual. La API no provee integración con transportistas: trackingNumber conserva el identificador registrado por un gestor.

El alta requiere recipientId, deliveryMethod (SHIPMENT u OFFICE_PICKUP), direction (OUTBOUND o RETURN), purpose, siteLocationId y assetIds (1–50 UUID diferentes). Acepta requestId, lifecycleId, expectedDeliveryDate, trackingNumber y notes opcionales. El servidor asigna código ENV-año-secuencia, PENDING, actor y fechas. siteLocationId referencia una sede existente; /sites permite seleccionarla. El retiro presencial exige una oficina y no admite trackingNumber. El envío físico exige un domicilio registrado, activo y completo. OUTBOUND sale de la sede y llega al domicilio; RETURN hace el recorrido inverso. En retiro presencial ambos extremos son la oficina. Las ubicaciones quedan referenciadas; cambiar posteriormente el domicilio del usuario crea otra ubicación y conserva el destino original del envío.

Las finalidades son ONBOARDING, ASSET_CHANGE, NEW_ASSET, EXTRA_ASSET y OFFBOARDING. OFFBOARDING exige RETURN; ONBOARDING/NEW_ASSET/EXTRA_ASSET exigen OUTBOUND; ASSET_CHANGE permite ambas direcciones. La maqueta utiliza EQUIPMENT_CHANGE y NEW_EQUIPMENT: al integrarla deberán adaptarse a ASSET_CHANGE y NEW_ASSET respectivamente. También deberá incorporar PARTIALLY_DELIVERED. Los frontends todavía no fueron modificados.

OUTBOUND exige destinatario activo y equipos ACTIVE, sin asignación abierta, sin otra reserva y con ubicación base igual a la sede de origen. RETURN exige una asignación abierta de cada equipo al destinatario y admite usuarios inactivos o equipos LOST/INACTIVE. La reserva impide asignaciones, devoluciones o reasignaciones manuales y cambios de ubicación base. Cancelar antes del despacho libera las unidades; recibir una unidad libera únicamente su reserva.

El flujo es PENDING → APPROVED → PREPARING → IN_TRANSIT para envío físico. El retiro por oficina recibe directamente desde PREPARING. Una recepción incompleta produce PARTIALLY_DELIVERED y la última produce DELIVERED con deliveredAt. Solo se permite cancelar desde PENDING/APPROVED/PREPARING. DELIVERED y PARTIALLY_DELIVERED se obtienen mediante recepciones, nunca mediante un cambio manual de estado. PUT del envío reemplaza únicamente expectedDeliveryDate, trackingNumber y notes; los campos omitidos se limpian. No permite cambiar destinatario, unidades, finalidad, modalidad, ubicaciones ni vínculos. Los envíos terminales no admiten edición.

POST /receipts recibe items (1–50 renglones distintos) y notes opcional. Cada ítem contiene shipmentAssetId (el id del renglón devuelto en assets, no el UUID del activo), condition (NEW/GOOD/FAIR/POOR) y notes opcional. Actor y fecha se obtienen en el servidor. En una única transacción registra la recepción, actualiza la condición y crea la asignación OUTBOUND o cierra la asignación RETURN trasladando su ubicación base a la sede receptora. Conserva el estado operativo del equipo. Las unidades pendientes siguen reservadas. Ante cualquier error se revierte toda esa recepción, incluidos movimientos y eventos. Una unidad ya recibida produce 409; ante una respuesta perdida consultar detalle/recepciones antes de reintentar.

requestId solo vincula solicitudes de activos aprobadas/en gestión, del mismo destinatario: ASSET_CHANGE corresponde a ASSET_CHANGE; NEW_ASSET/EXTRA_ASSET corresponden a NEW_ASSET. No crea ni aprueba una solicitud. Una solicitud con logística pendiente no puede resolverse/cerrarse; una con envíos sin cancelar no puede cancelarse. Aprobar o resolver una solicitud no crea envíos automáticamente.

lifecycleId vincula un proceso IN_PROGRESS del mismo empleado: ONBOARDING/OUTBOUND u OFFBOARDING/RETURN. Las recepciones incorporan las asignaciones reales a lifecycle_assignments y conservan eventos en ambos recursos. No se puede completar o cancelar un proceso con envíos vinculados pendientes. El cierre de offboarding también exige que el empleado no tenga otros envíos abiertos ni equipos por devolver. La creación y validación de tareas mantiene la distribución de responsabilidades del bloque de procesos.

Los bloqueos coordinan estas operaciones con usuarios, solicitudes, procesos y asignaciones. PostgreSQL impide una segunda reserva pendiente, movimientos manuales sobre equipos reservados, recepciones fuera de etapa, unidades duplicadas o de otro envío y estados de entrega incompatibles con las recepciones. Los historiales conservan actor, fecha, acción y referencias técnicas; no duplican domicilios ni comentarios privados. V11 conecta notificaciones persistidas y la cola de push.

### Notificaciones, alertas y renovaciones

V11 crea notifications, alerts, alert_acknowledgements, asset_renewals, device_tokens y push_deliveries; agrega minimum_stock a asset_categories con valor inicial 0. Conserva datos anteriores. Las notificaciones mantienen los campos del DER, incluyendo is_read/read_at, y agregan resource_type/resource_id/related_code. Las alertas conservan episodios e identifican recurso y destinatario relacionado; su confirmación pertenece a cada usuario y no resuelve la condición operativa. Las renovaciones conservan fecha prevista, autor, notas y fecha/responsable de completado. Se admite una renovación pendiente por activo y múltiples completadas o canceladas; V13 sincroniza la fecha visible del activo.

Las consultas proyectadas, operaciones de lectura masiva y cola de este bloque usan JdbcTemplate con parámetros. Comparten la conexión y transacción administrada por Spring con los servicios JPA existentes. Flyway define su integridad y las pruebas usan PostgreSQL real; las respuestas son DTOs. El stock mínimo también se mapea en AssetCategory y se devuelve en su DTO.

| Método | Recurso | Operación |
| --- | --- | --- |
| GET | /api/v1/me/notifications | Listado personal paginado |
| GET | /api/v1/me/notifications/unread-count | Contador personal |
| GET | /api/v1/me/notifications/{id} | Detalle propio |
| PUT | /api/v1/me/notifications/{id}/read | Estado de lectura, cuerpo {"read": true} o false |
| POST | /api/v1/me/notifications/read-all | Marca las pendientes propias; devuelve count actualizado |
| GET | /api/v1/alerts | Alertas operativas autorizadas |
| GET | /api/v1/alerts/{id} | Detalle autorizado |
| PUT | /api/v1/alerts/{id}/acknowledgement | Confirmación personal, cuerpo {"acknowledged": true} o false |
| GET, POST | /api/v1/assets/{assetId}/renewals | Historial paginado o programación de renovación |
| PUT | /api/v1/assets/{assetId}/renewals/{id} | Edición de renovación pendiente |
| POST | /api/v1/assets/{assetId}/renewals/{id}/complete | Registra completado conservando historial |
| PUT | /api/v1/asset-categories/{id}/minimum-stock | Stock mínimo, cuerpo {"minimumStock": 2} |
| GET | /api/v1/me/devices | Dispositivos asociados a la sesión mobile actual |
| PUT | /api/v1/me/devices/{installationId} | Registro/actualización del token nativo de FCM |
| DELETE | /api/v1/me/devices/{id} | Desactiva la asociación de esa sesión |

Notificaciones: filter=ALL/UNREAD/READ, type=REQUEST/SHIPMENT/ASSET/SYSTEM, q, page y size (1–100); orden por fecha y UUID descendentes. La lectura repetida conserva readAt; marcar no leída lo limpia. read-all es atómico y no modifica avisos de otro usuario. No existe un endpoint cliente para elegir destinatarios o crear notificaciones arbitrarias. Los identificadores ajenos responden 404 incluso para ADMIN. href es una sugerencia de ruta web generada por el servidor; resourceType/resourceId permiten al cliente elegir su navegación autorizada. Acceder al recurso siempre vuelve a validar sus permisos.

Solicitudes generan avisos al responsable de aprobación o gestores, solicitante y responsable operativo según el evento y alcance vigente. Comentarios también avisan al Manager correspondiente. No se copian descripciones, títulos privados ni cuerpos de comentarios en estos avisos. Asignaciones/devoluciones avisan al empleado; envíos avisan al destinatario y creador; apertura/cierre/cancelación de procesos avisa a sus coordinadores autorizados. Se excluye al actor y a usuarios inactivos. Los cambios repetidos sin efecto no generan avisos adicionales. La notificación y sus entregas push se guardan en la misma transacción de negocio; una falla revierte todo.

Alertas acepta state=ACTIVE/RESOLVED/ALL, severity=CRITICAL/HIGH/MEDIUM/LOW, acknowledged, page y size. Ordena primero por severidad y luego fecha/UUID descendentes. ADMIN/IT_SUPPORT consultan globalmente. HR consulta inventario, envíos y procesos; las alertas de solicitudes respetan la restricción que impide consultar solicitudes ajenas. MANAGER consulta alertas vinculadas a su equipo directo. EMPLOYEE recibe sus notificaciones personales y no accede al módulo operativo de alertas. Confirmar una alerta no altera su recurso ni la confirma para otros usuarios.

La evaluación automática comienza a los 30 segundos y se repite 60 segundos después de terminar cada ejecución. ALERTS_ENABLED permite activarla o desactivarla por entorno; las pruebas la desactivan y ejecutan evaluaciones explícitas. Fechas y umbrales temporales utilizan días calendario UTC. Las reglas son fijas y no tienen pantalla de administración:

- LOW_STOCK: categoría activa con cantidad disponible menor o igual a minimumStock (0–100000). Disponible significa ACTIVE, sin asignación abierta y sin reserva logística pendiente. Con mínimo 0 se avisa cuando no queda stock disponible.
- RENEWAL_DUE: renovación pendiente con dueDate hasta 30 días hacia adelante, incluyendo vencidas; severidad HIGH si ya venció y MEDIUM en la ventana previa.
- OFFBOARDING_RETURN_OVERDUE: egreso IN_PROGRESS cuya fecha objetivo pasó y conserva asignaciones abiertas.
- SHIPMENT_OVERDUE: entrega estimada vencida y envío abierto, incluyendo PARTIALLY_DELIVERED. SHIPMENT_STALE cubre preparación pendiente desde hace tres días, cuando no corresponde la alerta por vencimiento.
- ASSET_LOST, ASSET_POOR, INACTIVE_ASSIGNEE e INACTIVE_ASSIGNED_ASSET: inconsistencias operativas del inventario. Para un mismo activo se prioriza pérdida, mala condición y después inconsistencias de asignación.
- REQUEST_PRIORITY: solicitud abierta HIGH/URGENT. REQUEST_APPROVAL_STALE: aprobación pendiente desde hace dos días.

Un episodio vigente no se duplica. Al desaparecer su condición queda resolvedAt y conserva confirmaciones e historial; si vuelve a ocurrir se crea otro episodio sin confirmaciones anteriores. La detección es periódica: el listado puede reflejar hasta un intervalo de demora después de una operación. Nuevos episodios notifican a gestores y coordinadores autorizados; no se envían repetidamente avisos por la misma condición vigente.

Renovaciones recibe {"dueDate":"2027-01-20","notes":"Opcional"}. ADMIN/IT_SUPPORT programan, editan pendientes, completan y cancelan; HR y Manager consultan según el alcance del activo. Completar repetidamente es idempotente. Se registran acciones ASSET_RENEWAL_SCHEDULED/UPDATED/COMPLETED en el historial del activo. La configuración de minimumStock queda en el historial de la categoría; editar otros datos de una categoría conserva su mínimo. La renovación registra planificación y completado; los movimientos de reemplazo siguen las operaciones de activos/asignaciones correspondientes.

### Preparar FCM

Firebase Admin Java está fijado a 9.11.0, comprobado en la [documentación oficial de instalación](https://firebase.google.com/docs/admin/setup). El backend utiliza su soporte para tokens de registro FCM; no trata un UUID de instalación como token/FID ni transforma un token Expo/APNs en FCM. El SDK todavía admite setToken para este contrato. La integración mobile deberá obtener el token nativo correcto para este proveedor. Web y mobile utilizan sesión y permisos reales. El centro web y la companion consultan las notificaciones personales de la misma API; la recepción push real en Android sigue requiriendo validación con el dispositivo registrado. El contrato actual de dispositivos contempla ANDROID/IOS. Consultar los README de ambos clientes para su ejecución y pruebas.

PUSH_ENABLED=false es el valor predeterminado. El centro de notificaciones funciona sin Firebase. Para registrar dispositivos se configura PUSH_TOKEN_KEY_BASE64 con 32 bytes aleatorios codificados en Base64, independiente del secreto JWT. Los tokens se guardan cifrados con AES-256-GCM y una huella SHA-256 única; las respuestas y logs de aplicación no los muestran. Conservar la clave estable al recrear el contenedor; cambiarla exige volver a registrar los dispositivos y reemplazar las asociaciones pendientes.

El registro exige JWT de sesión MOBILE vigente, installationId UUID generado y conservado por el cliente y cuerpo {"platform":"ANDROID","token":"token-nativo-de-FCM"} (también IOS). No acepta destinatario ni sessionId del cliente. Cada asociación queda vinculada a la sesión autenticada; un token con asociación activa ajena responde 409. Repetir el mismo registro actualiza su vigencia sin cancelar entregas. Cambiar token o sesión cancela las entregas anteriores y cambia revision; una asociación desactivada/revocada puede transferirse tras iniciar sesión nuevamente. DELETE recibe el id del registro devuelto por la API, no installationId.

Para habilitar el proveedor, configurar FCM_PROJECT_ID, PUSH_TOKEN_KEY_BASE64 y FCM_CREDENTIALS_FILE en el entorno local. FCM_CREDENTIALS_FILE debe apuntar a un archivo de cuenta de servicio fuera del repositorio, con los permisos del proyecto Firebase correspondiente. Docker Compose lo monta como secreto de solo lectura y GOOGLE_APPLICATION_CREDENTIALS apunta al archivo dentro del contenedor:

```sh
docker compose -f compose.yaml -f compose.push.yaml up --build -d --wait
```

No agregar ese archivo al repositorio, copiarlo al Dockerfile ni compartir sus valores en capturas o logs. .env.example contiene únicamente nombres vacíos y opciones públicas; .env conserva los valores de cada entorno. El arranque con push habilitado requiere proyecto, clave de protección y credenciales válidas. El arranque predeterminado no necesita esas credenciales. El backend no solicita credenciales reales durante las pruebas.

Las notificaciones nuevas generan PushDelivery para dispositivos habilitados con sesión vigente; registrar un dispositivo no reenvía el historial anterior. El trabajador procesa hasta 20 entregas por ciclo, cada 30 segundos, sin mantener transacciones durante la llamada externa. Usa reservas recuperables de diez minutos y hasta ocho intentos con espera creciente desde un minuto hasta una hora. Las entregas de más de siete días, sesiones revocadas/vencidas, usuarios inactivos, dispositivos deshabilitados o revisiones reemplazadas se descartan. UNREGISTERED deshabilita el token; los errores permanentes quedan FAILED; los temporales se reintentan, siguiendo los [criterios de FCM](https://firebase.google.com/docs/cloud-messaging/error-codes).

El payload visible contiene solo “Track IT / Tenés una nueva notificación” y notificationId. La app obtiene el detalle mediante su sesión; no viajan domicilios, credenciales ni comentarios privados. Un envío confirmado por FCM no garantiza recepción ni lectura en el teléfono. Ante una caída después de enviar y antes de confirmar, puede repetirse el push: el cliente debe deduplicar por notificationId. La lectura se conserva únicamente en notifications y no depende de FCM. La comprobación de recepción real, apertura, permisos y APK queda para la integración con el proyecto Firebase y los dispositivos de prueba.

### Mapas, ubicaciones, reportes y dashboard

Este bloque agrega consultas sobre el esquema existente V1–V11. No crea tablas, modifica migraciones ni envía domicilios a proveedores externos. Usa proyecciones JDBC con parámetros y transacciones de lectura REPEATABLE_READ para mantener consistencia entre filas, conteos y distribuciones. Todas las respuestas y descargas usan Cache-Control: no-store.

ADMIN/IT_SUPPORT/HR consultan globalmente usuarios, inventario y ubicaciones actuales. MANAGER consulta su equipo directo y activos actualmente asignados a ese equipo. EMPLOYEE no accede a los módulos administrativos de mapas, dashboard o reportes; mantiene sus endpoints personales. El dashboard incluye HR según la decisión aprobada y está integrado en la web.

| Método | Recurso | Uso |
| --- | --- | --- |
| GET | /api/v1/map/records | Registros USER/ASSET paginados y autorizados |
| GET | /api/v1/map/summary | Conteos del mismo conjunto filtrado |
| GET | /api/v1/map/records/{kind}/{id} | Detalle geográfico de un usuario o activo |
| GET | /api/v1/map/users/{id}/assets | Activos actualmente asignados a un usuario autorizado |
| GET | /api/v1/map/locations | Ubicaciones asociadas y sedes disponibles según alcance |
| GET | /api/v1/map/locations/{id} | Datos registrados y conteos de miembros visibles |
| GET | /api/v1/map/locations/{id}/records | Miembros visibles de esa ubicación, paginados |
| GET | /api/v1/reports/{kind} | Reporte ASSETS, ASSIGNMENTS, USERS o REQUESTS |
| GET | /api/v1/reports/{kind}/export | CSV de ASSETS o ASSIGNMENTS, solo ADMIN/IT_SUPPORT |
| GET | /api/v1/dashboard | Métricas reales y distribuciones por alcance |

Los valores kind en rutas y filtros son códigos en mayúsculas. Las colecciones devuelven items/page/size/totalElements/totalPages; page inicia en 0 y size admite 1–100. La autorización se aplica antes de filtros y conteos. Un identificador ajeno no amplía el alcance: los detalles responden 404 y los filtros de colecciones pueden producir resultados vacíos.

#### Consultas de mapa

/records y /summary aceptan kind=USER/ASSET, located=true/false, q y subjectUserId. /records también acepta page y size. /locations acepta q, located, page y size; los miembros de una ubicación aceptan kind, page y size. Los registros se ordenan por título/UUID y las ubicaciones por nombre/UUID. Las búsquedas tratan % y _ como texto literal.

Cada registro devuelve id (user:UUID o asset:UUID), resourceId, kind, title, subtitle, detail, city, province, latitude, longitude, status, subjectUserId, managerId, assignedUserId, assignedUserName, locationId, locationType, locationSource y hasCoordinates. Los estados conservan sus códigos del dominio. El detalle de ubicación agrega país, dirección y código postal registrados, junto con conteos de usuarios y activos visibles. Estas consultas omiten correos, teléfonos y credenciales.

USER usa su ubicación registrada. Un activo con asignación abierta usa la ubicación registrada del destinatario; uno sin asignación usa su ubicación base. locationSource diferencia USER_REGISTERED y ASSET_BASE. Si el destinatario no tiene coordenadas, el activo permanece sin localizar: no se sustituye su domicilio por la sede de stock. Las asignaciones devueltas no intervienen en la ubicación actual. Las coordenadas deben existir en par, estar en rango y pertenecer a una ubicación ACTIVE; 0,0 es válido. Las ubicaciones sin coordenadas o inactivas conservan su registro consultable, con coordenadas nulas y hasCoordinates=false.

No se generan coordenadas por nombre de ciudad ni se realiza seguimiento GPS. Son referencias registradas, no una confirmación de posición física actual. El catálogo global incluye oficinas/depósitos activos aunque estén vacíos; un Manager solo descubre ubicaciones asociadas a su equipo. No expone domicilios históricos desvinculados por adivinar su UUID. Si una ubicación es compartida, el Manager obtiene solo los miembros y conteos de su equipo, incluso en el detalle.

La web conecta el mapa con OpenStreetMap mediante carga explícita, sin enviar nombres ni domicilios al proveedor y sin claves comerciales. La aplicación mobile companion mantiene sus consultas personales y no requiere acceder a estas rutas administrativas.

#### Reportes y exportaciones

Los reportes aceptan q, status, from, to, categoryId, userId, page y size. La búsqueda de personas admite el nombre completo sin ampliar el alcance del actor. categoryId solo corresponde a ASSETS/ASSIGNMENTS; userId filtra destinatario/solicitante en ASSETS/ASSIGNMENTS/REQUESTS. Filtros incompatibles responden 400. status se valida según el tipo de reporte. Los estados y tipos de solicitudes incluyen el contrato definitivo del DER (ACCESS_REQUEST, ASSET_CHANGE, NEW_ASSET, SUPPORT y CLOSED, entre otros estados).

from/to son fechas ISO; ambos extremos se incluyen por día calendario UTC. El intervalo se aplica a creación de activos/usuarios/solicitudes y fecha de asignación en historiales. No reconstruye una fotografía del inventario a una fecha pasada. Las filas se ordenan por esa fecha y UUID descendentes. Se admiten fechas entre 0001 y 9999 y se rechazan intervalos invertidos.

ASSETS devuelve identidad, código, nombre, categoría, estado operativo, condición física, destinatario actual, ubicación base, fecha de alta y reserva logística. ASSIGNMENTS devuelve identidad del movimiento, activo, usuario, entrega/devolución, estado ACTIVE/RETURNED y condiciones físicas. USERS devuelve nombre, correo, área, puesto, estado, rol y fecha de alta; omite contraseñas, teléfonos y domicilios. REQUESTS devuelve código, título, tipo, prioridad, estado, solicitante y fecha; omite conversación y descripción privada.

Se aprobó la consulta histórica de asignaciones por reportes para HR global y Manager de su equipo directo. Esto no concede escritura ni acceso al endpoint operativo /assignments, que continúa reservado a ADMIN/IT_SUPPORT. En REQUESTS, HR consulta solamente las propias y Manager las propias y de su equipo; ADMIN/IT_SUPPORT consultan globalmente. El reporte no amplía permisos por conocer un userId.

La exportación usa los mismos filtros y alcance que la consulta y está reservada a ADMIN/IT_SUPPORT. El MVP exporta inventario y asignaciones; la web respeta esta restricción y no ofrece exportación de usuarios/solicitudes ni a HR/Manager. El formato es CSV UTF-8 con BOM, separador coma, cabecera y finales de línea CRLF. El nombre lo genera el servidor. Una consulta sin resultados devuelve 404/NO_EXPORT_RESULTS; más de 10000 registros devuelve 413/EXPORT_TOO_LARGE antes de generar datos, solicitando reducir el conjunto mediante filtros. No se devuelve un archivo parcial. El cliente web solicita `Accept: text/csv, application/json` para aceptar tanto archivos correctos como errores JSON, y valida el tipo del archivo antes de descargarlo.

Los campos se entrecomillan, las comillas internas se duplican y los prefijos que pueden interpretarse como fórmulas se marcan como texto, incluyendo casos con espacios o controles iniciales. La implementación sigue las recomendaciones de [OWASP para inyección en CSV](https://community.owasp.org/attacks/CSV_Injection); la protección corresponde al archivo original generado. Las descargas no modifican registros ni generan archivos permanentes con datos privados dentro del repositorio.

#### Métricas

/dashboard devuelve generatedAt, scopes, metrics y distributions. scopes explicita los alcances GLOBAL/DIRECT_TEAM/OWN/OWN_AND_DIRECT_TEAM para cada conjunto. Calcula inventario total/asignado/disponible/reservado/inactivo/perdido, usuarios activos/inactivos, asignaciones actuales y devueltas, solicitudes abiertas/pendientes de aprobación, envíos abiertos/demorados, procesos de ingreso/egreso y unidades pendientes de devolución, renovaciones próximas/vencidas y alertas vigentes/no confirmadas/críticas. Las distribuciones agrupan categorías de activos, estados de solicitudes y áreas de usuarios.

Disponible significa ACTIVE, sin asignación abierta ni reserva pendiente. Asignados y reservados pueden superponerse durante una devolución logística: son indicadores distintos y no una partición del total. Los envíos parcialmente recibidos siguen abiertos hasta su entrega total o el estado terminal permitido. Las solicitudes CLOSED/RESOLVED/REJECTED/CANCELLED no son abiertas. Renovaciones próximas comprende desde hoy hasta 30 días inclusive; vencidas comprende fechas anteriores, siempre sin completado ni cancelación. Las alertas mantienen el alcance y confirmación personal del módulo correspondiente y reflejan su evaluación periódica.

Las métricas se calculan dentro de una misma fotografía transaccional. Un Manager sin equipo obtiene ceros y distribuciones vacías; no recibe el stock global. HR participa del dashboard con solicitudes propias. No se generan porcentajes de variación ni indicadores ilustrativos sin una base histórica definida. La integración reemplazará los valores fijos del dashboard web por estos resultados.

La API y la web integran importación XLSX y referencias/comentarios de documentación con el alcance aprobado; los adjuntos físicos quedan fuera de esta etapa.

### Importación de inventario desde Excel

V12 incorpora asset_import_batches como soporte técnico del flujo de revisión/confirmación y agrega comments a asset_documents. Conserva los activos, referencias y migraciones anteriores. La lectura XLSX usa Apache POI 6.0.0, versión estable comprobada en la [publicación oficial](https://poi.apache.org/download.cgi). La web integra los endpoints de importación y referencias; mobile conserva su alcance companion.

ADMIN/IT_SUPPORT pueden descargar la plantilla, revisar un Excel y confirmar sus filas válidas. Cada fila representa un activo físico: 50 filas seleccionadas crean 50 activos con UUID y código AST propio. No hay columna cantidad ni generación implícita de múltiples unidades desde una fila. Los nombres pueden repetirse; las series no.

| Columna | Requerimiento |
| --- | --- |
| nombre | Obligatoria, hasta 120 caracteres |
| modelo | Obligatoria, hasta 120 caracteres |
| condicion | Obligatoria: NEW, GOOD, FAIR o POOR |
| categoria | Opcional si se elige categoryId al cargar; UUID o nombre exacto de categoría activa |
| sede | Opcional si se elige locationId al cargar; UUID o nombre exacto de una sede OFFICE/WAREHOUSE activa |
| serie | Opcional, hasta 100 caracteres; celda de texto para conservar ceros iniciales |
| ram | Opcional, hasta 40 caracteres |
| almacenamiento | Opcional, hasta 60 caracteres |
| estado | Opcional; ACTIVE por defecto, también INACTIVE o LOST |
| comentarios | Opcional, hasta 1000 caracteres; admite texto multilínea |

La plantilla resalta los encabezados obligatorios, conserva el formato de texto, incluye listas de condición/estado y una hoja de instrucciones. Los encabezados pueden reordenarse y se reconocen sin distinguir mayúsculas o tildes; nombre/modelo/condicion deben existir y no se admiten encabezados duplicados ni desconocidos. Las filas completamente vacías se ignoran. Se conserva el número físico de fila para corregir el Excel. Los valores por fila de categoría/sede prevalecen sobre los elegidos para el archivo. Los nombres de sedes ambiguos requieren UUID; no se crean categorías ni ubicaciones automáticamente. Para elegir valores existentes se usan /api/v1/asset-categories?active=true y /api/v1/shipments/sites.

| Método | Recurso | Uso |
| --- | --- | --- |
| GET | /api/v1/asset-imports | Lista lotes propios con page/size, estado, fechas y conteos, sin exponer el contenido de otros operadores |
| GET | /api/v1/asset-imports/template | Descarga la plantilla .xlsx |
| POST | /api/v1/asset-imports/preview | Recibe multipart/form-data con file y categoryId/locationId opcionales |
| GET | /api/v1/asset-imports/{id} | Recupera la revisión vigente del propietario |
| POST | /api/v1/asset-imports/{id}/confirm | Confirma {"selectedRows":[2,3,5]} |
| GET | /api/v1/asset-imports/{id}/result | Recupera el comprobante del lote confirmado |
| DELETE | /api/v1/asset-imports/{id} | Descarta un lote pendiente propio |

La web integra descarga de plantilla, carga multipart, revisión por filas, selección, confirmación y recuperación. La lista paginada filtra por propietario antes del conteo; permite recuperar cargas cuya respuesta se perdió. Una confirmación incierta se consulta mediante GET result o se reintenta expresamente con la misma selección y el mismo lote. No se repiten escrituras automáticamente.

La vista previa devuelve id, vigencia, totalRows/validRows/invalidRows y rows con rowNumber, valores interpretados, datos normalizados y errors (campo, código y mensaje). Todavía no crea activos. Detecta campos obligatorios vacíos, tamaños inválidos, estados o condiciones incorrectos, series existentes/repetidas dentro del archivo, fórmulas y referencias inexistentes/inactivas. Una serie numérica se rechaza para evitar importar un valor que Excel haya truncado o convertido. Las series duplicadas dentro del Excel invalidan todas sus apariciones; se debe corregir el archivo.

La confirmación recibe exclusivamente números de filas válidas de ese lote; no acepta nuevos datos del activo ni puede modificar lo revisado. Revalida categorías, sedes, series y permisos actuales. Si una fila seleccionada dejó de ser válida o falla una escritura, revierte todas las altas y eventos de esa confirmación y conserva la revisión pendiente. Permite confirmar un subconjunto de filas válidas; las omitidas quedan identificadas como inválidas o NOT_SELECTED en rejectedRows del comprobante. Cada activo importado usa el servicio normal de inventario y registra ASSET_CREATED y ASSET_IMPORTED con actor, batchId y fila, sin duplicar comentarios en el historial. Las secuencias de códigos pueden dejar huecos después de una transacción revertida.

La respuesta incluye importedCount, skippedCount, activos creados y filas omitidas con sus motivos. Repetir o disputar simultáneamente la misma confirmación devuelve el mismo resultado y no crea nuevos activos. Reutilizar el lote con otra selección responde 409. Un nuevo lote del mismo archivo constituye otra operación: sin series u otros identificadores únicos no se presume que nombres iguales representan el mismo equipo físico.

Cada lote pertenece al operador que lo cargó; otro operador, incluso ADMIN, recibe 404. Las revisiones vencen a las 24 horas (410 mientras permanezcan registradas), con hasta diez pendientes por operador y posibilidad de descartarlas. Un trabajo horario elimina revisiones vencidas; una nueva carga también limpia las vencidas del mismo operador. Al confirmar se vacían los valores originales y se conserva el comprobante mínimo, sus filas y motivos, actor y fechas. El archivo original no se almacena permanentemente. Las respuestas usan Cache-Control: no-store.

Solo se admiten .xlsx, hasta 5 MiB y 1000 filas físicas de datos. Los libros .xls deben guardarse como .xlsx. Se rechazan macros, vínculos a otros libros, objetos embebidos y fórmulas; no se evalúan fórmulas ni se consultan enlaces externos. Antes de cargar el libro en memoria se limitan entradas ZIP, tamaño expandido (10 MiB por entrada y 25 MiB total), estructura XML, profundidad, celdas y cadenas compartidas. El lector XML deshabilita DTD y entidades externas. El servidor permite solicitudes multipart de hasta 6 MiB y devuelve errores sanitizados 400/413/415 según corresponda.

### Referencias y comentarios de documentación

El alcance aprobado para esta etapa comprende metadatos, enlaces y comentarios. No recibe archivos adjuntos, descarga enlaces ni crea almacenamiento S3/local. asset_documents conserva su estructura del DER y agrega comments; las referencias existentes permanecen intactas, con comentarios inicialmente vacíos.

| Método | Recurso | Uso |
| --- | --- | --- |
| GET, POST | /api/v1/assets/{assetId}/references | Consulta paginada o registra referencia |
| GET, PUT | /api/v1/assets/{assetId}/references/{id} | Consulta o reemplaza los metadatos |

La web integra estas operaciones dentro del detalle del activo, con consulta paginada, alta, edición y comentarios. Todas las operaciones están reservadas a ADMIN/IT_SUPPORT según el CU de documentación. POST/PUT recibe name (hasta 255), url HTTPS válida (hasta 2048, sin credenciales incrustadas), type=INVOICE/PHOTO/WARRANTY/OTHER y comments opcional (hasta 1000). PUT reemplaza esos campos y limpia comments si se omite. El backend valida el formato del enlace, sin abrirlo ni afirmar que el documento externo está disponible. La protección y disponibilidad del destino corresponden a ese servicio y sus permisos.

Las respuestas devuelven id, assetId, name, url, type, comments, recordedByUserId y createdAt. No aceptan actor/fecha arbitrarios. Se evita registrar la misma URL nuevamente dentro del activo. Una referencia de otro activo responde 404. La consulta usa page/size habituales, orden cronológico y Cache-Control: no-store. No hay borrado físico por API. Las altas/cambios registran ASSET_REFERENCE_ADDED/UPDATED en el historial del activo; una edición sin cambios no agrega eventos. Ese historial conserva referencias técnicas y campos modificados, sin copiar URLs ni comentarios privados.

### Renovaciones unificadas y reconciliación V13

asset_renewals es la fuente de verdad de planificación e historial. assets.renewal_date se conserva como proyección de la única renovación pendiente para mantener los DTOs, filtros y orden del inventario. JPA la mapea como propiedad de solo lectura; los triggers PostgreSQL la actualizan al programar, reprogramar, completar, cancelar o eliminar un registro de renovación. La base rechaza escribir una fecha diferente directamente en assets. Una renovación pendiente exige renewed_at y cancelled_at vacíos.

El alta de un activo con renewalDate programa su renovación dentro de la misma transacción. PUT del activo conserva su semántica de reemplazo: una fecha crea/reprograma el plan pendiente; null u omisión lo cancela conservando su registro. Los comentarios específicos de renovación se mantienen al editar la fecha desde el formulario general de activos. El endpoint específico de renovaciones actualiza esa misma planificación y su fecha visible en el activo. Completarla limpia la fecha proyectada. Repetir el completado de un registro histórico no altera una planificación nueva.

POST /api/v1/assets/{assetId}/renewals/{id}/cancel permite cancelar una planificación pendiente; requiere ADMIN/IT_SUPPORT, igual que programar, editar y completar. Repetir la cancelación es idempotente. Los registros completados/cancelados no admiten edición. La respuesta de renovación agrega cancelledAt, cancelledByUserId y legacy; recordedByUserId puede ser null únicamente para registros heredados identificados como legacy. Las cancelaciones registran ASSET_RENEWAL_CANCELLED por recurso, sin un módulo genérico adicional. Alertas y métricas excluyen tanto completadas como canceladas.

V13 conserva usuarios, activos y registros previos, y reconcilia los datos con estas reglas:

- Un plan pendiente existente en asset_renewals prevalece como fecha vigente.
- Una fecha de assets que no aparece en el historial se incorpora como heredada. Si ya existe otro plan pendiente, se conserva como registro heredado cancelado y no sustituye el vigente.
- Si la fecha heredada ya coincide con un registro completado, no se reactiva esa planificación. Si existe otra fecha nueva sin plan pendiente, se conserva como planificación heredada.
- Si no queda plan pendiente, la proyección del activo queda vacía. Todas las fechas previas siguen representadas en el historial.

Los registros incorporados por migración tienen legacy=true, createdAt correspondiente a la reconciliación y autor vacío: no se atribuye una acción histórica desconocida a un administrador. Una cancelación heredada por discrepancia también se identifica como tal, sin actor inventado. Las notas y autores de registros ya existentes permanecen intactos. La prueba de actualización incluye fechas solo en activos, planes discrepantes, completados coincidentes, fechas diferentes y planes existentes con proyección vacía, además de validar las migraciones V1–V12 originales.

### Errores inesperados y despacho interno

Los fallos inesperados de MVC devuelven HTTP 500 con el formato ApiError habitual: code=INTERNAL_ERROR, mensaje genérico y fields vacío. La respuesta es application/json y Cache-Control: no-store, incluso si se solicitó HTML. X-Request-ID identifica el fallo en el log de aplicación, que conserva tipo y referencia sin copiar el mensaje privado ni la excepción completa. No se devuelven SQL, credenciales, rutas internas ni trazas.

Un ErrorController propio conserva ese formato cuando el contenedor despacha un error de servlet o filtro. Spring Security permite únicamente DispatcherType.ERROR para ese recorrido interno; /error no se vuelve una ruta pública y sus parámetros no controlan el estado ni los mensajes. Se mantiene el rechazo de accesos anónimos y permisos insuficientes. Las respuestas conocidas 400/401/403/404/405/409/413/415 conservan su clasificación; las rutas inexistentes dentro del alcance autorizado devuelven 404 en lugar de quedar ocultas por el despacho de seguridad.

Las pruebas utilizan controladores, un servlet y un filtro exclusivos de src/test y del perfil de prueba error-probe-tests. Comprueban errores reales por HTTP, respuestas sanitizadas, solicitud HTML, identificador de incidente, estados esperados y acceso directo a /error. Esos componentes no se empaquetan en la API de producción.

## Despliegue del MVP en Cloud Server

La configuración de producción es independiente de la local: `compose.production.yaml`. Requiere Linux, Docker/Compose, Python 3 y `flock` (util-linux), 2 vCPU y 4 GB RAM como dimensionamiento inicial sujeto a medición. Incluye la web estática detrás del proxy compartido; mobile se distribuye como APK.

Los únicos puertos publicados son 80 y 443 del proxy Caddy 2.11.9, fijado por digest. Los dominios de web y API deben apuntar al servidor, con ambos puertos habilitados en el firewall. El acceso SSH usa el puerto provisto por DonWeb (5277 en este entorno), restringido a las IP administrativas. PostgreSQL y la API no publican sus puertos al host. Caddy solicita un certificado Let's Encrypt y conserva cuenta/certificados en volúmenes persistentes; reemplaza encabezados reenviados del cliente antes de entregarlos a Tomcat. La cuenta de aplicación no recibe contraseña administrativa ni de migración.

Desde `/opt/trackit`, como el usuario de despliegue:

```sh
python3 infra/production/configure.py --domain api.trackit.uno --web-origin https://trackit.uno
sh infra/production/deploy.sh
python3 infra/production/verify.py https://api.trackit.uno --web-origin https://trackit.uno
sh infra/production/create-admin.sh
```

El configurador solicita el correo del operador para certificados y genera secretos aleatorios en `.secrets/production.env` (0600, directorio 0700). Nunca imprime sus valores ni reemplaza una configuración existente. `.env` local no se reutiliza. `infra/production/.env.example` solo documenta los campos. Conservar una copia cifrada de los secretos fuera del servidor; alterar contraseñas del archivo no rota las cuentas PostgreSQL existentes.

El despliegue valida dominios, CORS y Compose, construye las imágenes de API y web, inicia/verifica PostgreSQL, genera un backup, detiene la API anterior, ejecuta `--migrate` y luego levanta API/web y recrea el proxy para aplicar su configuración. Hay una breve interrupción durante las actualizaciones. Una migración fallida detiene el despliegue y deja la API detenida para evitar ejecutar código contra un esquema incompatible. El comando usa exactamente el Flyway y las migraciones del mismo artefacto; no inicia Spring ni necesita JWT o contraseña runtime. El perfil `production` desactiva Flyway dentro de la API y conserva `ddl-auto=validate`. El bootstrap del primer ADMIN utiliza la cuenta runtime y conserva sus restricciones de instalación vacía; solicita contraseña de forma oculta. No hay usuarios demo.

Si se olvidó la contraseña de un ADMIN existente, una persona con acceso autorizado al servidor puede ejecutar `sh infra/production/recover-admin.sh` desde una terminal SSH interactiva. Antes de usarlo, actualizar el checkout y desplegar la imagen que contiene este comando. Solicita correo, nueva contraseña oculta y confirmación; aplica la política de contraseñas y solo acepta cuentas ADMIN activas. Actualiza el hash BCrypt, revoca todas las sesiones del usuario y registra la recuperación en su historial, en una única transacción. No crea usuarios, cambia roles ni reactiva cuentas. No hay endpoint HTTP de recuperación ni dependencia de correo. No guardar la contraseña en archivos, argumentos o historial de shell. Los privilegios SSH/Docker permiten esta operación administrativa y deben mantenerse restringidos. `create-admin.sh` continúa reservado exclusivamente para una base sin usuarios.

La API tiene límite de 1536 MiB y heap máximo del 60%; PostgreSQL 768 MiB, web 128 MiB y proxy 128 MiB. Las conexiones de aplicación se limitan a ocho y los logs Docker rotan en tres archivos de 10 MiB por servicio. Para probar otro entorno usar un `COMPOSE_PROJECT_NAME` distinto, sin compartir volúmenes ni credenciales. Los puertos 80/443 deben estar libres antes del primer despliegue. El script no realiza `git pull`, merge ni push: revisar y actualizar previamente el commit a desplegar.

### Operación y backups

```sh
sh infra/production/compose.sh ps
sh infra/production/compose.sh logs --tail=80 api proxy
sh infra/production/backup.sh
```

Las copias son `pg_dump -Fc` consistentes, verificadas con `pg_restore --list`, guardadas en `.backups` (0700, archivos 0600) y acompañadas por SHA-256. Se conservan siete días; la eliminación se limita a archivos generados con el patrón propio y sucede después de crear/verificar una copia nueva. Un bloqueo impide copias concurrentes y otro impide despliegues simultáneos. Los dumps contienen datos personales y hashes: no publicarlos ni agregarlos a Git. La validación del índice no sustituye una prueba de restauración.

Para programar la copia diaria, crear primero `.backups` con `sh infra/production/backup.sh`, abrir `crontab -e` como `deploy` y agregar:

```cron
15 3 * * * /bin/sh /opt/trackit/infra/production/backup.sh >> /opt/trackit/.backups/backup.log 2>&1
```

La hora corresponde a la zona horaria del servidor. Estas copias locales no protegen frente a perder el servidor. Una copia cifrada fuera del Cloud Server y su prueba de recuperación son medidas operativas recomendadas; la ampliación de backups, destino externo y automatización no forman parte del alcance de este cierre del MVP. La copia semanal del proveedor es una protección complementaria.

Para ensayar una restauración, usar exclusivamente una base vacía de prueba con las mismas cuentas/roles, restaurar el dump con `pg_restore --exit-on-error` y comprobar migraciones y conteos antes de considerarlo recuperable. Ante un incidente, conservar el volumen original; no ejecutar `down -v` ni borrar datos para solucionar un fallo de arranque. Respaldar también configuración/secretos y certificados por separado. Volver a una imagen anterior no deshace migraciones; solo es válido si el esquema mantiene compatibilidad.

### Activar FCM en producción

FCM comienza desactivado. Preparar la cuenta de servicio fuera del repositorio de despliegue, por ejemplo `/home/deploy/.config/trackit/firebase/service-account.json`, con directorio privado 0700 y archivo 0444. La lectura del archivo depende del directorio privado en el host; el archivo montado debe poder ser leído por el usuario no root de la API dentro del contenedor. No usar un directorio público ni un archivo privado 0600 de otro UID que el contenedor no pueda leer.

En `.secrets/production.env`, completar `FCM_CREDENTIALS_FILE` con esa ruta absoluta y confirmar `FCM_PROJECT_ID=trackit-dv`; mantener estable `PUSH_TOKEN_KEY_BASE64`. Cambiar `PRODUCTION_PUSH_ENABLED=true` para que el wrapper agregue `compose.production.push.yaml`. Verificar que Firebase Cloud Messaging API esté habilitada y que la cuenta tenga permiso de envío; nunca montar `google-services.json` Android como cuenta de servicio. Repetir `sh infra/production/deploy.sh`, registrar el Android desde Perfil y probar un evento nuevo de negocio. El overlay local `compose.push.yaml` no se usa en este entorno.

Luego de verificar el endpoint HTTPS y login, configurar mobile con `EXPO_PUBLIC_API_BASE_URL=https://api.trackit.uno/api/v1`, crear/vincular EAS y completar la APK y pruebas reales. La web usa el origen permitido `https://trackit.uno`; agregar otros orígenes solo al implementarlos. El correo SMTP es una integración opcional, desactivada hasta completar la configuración siguiente.

### Activar correo transaccional

Se utiliza EnvíaloSimple Transaccional de DonWeb con `notificaciones@trackit.uno`, SMTP `smtp.envialosimple.email:587`, autenticación y STARTTLS obligatorio con verificación de certificado. Las credenciales SMTP son distintas de las del panel DonWeb. La oferta pública Trial incluye 1.000 envíos durante un mes y 100 por hora; no es una asignación gratuita mensual permanente. Confirmar vigencia y créditos en el panel antes de activar. Referencias: [configuración SMTP](https://soporte.donweb.com/es/articles/16019223-envialosimple-transaccional-configurar-el-envio-por-smtp), [verificación de dominio](https://soporte.donweb.com/es/articles/16014969-envialosimple-transaccional-configurar-la-cuenta-y-verificar-un-dominio) y [planes](https://envialosimple.com/es-es/transaccional).

1. En el panel de EnvíaloSimple, verificar la cuenta y agregar `trackit.uno`. Copiar exactamente los cinco registros indicados para SPF, DKIM, RETURN PATH, DMARC y DNS CHALLENGE en el DNS autoritativo del dominio. No reemplazar los registros A de web/API ni crear varios SPF para un mismo nombre; si ya existe uno, unificar sus autorizaciones. Pulsar “Comprobar registros” hasta que el dominio figure verificado.
2. Abrir Dominios → Listado → administrar el dominio → Integración SMTP. Obtener usuario y contraseña SMTP sin compartirlos en chat, Git, argumentos de comandos ni capturas. Consultar también el vencimiento exacto de prueba/créditos.
3. Tras actualizar el checkout aprobado de `main`, ejecutar el despliegue normal con correo desactivado para instalar V14. En el servidor, desde `/opt/trackit`, ejecutar `python3 infra/production/configure-mail.py`. Solicita confirmación de dominio verificado, usuario SMTP, contraseña oculta y vencimiento UTC. Conserva las claves de base, JWT y Firebase. No sobrescribe un archivo SMTP existente.
4. El script deja `PRODUCTION_MAIL_ENABLED=false`. Editar exclusivamente ese valor a `true` en `.secrets/production.env` usando un editor privado y ejecutar `sh infra/production/deploy.sh`. El wrapper incorpora `compose.production.mail.yaml` y conserva el overlay push si estaba activo. Comprobar contenedores y `python3 infra/production/verify.py https://api.trackit.uno --web-origin https://trackit.uno`.
5. Con un empleado activo que tenga un correo real, generar desde otro usuario una asignación, devolución, comentario de solicitud, cambio de envío o proceso que le corresponda. Esperar el procesamiento periódico (30 segundos), revisar bandeja/spam y el panel del proveedor. El correo contiene un aviso genérico y el enlace HTTPS a las notificaciones; al abrirlo debe requerir la sesión web correspondiente. No es necesario recompilar la APK.

La contraseña queda en `.secrets/smtp-password`, fuera de Git, montada de solo lectura mediante un secreto de Compose. El directorio tiene permisos 0700 y `production.env` 0600. El archivo SMTP tiene lectura para el usuario no root del contenedor (0644); el directorio privado impide el acceso de otros usuarios del host. No moverlo a un directorio público. No usar `docker compose config` sin `--quiet` para compartir la configuración. Desactivar con `PRODUCTION_MAIL_ENABLED=false` y redesplegar; las notificaciones internas y FCM continúan funcionando.

V14 agrega `email_deliveries` (un envío por notificación) y `email_budgets` (contadores persistentes). Solo se encolan eventos nuevos de asignaciones/devoluciones, solicitudes, envíos y procesos de empleados mientras el correo está activo, en la misma transacción que la notificación. No se reenvían avisos históricos ni se agregan correos de alertas automáticas. No existe un endpoint público de envío o recuperación de contraseñas en este bloque. Los destinatarios y permisos son los ya establecidos por cada evento; se vuelve a comprobar que el usuario esté activo y conserve el correo registrado al encolar. La cola vence a las 24 horas.

Los límites iniciales son 1.000 intentos por mes UTC y 100 por hora UTC; incluyen reintentos para no subestimar consumo. `MAIL_STOP_AT` es una fecha de corte interna: detiene la cola al alcanzarla y agrega un límite total de 1.000 para ese período, incluso si cruza un cambio de mes. No extiende la vigencia de los créditos del proveedor. No modificar esa fecha para recuperar cuota sin comprobar créditos con el proveedor. Las cuotas también pueden consumirse desde otros clientes del mismo proveedor, fuera del control de Track IT.

El worker reserva filas con bloqueo y lease; el envío de red sucede fuera de la transacción del negocio. Reintenta rechazos SMTP temporales explícitos (4xx) y errores seguros previos a la conexión, con espera exponencial entre 60 y 3.600 segundos, hasta ocho intentos. Una desconexión o timeout ambiguo, o un proceso interrumpido durante el envío, deja `UNKNOWN` y no se reintenta automáticamente: SMTP no garantiza entrega exactamente una vez. Los fallos permanentes quedan `FAILED`. Un fallo del proveedor no revierte la asignación o solicitud ya guardada. No se copian comentarios, domicilios ni datos de activos en el asunto/cuerpo, ni se registran credenciales, destinatarios o respuestas privadas de SMTP en logs.

Para revisar estados sin exponer direcciones:

```sh
sh infra/production/compose.sh exec -T db psql -U postgres -d trackit -c \
  "SELECT status, count(*) FROM trackit.email_deliveries GROUP BY status ORDER BY status;"
```

`SENT` significa aceptado por SMTP, no entrega garantizada a la bandeja. Revisar rebotes en el proveedor y resultados `UNKNOWN` antes de cualquier intervención manual; no restablecer filas a `PENDING` indiscriminadamente. La recepción real de correo fue confirmada por el operador el 14/11/2026. El envío está pausado desde EnvíaloSimple para conservar créditos. Esa pausa no desactiva la cola de Track IT: para evitar nuevos intentos, establecer `PRODUCTION_MAIL_ENABLED=false` y redesplegar; los eventos generados mientras está desactivado no se encolan para correo. No reactivar filas fallidas ni ampliar cuotas automáticamente al reanudar.

Validación local: suite general de 461 pruebas del backend contra PostgreSQL descartable; 11 pruebas específicas de correo en su versión final, incluidas activación del contexto, transacción revertida, ausencia de backfill, destinatarios modificados, cuotas concurrentes, vencimiento de prueba, interrupciones y rechazo real de un servidor local sin STARTTLS antes de transmitir credenciales o mensajes. Dos pruebas Python comprueban preservación de secretos, contraseña literal y combinaciones de overlays. Compose se validó con datos sintéticos, comprobando que ambos montajes FCM/SMTP se conservan. No se enviaron correos externos.

Las pruebas específicas se pueden ejecutar con el Compose de pruebas del backend y el filtro Gradle `test --tests '*EmailIntegrationTest' --tests '*SmtpEmailGatewayTest'`. Para el configurador, ejecutar `python3 -m unittest discover -s infra/production -p 'test_mail_configuration.py'` desde la raíz.

Validación local del despliegue: compilación de la imagen, pruebas del comando de migración, instalación de V1–V13 e idempotencia, API sin credenciales DDL/admin, TLS con CA explícita de prueba, login/refresh/logout MOBILE, cookies WEB Secure/HttpOnly, rechazo de origen, cabeceras falsas sin eludir el límite de login y script completo de despliegue. Se restauró un dump en otra base y se comprobaron usuario e historial de migraciones. Una contraseña de migración incorrecta hizo fallar el despliegue dejando API detenida; al restablecerla, el redespliegue recuperó el servicio conservando datos. Las pruebas usaron un proyecto Docker descartable y puertos loopback; no solicitaron certificados públicos. HTTPS Let's Encrypt real, cron/offsite, FCM y acceso desde dispositivos requieren validación en el servidor final.

La publicación web y su prueba aislada del build estático con HTTPS se describen en el [README de web](../web/README.md#publicación-https). `WEB_DOMAIN` usa `trackit.uno` cuando no está definido en una instalación anterior. No reemplazar los secretos existentes al actualizar. El bootstrap ADMIN del ejemplo anterior es solo para una base vacía.

### Estado de validación final — 14/11/2026

La comprobación pública del 14/11/2026 confirmó API disponible, perfil protegido con 401 JSON, HTTPS, cabeceras web, rutas SPA y assets publicados. El operador confirmó que una notificación real llegó al Android y abrió la solicitud correspondiente, y que el correo SMTP real se recibe correctamente. El envío de correo está pausado por decisión del operador. Queda por registrar la aceptación manual de los cinco roles y la matriz completa de escenarios push en la versión publicada; las pruebas automatizadas aisladas no sustituyen esa aceptación. Los scripts de respaldo existentes se conservan; no se agrega un bloque de recuperación o copia externa en este cierre.

El cierre automatizado del 14/11/2026 volvió a comprobar la integración de ambos clientes contra API/PostgreSQL descartables. Web aprobó lint, build, 29 pruebas unitarias, integración REST y 37 escenarios de Chrome con alertas activas. Mobile aprobó lint, TypeScript, 13 pruebas unitarias y su integración REST de identidad, consultas propias, paginación, solicitudes, lectura de avisos, rotación y revocación. Las seis pruebas Python de publicación y configuración SMTP también pasaron. La primera ejecución de navegador tuvo un timeout aislado de login; la repetición completa pasó y no permite atribuir una causa a ese incidente. No se modificaron datos de producción ni se enviaron correos/push externos durante estas pruebas. No se generó otra APK ni se cambió código funcional en este cierre.

## Aprobación adicional de solicitudes existentes

V15 agrega `requests.approval_requested_by_user_id` para conservar quién pidió la aprobación adicional; no modifica migraciones aplicadas ni agrega tipos o estados. ADMIN/IT_SUPPORT pueden solicitarla una sola vez en SUPPORT/ACCESS_REQUEST con estado SUBMITTED, IN_PROGRESS o WAITING_USER. `POST /api/v1/requests/{id}/approval-request` recibe únicamente `{ "reason": "Motivo requerido" }`, máximo 1.000 caracteres. No acepta un Manager elegido desde el cliente. El servidor obtiene el Manager actual, activo, con rol MANAGER y diferente del solicitante; sin él, rechaza la operación sin cambios parciales. El motivo queda como comentario, con actor y fecha, y el historial registra REQUEST_APPROVAL_REQUESTED sin duplicar el texto privado.

La solicitud pasa a PENDING_APPROVAL y conserva el responsable de atención. No se puede iniciar, resolver ni reasignar atención hasta la decisión; se mantienen comentarios y cancelación propia según sus reglas. Solo el Manager actual puede decidir y nunca sobre su propia solicitud. Aprobar produce APPROVED, avisa al solicitante y a Soporte/ADMIN involucrado y habilita continuar hasta CLOSED. Rechazar exige motivo, produce REJECTED como estado terminal y avisa al solicitante y al operador que pidió la aprobación, si conserva permisos. No se fuerza CLOSED ni se pierde el motivo del rechazo. Los flujos automáticos de equipamiento siguen vigentes y no admiten esta petición adicional.

Los DTOs incorporan `approvalRequired` y `approvalRequestedById`, y `allowedActions` agrega REQUEST_APPROVAL cuando corresponde. Las decisiones y cambios de estado se serializan con las operaciones existentes; las restricciones PostgreSQL impiden atención de una solicitud que requiere aprobación sin un aprobador registrado. Las notificaciones usan las mismas colas FCM/SMTP, sujetas a su configuración. Desplegar la API con V15 antes de utilizar la nueva acción web.

### Validación de los bloques del 15/11/2026

La suite backend final aprobó 467 pruebas contra PostgreSQL descartable. La prueba de actualización heredada se ejecutó aparte en otra base vacía: V14 y V15 conservaron columnas y datos previos, V15 fue idempotente y sus restricciones rechazaron aprobación implícita y atención sin aprobador. Se comprobaron permisos por rol, aprobación por el Manager actual, rechazo terminal con motivo, concurrencia sin eventos duplicados y notificaciones al solicitante y operador. Las pruebas de aprobación usan un contexto propio que se cierra al finalizar la clase para liberar conexiones; no se ampliaron los límites de login ni los de producción.

El cliente mobile de `feat/mobile-mvp` volvió a pasar su integración contra esta API V15: mensajes propios con autor de sesión, recursos ajenos rechazados y sesión/paginación/lectura/revocación. La combinación de ambas ramas se comprobó sin conflictos. No se modificaron datos de producción ni se enviaron avisos externos en las pruebas. Para publicar, revisar y fusionar ambos PR a main, actualizar el servidor y ejecutar el despliegue habitual antes de probar el chat en la APK 1.0.2 y la aprobación en web. Las pruebas físicas del teclado/tema/push de esa APK quedan a cargo de la aceptación en Android.

### Cierre de asignaciones por pérdida o inactivación

Al guardar un activo como LOST o INACTIVE, tanto por PUT /assets/{id} como por /state, se cierra su asignación vigente en la misma transacción. La migración V16 agrega closure_reason (ASSET_LOST/ASSET_INACTIVE), conserva las devoluciones anteriores y no modifica retroactivamente equipos existentes. La respuesta de escritura incluye closedAssignment para informar al operador quién dejó de tener el activo; el usuario recibe una notificación contextual y los canales configurados. La operación repetida no duplica avisos ni cierres. Reactivar el activo no restablece la asignación anterior.

El contrato de asignaciones distingue ACTIVE, RETURNED (devolución física) y CLOSED (finalizada sin devolución). Los cierres sin devolución no guardan una condición de recepción ficticia ni trasladan la ubicación base. Las consultas y exportaciones usan la fecha de cierre, y el filtro RETURNED excluye estos cierres. Un envío abierto que reserve el equipo bloquea el cambio hasta resolver su logística. Se conserva el historial de acciones y el motivo de cierre.

### Inactivación y solicitudes personales

`GET /api/v1/users/{id}/inactivation-preview` permite a ADMIN, Soporte y RH revisar los equipos asignados antes de inactivar una cuenta, respetando las mismas restricciones de cuentas protegidas. `PUT /users/{id}/status` devuelve además `assignedAssets` con código, nombre, modelo, serie, categoría, estado, condición y fecha de asignación. Inactivar revoca las sesiones y conserva las asignaciones; la devolución puede registrarse posteriormente por el flujo habitual.

`POST /api/v1/me/requests` permite crear solicitudes propias a los cinco roles. Las referencias de equipos siempre se limitan a asignaciones vigentes del usuario autenticado, incluso para ADMIN/Soporte/RH. Reutiliza validaciones, aprobaciones y avisos del servicio compartido; `GET /me/requests/item-categories` ofrece únicamente categorías activas para solicitar equipamiento. No requiere nuevas migraciones.

### Recuperación de equipos y pérdidas en offboarding

La migración V17 agrega a los vínculos de asignación del proceso la resolución, motivo, responsable y fecha; para una recepción posterior también conserva condición y ubicación. Las confirmaciones existentes no se inventan ni se completan automáticamente al migrar. Los egresos en curso incorporan asimismo asignaciones cerradas por pérdida/inactivación que todavía no tienen una resolución de un egreso completado.

`POST /api/v1/employee-lifecycles/{id}/assignments/{assignmentId}/resolution` requiere ADMIN/IT_SUPPORT, `outcome` (`LOSS_ACCEPTED` o `RECEIVED`), `reason` no vacío de hasta 1000 caracteres y `confirmed: true`. No admite confirmación de equipos propios; Soporte no confirma equipos de ADMIN/IT_SUPPORT. RH coordina y cierra dentro de sus permisos habituales, pero no autoriza pérdidas ni recepciones. El endpoint solo opera sobre asignaciones cerradas sin devolución de un egreso en curso; las asignaciones vigentes se devuelven por el flujo habitual.

Una pérdida exige estado operativo LOST, no registra condición/ubicación recibidas y conserva el activo fuera de los disponibles. Una recepción física posterior exige `receivedCondition`, acepta `locationId` activo opcional (o conserva la ubicación base activa) y registra el hecho sin reescribir el cierre previo de la asignación ni habilitar el activo automáticamente. Se rechazan equipos reservados o asignados actualmente. Puede registrarse una recepción posterior a una pérdida aceptada mientras el egreso siga abierto; cada acción permanece en el historial del proceso y del activo.

El cierre y la tarea de recuperación vuelven a verificar todas las asignaciones, incluidas las cerradas sin devolución: deben estar recibidas o tener una pérdida documentada cuyo activo siga LOST. También se mantienen los bloqueos por tareas, envíos y cuentas protegidas. Una confirmación repetida devuelve 409 para evitar duplicados. Las pérdidas documentadas, responsables, fechas y motivos se consultan desde las asignaciones vinculadas; los procesos completados conservan su historial.

### Controles de seguridad y migración V18

V18 agrega contadores persistentes, recuperación por correo e integridad de sus fuentes de entrega. Desplegar API y web juntas: el contrato anterior `newPassword` para restablecimiento administrativo ya no es válido. La clave de cifrado de recuperación se deriva con separación de propósito del secreto JWT existente; al rotarlo, cancelar o volver a emitir enlaces pendientes. No hay secretos nuevos en el repositorio. Mantener el envío SMTP habilitado también en el proveedor para que lleguen los enlaces; solicitar de nuevo no saltea la espera de 15 minutos por destinatario.

Los límites se comparten por usuario entre rutas web/mobile, son persistentes en PostgreSQL y responden 429; si el contador no está disponible se rechaza con 503. Login combina IP (100/5 minutos), par IP/cuenta (5/5 minutos) y cuenta (20/5 minutos); refresh limita IP (240/5 minutos) y usuario (60/5 minutos). API autenticada: 600/minuto; solicitudes: 30/hora; comentarios: 10/minuto y 60/hora; importación: 5/15 minutos; dispositivos: 30/15 minutos, máximo 5 activos; exportación: 20/15 minutos; recuperación administrativa: 10/hora; sesiones: máximo 20 activas. La cola admite 2.000 correos pendientes/en envío y 100 recuperaciones pendientes. Un correo de negocio omitido por saturación conserva la notificación interna. Revisar los eventos `security_event` y alertas locales `security_alert` en logs; no sustituyen un SIEM. Caddy registra accesos sin cabeceras, IP ni URI.

Excel se analiza fuera del bloqueo global y de transacciones de escritura. La persistencia del preview es breve y bloquea al operador; la confirmación mantiene revalidación transaccional. El bloqueo global de identidad tiene espera máxima de 3 segundos. Ver el informe de pruebas de seguridad en `docs/testing`.
