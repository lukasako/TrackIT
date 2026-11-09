# Track IT API

Base Kotlin/Spring Boot compartida por web y mobile. Incluye contenedores, migraciones, entidades y repositorios del núcleo de usuarios, roles, ubicaciones, inventario, asignaciones y trazabilidad. Todavía no implementa login JWT ni endpoints de negocio.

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
cp .env.example .env
```

Completar las tres contraseñas de base de datos con valores distintos. `.env` está excluido de Git. Si ya existe, conservarlo y no sobrescribir sus credenciales.

```sh
docker compose up --build -d --wait
curl --fail http://localhost:8080/actuator/health/readiness
```

La respuesta informa `UP` cuando API y conexión a PostgreSQL están disponibles. Solo GET de salud general, liveness y readiness es público. Las demás rutas están cerradas con 403; no existe acceso demo, login de formulario ni autenticación Basic. El login y las respuestas definitivas 401/403 se implementarán con JWT en el módulo correspondiente.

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

Flyway aplica las migraciones pendientes antes de iniciar JPA. V1 crea el catálogo de roles y V2 incorpora usuarios, rol único, ubicaciones, categorías, activos, asignaciones, documentos y eventos de trazabilidad. Hibernate utiliza `ddl-auto=validate` y Open Session in View está desactivado. Nunca modificar una migración aplicada: agregar una versión nueva.

En esta etapa local, el proceso API recibe las credenciales de migración y runtime de forma separada. Antes de despliegue productivo se deberá ejecutar Flyway en un trabajo previo y quitar las credenciales DDL del proceso API; este Compose no acredita configuración productiva final.

Cambiar contraseñas en `.env` no rota las cuentas de un volumen existente. Coordinar una rotación explícita de contraseñas de PostgreSQL y configuración antes de reiniciar; no eliminar el volumen como mecanismo de rotación.

## Pruebas con PostgreSQL real

El proyecto Compose de pruebas es independiente, sin puertos publicados y con almacenamiento temporal. Las credenciales conocidas de ese archivo son exclusivamente para esa base desechable, nunca para desarrollo persistente o despliegue.

```sh
docker compose -f compose.test.yaml up --build --abort-on-container-exit --exit-code-from api-test
docker compose -f compose.test.yaml down
```

Las pruebas verifican persistencia JPA, migraciones, rol único, asignaciones concurrentes, devolución y reasignación con historial, unicidad de datos, privilegios mínimos, salud HTTP y cierre de rutas privadas. Los datos de prueba son sintéticos, viven solo en la base temporal y no se cargan en desarrollo. Una ejecución que falla devuelve código distinto de cero; revisar la salida antes de bajar los contenedores. No se utiliza H2.

Con JDK 21 y PostgreSQL ya disponibles también se puede usar `./gradlew test`, definiendo DB_URL, DB_APP_PASSWORD y DB_MIGRATOR_PASSWORD. La base debe estar inicializada con el mismo esquema y cuentas.

## Acceso desde iPhone o Android físico

La API se publica por defecto solo en `127.0.0.1:8080`. Para pruebas autorizadas en LAN, configurar `API_BIND_ADDRESS=0.0.0.0` en `.env` y usar el hostname/IP LAN de la computadora en la configuración por entorno del cliente. El teléfono debe alcanzar esa red; su `localhost` es el teléfono.

No se agregan IPs al código frontend. Las futuras integraciones usarán VITE_API_BASE_URL y EXPO_PUBLIC_API_BASE_URL. CORS se configurará con los orígenes web autorizados al integrar autenticación; actualmente no se habilitan orígenes externos ni endpoints de negocio. La APK de entrega requerirá un endpoint accesible y HTTPS.

## Estructura

`src/main/kotlin/com/trackit/api` organiza el código en identity, locations, inventory, assignments y traceability, además del arranque y seguridad. `src/main/resources/db/migration` conserva las migraciones. La documentación de diseño y decisiones se mantiene en el chat del proyecto; este README reúne las instrucciones de ejecución.

AuditLog se conserva para CU-34, sin pantalla independiente. La cuenta de ejecución solo puede insertar y consultar sus eventos, no modificarlos ni borrarlos. Las tablas de negocio se crean vacías: no hay usuarios iniciales ni credenciales de demostración. Checklists, solicitudes, envíos y notificaciones se incorporarán en migraciones posteriores. La persistencia no acredita todavía los flujos de negocio ni su autorización.

## Actualizar una instalación local

```sh
docker compose up --build -d --wait
```

El mismo comando aplica migraciones nuevas sin borrar el volumen existente. No editar V1/V2 después de aplicadas. Conservar las credenciales actuales del entorno. Para una evaluación desde cero, seguir Arranque local y ejecutar los clientes con las instrucciones del README raíz. No versionar datos personales, archivos privados ni credenciales para facilitar la evaluación.

## Referencias de compatibilidad

- [Spring Boot: requisitos de Java y Gradle](https://docs.spring.io/spring-boot/system-requirements.html).
- [Dependencias administradas por Spring Boot](https://docs.spring.io/spring-boot/appendix/dependency-versions/coordinates.html).
- [Docker Compose: dependencias saludables](https://docs.docker.com/compose/how-tos/startup-order/).
