# Track IT Web

Aplicación administrativa React. El primer bloque integrado incluye sesión WEB real, usuarios y roles, perfil propio, cambio de contraseña y gestión de sesiones. El diseño responsive y los temas claro/oscuro se conservan.

## Estado de integración

Usuarios usa la API para búsqueda, filtros, paginación y totales. Permite altas con contraseña inicial, edición, cambio de rol único, inactivación y reactivación. Los cambios se guardan en PostgreSQL; no se usan stores del navegador para estas operaciones. El cambio de rol es una acción independiente de la edición de datos. Un cambio del propio rol cierra la sesión web para volver a ingresar con los nuevos permisos.

ADMIN gestiona todos los roles, sujeto a las protecciones de cuentas del servidor. IT_SUPPORT gestiona HR/MANAGER/EMPLOYEE y no puede modificar cuentas ADMIN/IT_SUPPORT. HR consulta globalmente; MANAGER consulta su cuenta y su equipo directo. EMPLOYEE accede a su configuración personal. La API autoriza cada operación y recurso, aunque se manipule la interfaz o el identificador.

Se eliminaron las credenciales y el servicio de autenticación demo. Los módulos operativos restantes conservan su código de referencia, pero sus rutas muestran una sección temporalmente no disponible hasta completar la integración de cada módulo. Sus stores demo no se importan en el bundle activo. No habilitar esas pantallas contra sesiones reales antes de adaptar sus lecturas y escrituras. El indicador de notificaciones consulta el contador real; su centro completo se integra en el bloque correspondiente.

Esta rama contiene también el backend actualizado y la versión mobile ya validada. La publicación web en `https://trackit.uno` todavía requiere preparar y verificar el servicio estático y la configuración del proxy; este bloque no modifica el servidor público.

## Versiones y ejecución local

Se verificaron en el lockfile React/React DOM 19.3.0, React Router 8.4.0, Vite 8.3.4, Tailwind 4.3.3 y TypeScript 6.0.3. Se usa Node 24.22.1 y npm. Las dependencias existentes de ejecución no se actualizaron; Playwright 1.65.0 se agregó para pruebas de navegador.

Preparar API y PostgreSQL locales siguiendo el README de `apps/api`. Para HTTP local, configurar `AUTH_COOKIE_SECURE=false` y `CORS_ALLOWED_ORIGINS=http://localhost:5173` en el `.env` local de la raíz antes de iniciar Compose. Mantener cookies seguras y HTTPS en producción. Crear el ADMIN local con el script de bootstrap del backend; no hay registro público.

Desde `apps/web`:

```sh
npm ci
test -f .env.local || cp .env.example .env.local
npm run dev -- --host localhost --port 5173 --strictPort
```

Crear `.env.local` solo si todavía no existe. `VITE_API_BASE_URL=/api/v1` utiliza el proxy de desarrollo de Vite; `VITE_API_PROXY_TARGET` indica el backend local, por defecto `http://127.0.0.1:8080`. El proxy no cambia el origen del navegador ni elude CSRF. Web no accede directamente a PostgreSQL.

Para una compilación pública, definir `VITE_API_BASE_URL=https://api.trackit.uno/api/v1` al ejecutar `npm run build`. El origen público autorizado es `https://trackit.uno`; acceder desde localhost a producción no sustituye la configuración HTTPS/CORS. El valor queda incluido en el JavaScript compilado: ninguna variable `VITE_*` debe contener secretos. La configuración permite HTTP únicamente en desarrollo sobre loopback, y rechaza credenciales, parámetros, fragmentos o prefijos de API incorrectos.

## Sesión y seguridad

Login envía `clientType: WEB` y recibe el refresh exclusivamente mediante la cookie HttpOnly configurada por el servidor. El access token se mantiene en memoria; no se almacenan tokens, contraseñas ni datos de usuarios en localStorage/sessionStorage. Solo se conserva allí la preferencia visual de tema.

Las solicitudes de autenticación incluyen credenciales del navegador y `X-Trackit-CSRF: 1`; el servidor comprueba el origen. En producción la cookie usa Secure y SameSite=Strict. La renovación se comparte entre peticiones concurrentes y se coordina entre pestañas mediante Web Locks cuando está disponible. BroadcastChannel comunica cambios de cuenta y cierre de sesión sin transmitir credenciales. Respuestas tardías de otra sesión se descartan; la interfaz espera el fin del logout antes de ofrecer otro login.

Las escrituras no se reintentan automáticamente ante fallos de red o respuestas ambiguas. El logout limpia el estado local aunque falle la revocación remota y avisa al usuario para completarla desde otro acceso. El cambio de contraseña revoca todas las sesiones, incluidas las mobile. No hay recuperación pública por correo ni restablecimiento administrativo de claves de otros usuarios en este bloque. El comando de recuperación del ADMIN en el servidor continúa disponible según el README de la API.

## Verificación reproducible

```sh
npm run check
npx playwright install chromium
npm run test:full
```

`check` ejecuta lint, compilación TypeScript/Vite y 10 pruebas del cliente. La prueba de integración se omite si no se habilitó expresamente un entorno aislado. La suite cubre transporte WEB, configuración de URL, renovación concurrente, StrictMode, respuestas tardías, errores de red, logout, permisos de Soporte y adaptación de ubicaciones. Al cambiar una dirección se descartan coordenadas anteriores para evitar ubicaciones incorrectas.

`test:full` requiere Docker Compose, Python 3, Node/npm y puertos locales 18081 y 5173 libres. Construye API y PostgreSQL descartables, crea un ADMIN de prueba con contraseña aleatoria sin imprimirla, ejecuta integración REST y pruebas reales de navegador, y elimina sus contenedores y datos al finalizar o fallar. Usa exclusivamente `compose.test.yaml` y un nombre de proyecto nuevo; no utiliza producción ni sus credenciales. Para usar Chrome ya instalado en lugar de Chromium descargado:

```sh
TRACKIT_TEST_BROWSER_CHANNEL=chrome npm run test:full
```

Playwright prueba altas, edición, rol único, estados, persistencia al recargar, cookie HttpOnly, ausencia de tokens en almacenamiento, acceso por los cinco roles, cierre entre pestañas, manejo de HTTP 500 y cambio de contraseña. Incluye vistas de escritorio y teléfono. Los resultados y capturas sintéticas se guardan en `test-results/`, excluido de Git; no se habilitan trazas con credenciales.

`test:integration` y `test:e2e` pueden usarse por separado con `TRACKIT_TEST_ISOLATED=true`, `TRACKIT_TEST_API_URL` HTTP de loopback terminada en `/api/v1` y `TRACKIT_TEST_ADMIN_EMAIL`/`TRACKIT_TEST_ADMIN_PASSWORD` del entorno descartable. Crean usuarios sintéticos y cambian estados y contraseñas: no ejecutarlos contra una base con datos reales, aunque sea local.

Validación realizada: lint sin advertencias, build, 10 pruebas del cliente, integración real contra Spring/PostgreSQL y cuatro escenarios de Chrome. El siguiente bloque es la publicación HTTPS de esta primera versión web y, después, inventario y asignaciones.
