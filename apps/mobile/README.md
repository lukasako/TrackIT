# Track IT Mobile

Companion para consultar los activos, solicitudes, comentarios, notificaciones y perfil del usuario autenticado. Usa la API compartida `/api/v1/me`; no contiene credenciales de acceso, inventario ficticio ni acceso directo a PostgreSQL. La creación y gestión operativa continúan en web.

## Ejecutar

Requiere Node 24.22.1 y npm; las versiones de dependencias están fijadas por `package-lock.json` (Expo 58.0.23, React Native 0.88.1, React 19.3.0).

```sh
cd apps/mobile
npm ci
cp .env.example .env.local
npm start
```

Configurar `EXPO_PUBLIC_API_BASE_URL` con la URL completa terminada en `/api/v1`. En un teléfono físico debe ser una dirección accesible de la computadora o un servidor HTTPS: `localhost` apunta al teléfono. Para desarrollo local, publicar la API en la interfaz de red autorizada y permitir el puerto en el firewall; el Compose del backend usa loopback por defecto. No publicar PostgreSQL. Las versiones release rechazan HTTP. iOS puede requerir HTTPS también en desarrollo; no se agrega una excepción global a ATS.

El usuario debe existir y estar activo en backend. No hay registro público. Solicitar la cuenta a ADMIN/Soporte. En cualquier rol la companion muestra consultas personales; los permisos administrativos no se amplían desde el cliente.

## Sesión y datos

El login envía `clientType: MOBILE`. Solo el refresh token se persiste con SecureStore, asociado al origen de la API y disponible con el dispositivo desbloqueado; el access token vive en memoria. Las contraseñas no se persisten. Una única renovación atiende las peticiones concurrentes. Antes de rotar se guarda una marca de operación pendiente: si la app se interrumpe o la respuesta es incierta se exige nuevo login, evitando repetir un refresh de un solo uso. Cambiar de API descarta la sesión anterior.

El logout borra la sesión local y solicita revocación en el servidor. Si no se confirma por falta de conexión se informa al usuario; la revocación remota debe completarse desde otra sesión activa. El servidor comprueba sesión, estado de usuario, rol y propiedad de recursos. Las respuestas tardías de una sesión anterior no se muestran en otra cuenta. Los datos personales consultados no se guardan en disco por la aplicación. Las lecturas tienen timeout, paginación, actualización y estados de carga/error/vacío.

Las rutas se implementan con Expo Router conforme a `AGENTS.md`; conservan el diseño de las pantallas. Los estados y tipos de solicitud mantienen los valores del DER/API y solo traducen sus etiquetas. RESOLVED continúa pendiente de cierre hasta CLOSED, REJECTED o CANCELLED, según RequestFlow del backend. Los contadores usan totales de servidor, no el tamaño de la primera página.

## Firebase y push

Push permanece desactivado hasta configurar Firebase y compilar una app propia. Expo Go permite probar el flujo de API sin push; no verifica Firebase nativo.

1. Crear un proyecto Firebase y registrar las aplicaciones Android/iOS con el identificador definitivo `TRACKIT_APP_IDENTIFIER`. Usar el mismo proyecto que el backend.
2. Guardar `google-services.json` y `GoogleService-Info.plist` fuera del repositorio. Configurar las rutas locales con `GOOGLE_SERVICES_JSON` y `GOOGLE_SERVICE_INFO_PLIST` (en compilaciones de una sola plataforma se exige únicamente su archivo). En Expo Build utilizar variables de entorno de tipo archivo. Nunca incluir una cuenta de servicio Firebase en la app.
3. Configurar APNs en Firebase y la firma/capacidad push de Apple para iPhone. No enviar el token APNs al backend: React Native Firebase obtiene el token FCM correspondiente.
4. Definir `TRACKIT_PUSH_ENABLED=true`, `EXPO_PROJECT_ID` del proyecto Expo existente y las variables de conexión en el entorno de compilación. El slug/owner deben coincidir con el proyecto existente; ajustar `app.json` si ese proyecto tiene otro slug. No ejecutar `eas init` para crear un proyecto duplicado.
5. Configurar en el backend las credenciales externas y cifrado de dispositivos según su README; habilitar `PUSH_ENABLED` solo después. No agregar esos secretos a variables `EXPO_PUBLIC_*`.
6. Compilar e instalar una development build o APK. Desde Perfil activar push y conceder permiso. El token se asocia a la sesión MOBILE y a un UUID de instalación; se actualiza al rotar el token y al volver al primer plano. Desactivar solicita la baja de esa instalación en el backend. El logout revoca la sesión y el backend deja de enviarle mensajes.

