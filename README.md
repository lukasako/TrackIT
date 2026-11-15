# Track IT

Plataforma web y móvil para centralizar la gestión de activos
tecnológicos corporativos y las operaciones de soporte IT,
orientada a pequeñas y medianas empresas.

## Stack tecnológico

### Aplicación web
- React
- TypeScript
- Vite
- Tailwind CSS

### Aplicación móvil
- React Native
- TypeScript

### Backend
- Kotlin
- Spring Boot
- Spring Security
- JWT

### Persistencia
- PostgreSQL
- Hibernate + JPA

## Estructura del repositorio

- `apps/web`: aplicación web responsive.
- `apps/mobile`: aplicación móvil.
- `apps/api`: API backend.

## Requisitos de ejecución

- Node.js 24.22.1 y npm 11.19.1, versiones utilizadas en el proyecto.
- Docker con Docker Compose para API y PostgreSQL.
- Java se incluye en los contenedores; no hace falta instalarlo para ese modo de ejecución.

## Ejecutar la aplicación web

Desde la raíz del repositorio:

```bash
cd apps/web
npm ci
test -f .env.local || cp .env.example .env.local
npm run dev
```

La web requiere la API local y su configuración de cookies/CORS. Consultar [README de web](apps/web/README.md) antes de iniciar; crear `.env.local` solo si no existe.

## Backend y PostgreSQL

La base de backend vive en `apps/api`, dentro del mismo repositorio Git. Para configuración, ejecución y pruebas consultar [README de la API](apps/api/README.md).

Preparar la configuración local sin mostrar secretos y arrancar los servicios:

```sh
node apps/api/scripts/configure-local-env.mjs
docker compose up --build -d --wait
```

El comando de configuración se ejecuta antes de Docker Compose. Conserva los valores existentes de `.env`. El administrador inicial se crea con `sh apps/api/scripts/create-admin.sh`, siguiendo el README de la API. Web y mobile se ejecutan fuera de Docker. La web integra autenticación, usuarios/roles, seguridad personal, activos, categorías, asignaciones, devoluciones, ingresos, egresos, solicitudes, aprobaciones, envíos, notificaciones, alertas, dashboard, mapa de ubicaciones, reportes/exportación, importación Excel y referencias documentales con la API; los módulos restantes se habilitan por etapas. Mobile consulta la API personal autenticada mediante su configuración por entorno.

## Ejecutar la aplicación mobile

En otra terminal, desde la raíz:

```sh
cd apps/mobile
npm ci
npm start
```

Para probarla en un teléfono, seguir las indicaciones de Expo en esa terminal y usar una versión de Expo Go compatible con el SDK del proyecto. Mobile usa autenticación real y consultas propias de la API. Para la configuración de Firebase, EAS y la APK Android, consultar [README de mobile](apps/mobile/README.md). Para el estado, la ejecución y las pruebas de la integración web, consultar [README de web](apps/web/README.md).

## Configuración y datos privados

Cada entorno debe crear su propio `.env` a partir de `.env.example`, sin sobrescribir una configuración existente. No incluir contraseñas, datos personales ni archivos privados en Git. Las pruebas del backend utilizan una base temporal separada y datos sintéticos; no se necesita compartir una base con datos reales para ejecutarlas.

## Desplegar web, API y PostgreSQL en Cloud Server

El entorno público usa `compose.production.yaml`, separado del Compose local. Incluye web estática sin registros demo, proxy HTTPS para web/API, migraciones previas con credenciales separadas, límites de recursos y scripts de respaldo. Seguir la sección **Despliegue del MVP en Cloud Server** del [README de la API](apps/api/README.md); el primer paso es generar `.secrets/production.env` sin imprimir secretos.

Para publicar la primera versión web en `https://trackit.uno`, seguir [Publicación HTTPS](apps/web/README.md#publicación-https). Los módulos web enumerados arriba usan datos reales. La recepción de push en Android y de correo SMTP en producción fue confirmada. El correo está pausado desde el proveedor por decisión del operador; para detener también la cola de Track IT, desactivar `PRODUCTION_MAIL_ENABLED` y redesplegar según [Activar correo transaccional](apps/api/README.md#activar-correo-transaccional). El cierre funcional requiere completar la aceptación manual de los roles y escenarios publicados; la ampliación de backups y copias externas queda fuera del alcance de este cierre.