Se utiliza FCM directo con React Native Firebase 27.1 y sus APIs de token compatibles con el contrato actual del servidor. No activar el modo FID sin migrar ambos extremos. El contenido visible es genérico; al tocar un aviso se abre únicamente un ID de notificación validado y se consulta el detalle personal autenticado. Las URLs recibidas en mensajes no se ejecutan. La app no usa Firebase Authentication.

Verificar en Android e iPhone: permiso concedido/denegado, primer plano, segundo plano, app cerrada, apertura del detalle, cambio de cuenta, logout, reintento de registro y renovación de token. Un mensaje de prueba de consola sin `data.notificationId` no valida el flujo completo del backend. La entrega real requiere Firebase/APNs y dispositivos, y no queda verificada por compilar JavaScript.

## APK y validación

```sh
npm run check
npx expo-doctor
npx expo export --platform android --output-dir /tmp/trackit-mobile-android
npx expo export --platform ios --output-dir /tmp/trackit-mobile-ios
npx eas-cli@latest build --platform android --profile preview
```

`preview` y `production` generan APK instalable y requieren URL HTTPS e identificador definitivo. `development` genera un cliente de desarrollo. Configurar las variables en el entorno Expo correspondiente antes de compilar, vincular el proyecto existente y conservar las credenciales de firma fuera de Git. La APK y sus pruebas en un dispositivo son entregables pendientes hasta realizar la compilación firmada e instalación real.

Las pruebas del cliente cubren transporte MOBILE, almacenamiento de refresh, renovación concurrente, respuestas 401, interrupciones, cambio de servidor/cuenta y logout sin conexión. No sustituyen la validación visual ni los flujos contra PostgreSQL y dispositivos.

La rama mobile consume los contratos de `backend` en `a730f2f`. La integración de backend en main y la actualización de esta rama siguen siendo operaciones Git separadas. No se modificó web en este bloque.

La prueba `tests/api.integration.test.ts` requiere un entorno aislado descartable, `TRACKIT_TEST_ISOLATED=true`, `TRACKIT_TEST_API_URL` en loopback y credenciales ADMIN en `TRACKIT_TEST_ADMIN_EMAIL` / `TRACKIT_TEST_ADMIN_PASSWORD`. Crea dos empleados, activos y una solicitud exclusivamente en esa base de prueba. No ejecutarla contra datos reales. Se ejecuta explícitamente con `npm run test:integration`; sin variables se omite.

La revisión de dependencias corrigió vulnerabilidades compatibles y fija gRPC transitivo en una versión 1.x corregida. Al cerrar este bloque npm informa 0 altas/críticas y 10 moderadas en herramientas transitivas (glob/minimatch y sus dependientes). Sus correcciones requieren cambios mayores fuera del rango de Expo/ESLint actual; no se forzaron. Los mapas de fuentes de ambos bundles verificados no incluyen glob, minimatch ni gRPC. La revisión de las herramientas de compilación continúa pendiente; repetir la revisión antes de publicar y verificar también el binario firmado final.

Validación de este bloque: lint sin advertencias, TypeScript, 10 pruebas unitarias del cliente, prueba de integración contra Spring/PostgreSQL en contenedores descartables, Expo Doctor 20/20, bundles Hermes Android/iOS y generación nativa CNG de ambas plataformas en una copia temporal. En el manifest Android release generado se verificó `usesCleartextTraffic=false` y `allowBackup=false`. No se generó ni instaló una APK, y las pruebas visuales en teléfono y la entrega push real siguen pendientes.
