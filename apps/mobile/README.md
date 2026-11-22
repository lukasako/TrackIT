# Track IT Mobile

Companion para consultar los activos, solicitudes, comentarios, notificaciones y perfil del usuario autenticado. Usa la API compartida `/api/v1/me`; no contiene credenciales de acceso, inventario ficticio ni acceso directo a PostgreSQL. Desde Mis solicitudes → Nueva solicitud, cualquier rol puede crear una solicitud propia de soporte, acceso, cambio o nuevo equipamiento. La gestión operativa continúa en web.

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

La versión 1.0.1 unifica la identidad visual con web: índigo y slate de Tailwind 4 convertidos a RGB para React Native, marca Boxes e íconos Lucide en formularios, navegación y listados. El ícono de instalación, su variante adaptable/monocroma, la pantalla de inicio y las notificaciones usan la misma marca. Los vectores fuente están en `assets`; se conserva la licencia Lucide en `assets/LUCIDE-LICENSE.txt`. Android usa versionCode 2 y conserva el paquete y la firma del build anterior para permitir su actualización.

## Sesión y datos

El login envía `clientType: MOBILE`. Solo el refresh token se persiste con SecureStore, asociado al origen de la API y disponible con el dispositivo desbloqueado; el access token vive en memoria. Las contraseñas no se persisten. Una única renovación atiende las peticiones concurrentes. Antes de rotar se guarda una marca de operación pendiente: si la app se interrumpe o la respuesta es incierta se exige nuevo login, evitando repetir un refresh de un solo uso. Cambiar de API descarta la sesión anterior.

El logout borra la sesión local y solicita revocación en el servidor. Si no se confirma por falta de conexión se informa al usuario; la revocación remota debe completarse desde otra sesión activa. El servidor comprueba sesión, estado de usuario, rol y propiedad de recursos. Las respuestas tardías de una sesión anterior no se muestran en otra cuenta. Los datos personales consultados no se guardan en disco por la aplicación. Las lecturas tienen timeout, paginación, actualización y estados de carga/error/vacío.

Las rutas se implementan con Expo Router conforme a `AGENTS.md`; conservan el diseño de las pantallas. Los estados y tipos de solicitud mantienen los valores del DER/API y solo traducen sus etiquetas. RESOLVED continúa pendiente de cierre hasta CLOSED, REJECTED o CANCELLED, según RequestFlow del backend. Los contadores usan totales de servidor, no el tamaño de la primera página.

## Firebase y push Android

La entrega actual es únicamente APK Android. Firebase está registrado con paquete `com.trackit.trackit` y proyecto `trackit-dv`. La configuración valida que el JSON corresponda a ambos y rechaza archivos de cuenta de servicio dentro de la app. No se necesita configurar iOS, APNs ni una membresía Apple para esta entrega.

El ícono monocromo de notificaciones usa la marca existente de la app y se configura para FCM y Expo Notifications. El plugin local `withNotificationMetadata` declara las sustituciones de canal y color para resolver el merge del manifest con React Native Firebase; una prueba comprueba el manifest generado por Expo, incluyendo el orden efectivo de los plugins.

El archivo local se conserva en `apps/google-services.json`, excluido de Git. `.env.example` apunta a `../google-services.json` desde `apps/mobile`. La configuración de Firebase para Android contiene identificadores del cliente; la credencial privada de servidor es un archivo diferente y nunca debe entrar en la app.

Expo Go sirve para consultar la API, pero FCM nativo requiere una development build o APK propia. Los perfiles EAS habilitan push Android; el registro efectivo también requiere que el backend esté configurado.

1. El proyecto EAS de Track IT ya está vinculado mediante `app.json` (`extra.eas.projectId` y `owner`). El slug es `trackit`. Usar una cuenta autorizada y comprobar la vinculación con `npx eas-cli@latest project:info`. `EXPO_PROJECT_ID` permite una sobrescritura explícita para otro entorno; no hace falta completarlo para el proyecto ya vinculado ni crear un proyecto duplicado.
2. En el entorno EAS `preview` y posteriormente `production`, configurar `GOOGLE_SERVICES_JSON` como variable de tipo archivo, cargando el JSON Android. El archivo local ignorado no se sube automáticamente con Git. En `preview` ya están configurados el archivo Android y `EXPO_PUBLIC_API_BASE_URL=https://api.trackit.uno/api/v1`. Replicar la configuración en `production` después de validar la APK. El ID EAS se toma de `app.json` salvo sobrescritura explícita por entorno. El identificador, proyecto Firebase y habilitación de push están definidos en `eas.json`. Las variables necesarias durante la resolución local de configuración deben estar disponibles también en `.env.local`.
3. Configurar el backend con `FCM_PROJECT_ID=trackit-dv`, `PUSH_TOKEN_KEY_BASE64` (32 bytes aleatorios en Base64, estable e independiente del secreto JWT) y `FCM_CREDENTIALS_FILE`, apuntando a una cuenta de servicio de Firebase guardada fuera del repositorio. Se obtiene en Firebase → Configuración del proyecto → Cuentas de servicio, o mediante una identidad de servidor equivalente, con permiso para enviar por FCM HTTP v1. Verificar que Firebase Cloud Messaging API esté habilitada. Nunca colocar esa clave en mobile, EAS ni variables `EXPO_PUBLIC_*`.
4. Para desarrollo usar `docker compose -f compose.yaml -f compose.push.yaml up --build -d --wait`. En el servidor usar `PRODUCTION_PUSH_ENABLED=true` y `FCM_CREDENTIALS_FILE` en `.secrets/production.env`, y ejecutar `sh infra/production/deploy.sh`; el wrapper selecciona el override de producción y monta la credencial. El JSON Android por sí solo no habilita el envío desde Spring.
5. Compilar e instalar una development build o APK. Desde Perfil activar push y conceder permiso. El token se asocia a la sesión MOBILE y a un UUID de instalación; se actualiza al rotar el token y al volver al primer plano. Desactivar solicita la baja de esa instalación en el backend. El logout revoca la sesión y el backend deja de enviarle mensajes.

Se utiliza FCM directo con React Native Firebase 27.1 y sus APIs de token compatibles con el contrato actual del servidor. No activar el modo FID sin migrar ambos extremos. El contenido visible es genérico; al tocar un aviso se abre únicamente un ID de notificación validado y se consulta el detalle personal autenticado. Las URLs recibidas en mensajes no se ejecutan. La app no usa Firebase Authentication.

Verificar en un Android físico con Google Play Services: permiso concedido/denegado, primer plano, segundo plano, app cerrada, apertura del detalle, cambio de cuenta, logout, reintento de registro y renovación de token. Un mensaje de prueba de consola sin `data.notificationId` no valida el flujo completo del backend. La entrega real no queda verificada por compilar JavaScript.

## Orden para cerrar producción

Se puede desplegar API y PostgreSQL antes de integrar el frontend web. Mobile necesita esa dirección para conectarse desde otros dispositivos; los cambios de clientes no requieren publicar todo simultáneamente.

1. Confirmar un servidor compatible con Java 21/Docker y PostgreSQL persistente. El plan de web hosting compartido no acredita por sí solo esas capacidades. En DonWeb, la documentación de [Web Hosting Full](https://donweb.com/es-ar/web-hosting) publica PHP/MySQL y no acredita Java/Docker/PostgreSQL. [Cloud Server con Docker](https://soporte.donweb.com/es/articles/16148070-cloud-iaas-instalar-docker-en-el-cloud-server) sí permite Compose, y [PostgreSQL está documentado para Cloud Server](https://soporte.donweb.com/es/articles/16140015-cloud-iaas-instalar-postgresql-en-el-cloud-server). Esa es la familia compatible para desplegar nuestros contenedores. No hace falta instalar la imagen Click&Go de PostgreSQL además de Docker: la base del proyecto corre en Compose.
2. Desplegar backend, migraciones, secretos externos, volumen persistente, backups y HTTPS para el subdominio de API. Mantener PostgreSQL fuera de la red pública y restringir los endpoints administrativos mediante la autorización existente.
3. Configurar FCM en el servidor y vincular EAS; completar las variables anteriores.
4. Generar una APK preview contra ese entorno y validar login/renovación/logout, activos, solicitudes/comentarios, lectura de avisos y push real desde un evento de negocio.
5. Corregir los hallazgos, repetir las pruebas, generar APK final firmada y conservar firma y configuración de entrega fuera de Git. La integración web, SMTP y el despliegue web continúan en sus bloques correspondientes.

## Creación de solicitudes

`POST /me/requests` toma el solicitante de la sesión. Mobile solo permite vincular equipos propios; también ofrece categorías activas mediante `GET /me/requests/item-categories`, sin acceso a su administración. Soporte/acceso ingresan como SUBMITTED; cambio/nuevo equipamiento requieren Manager activo y comienzan como PENDING_APPROVAL. El formulario valida título, descripción, prioridad, equipos y artículos (cantidad de 1 a 20). Ante un resultado de envío incierto, se solicita revisar Mis solicitudes sin reenviar automáticamente.

Para validar la entrega, desplegar primero la API actualizada, instalar la nueva APK, iniciar sesión con cada rol y crear una solicitud; comprobar su detalle, conversación, recepción en web y aprobación de equipamiento. Validar también el teclado y las dos apariencias en Android físico.

## APK y validación

```sh
npm run check
npx expo-doctor
npx expo export --platform android --output-dir /tmp/trackit-mobile-android
npx eas-cli@latest build --platform android --profile preview
```

`preview` y `production` generan APK instalable y requieren URL HTTPS e identificador definitivo. `development` genera un cliente de desarrollo. Configurar las variables en el entorno Expo correspondiente antes de compilar, vincular el proyecto existente y conservar las credenciales de firma fuera de Git. La APK 1.0.1 fue instalada y probada por el usuario; conservar el build firmado identificado más abajo para reproducir la entrega.

Las pruebas del cliente cubren transporte MOBILE, almacenamiento de refresh, renovación concurrente, respuestas 401, interrupciones, cambio de servidor/cuenta y logout sin conexión. No sustituyen la validación visual ni los flujos contra PostgreSQL y dispositivos.

La rama mobile ya incorpora `main` con el despliegue de producción. La API pública responde en `https://api.trackit.uno/api/v1`; se verificaron readiness HTTP 200 y perfil sin sesión HTTP 401 mediante TLS público válido. No se modificó web en este bloque.

La prueba `tests/api.integration.test.ts` requiere un entorno aislado descartable, `TRACKIT_TEST_ISOLATED=true`, `TRACKIT_TEST_API_URL` en loopback y credenciales ADMIN en `TRACKIT_TEST_ADMIN_EMAIL` / `TRACKIT_TEST_ADMIN_PASSWORD`. Crea dos empleados, activos y una solicitud exclusivamente en esa base de prueba. No ejecutarla contra datos reales. Se ejecuta explícitamente con `npm run test:integration`; sin variables se omite.

La revisión de dependencias corrigió vulnerabilidades compatibles y fija gRPC transitivo en una versión 1.x corregida. Al cerrar este bloque npm informa 0 altas/críticas y 10 moderadas en herramientas transitivas (glob/minimatch y sus dependientes). Sus correcciones requieren cambios mayores fuera del rango de Expo/ESLint actual; no se forzaron. Los mapas de fuentes de ambos bundles verificados no incluyen glob, minimatch ni gRPC. La revisión de las herramientas de compilación continúa pendiente; repetir la revisión antes de publicar y verificar también el binario firmado final.

Validaciones previas: integración del cliente contra Spring/PostgreSQL en contenedores descartables, Expo Doctor 20/20, bundle Hermes y generación Android CNG con el JSON local real. Se comprobó proyecto/paquete, `usesCleartextTraffic=false` y `allowBackup=false`.

Validación actual: lint y TypeScript correctos; 13 pruebas aprobadas, incluyendo el manifest Android generado. La prueba contra API aislada se omite cuando ese entorno no está configurado explícitamente. EAS está vinculado y tiene el archivo Android y la API HTTPS en el entorno preview. El usuario confirmó la instalación y el acceso en Android. El 12/11/2026 confirmó también la recepción de un aviso generado desde web y la apertura de la solicitud correspondiente al tocarlo.

APK preview firmada compilada correctamente el 10/11/2026: [build Android en Expo](https://expo.dev/accounts/lukmorales/projects/trackit/builds/2ae90cc2-36d5-4bb0-9b8b-305cc9c9ae6d), desde el commit `4fde52e`. Apunta a la API pública y tiene Firebase Android habilitado. Se descargó y comprobó la integridad ZIP, el manifest, el código DEX y las bibliotecas ARM64. La instalación, el acceso con EMPLOYEE y la prueba push se confirmaron posteriormente en un Android físico, según el registro de validación al final de este README.

La revisión visual 1.0.1 (versionCode 2) está disponible en el [build Android de identidad visual](https://expo.dev/accounts/lukmorales/projects/trackit/builds/0b7320ae-6734-4948-a28c-e1715088551a), generado desde `591974b`. Se verificaron el ZIP completo, el manifest binario, el paquete `com.trackit.trackit`, la URL de producción en el bundle y el mismo certificado de firma que la APK anterior. El manifest mantiene `allowBackup=false` y `usesCleartextTraffic=false`. Lint, TypeScript, 13 pruebas y Expo Doctor 20/20 correctos; la integración contra PostgreSQL se omite sin su entorno aislado. La revisión visual en el Android físico corresponde a la prueba de instalación de esta versión.

## Validación manual de push — 12/11/2026

El usuario confirmó en un Android físico con la APK instalada y una cuenta EMPLOYEE que llegó una notificación real generada por la operación indicada desde web y que, al tocarla, se abrió la solicitud correspondiente. El texto del aviso fue genérico. Esta evidencia valida el recorrido backend → FCM → dispositivo → detalle autenticado. No se registraron tokens, credenciales ni contenido privado de la solicitud.

Queda por ejecutar separadamente la matriz completa de primer plano, segundo plano, aplicación cerrada, permiso denegado, cambio de cuenta, logout y rotación de token; la prueba anterior no acredita por sí sola todos esos casos.

## Conversación por solicitud

El detalle de una solicitud permite enviar mensajes al equipo IT mediante `POST /api/v1/me/requests/{id}/comments`, con máximo de 1.000 caracteres. El servidor determina el autor y exige que la solicitud pertenezca al usuario autenticado, incluso si tiene rol ADMIN. La web sigue respondiendo desde sus comentarios existentes; ambos clientes comparten conversación y avisos. Se conservan páginas de 20 mensajes y una actualización cada 15 segundos solo con la pantalla enfocada y la app activa, además del refresco manual y por push. No se agrega un chat independiente ni adjuntos.

CLOSED, CANCELLED y REJECTED quedan en solo lectura. El envío bloquea dobles pulsaciones y no reintenta fallos ambiguos; ante un resultado incierto se debe revisar la conversación y descartar el borrador antes de escribir otro mensaje. Los borradores quedan solo en memoria. Desplegar el endpoint de API antes de distribuir una APK con este formulario.

## Teclado

Login y el contenedor privado usan `KeyboardAvoidingView` con `behavior="padding"` también en Android edge-to-edge. Los formularios conservan desplazamiento y permiten cerrar el teclado arrastrando; el contenedor Android declara `softwareKeyboardLayoutMode="resize"` para evitar combinar padding con pan. La visualización del campo multilínea y del botón de envío debe verificarse con el teclado real en la nueva APK, incluyendo tamaños de fuente grandes.

## Apariencia y controles táctiles — 1.0.2

La app ofrece Claro, Oscuro y Sistema desde Perfil y un cambio rápido desde login. La preferencia se guarda separada de la sesión, sin datos del negocio; Sistema sigue los cambios del dispositivo. Los colores de textos, tarjetas, avisos, formularios y barras usan paletas comunes, con botones de acción de contraste comprobado. Acciones como Ver todos, Actualizar, paginación, lectura y configuración push tienen contorno y área táctil mínima de 44 puntos. Las filas de recursos conservan sus tarjetas. La versión 1.0.2 usa versionCode 3 y requiere otra APK para aplicar apariencia automática y teclado nativo. El ajuste físico final se verifica instalándola en Android, incluyendo teclado y cambio de tema.

## APK de los bloques mobile — 15/11/2026

La APK 1.0.2 (versionCode 3), desde `5b80677`, está disponible en [Expo](https://expo.dev/accounts/lukmorales/projects/trackit/builds/9a440e71-c68d-42fd-935f-424981eb7650). El build utiliza las credenciales Android existentes. Se comprobó integridad ZIP, DEX y ARM64, API pública en el bundle y manifest binario: paquete `com.trackit.trackit`, versión 1.0.2/3, `allowBackup=false`, `usesCleartextTraffic=false`, permiso de notificaciones y teclado resize. Se identificó el bloque de firma APK v2.

Lint y TypeScript pasaron sin advertencias; 15 pruebas unitarias, incluidas preferencias y contraste, aprobadas. La integración mobile contra API/PostgreSQL descartables comprobó envío propio, autor de sesión y rechazo de mensajes sobre solicitudes ajenas. Las pruebas backend de solicitudes también pasaron con el endpoint personal. La instalación física, teclado con distintos tamaños de fuente, cambio de tema y respuesta push del chat se validan con esta nueva APK después de desplegar la API; no se atribuyen esas pruebas de dispositivo a la versión nueva antes de realizarlas. No se hizo push a GitHub ni se modificó producción.

## APK con creación de solicitudes — 22/11/2026

La versión 1.0.3 (versionCode 4) está disponible en [Expo](https://expo.dev/accounts/lukmorales/projects/trackit/builds/c5d121b5-9158-4728-b29a-0de8225e631c). Incluye el código mobile incorporado en `fecf727`: Mis solicitudes → Nueva solicitud, disponible para los cinco roles. Se descargó a `artifacts/trackit-1.0.3.apk` (ignorado por Git) y se comprobó integridad ZIP, manifest, DEX y bibliotecas ARM64, formulario en el bundle y mismo certificado APK v2 que 1.0.2. Mantiene paquete `com.trackit.trackit`, HTTPS obligatorio y `allowBackup=false`.

Lint, TypeScript y 19 pruebas mobile pasaron; la integración adicional con API/PostgreSQL desechables comprobó creación personal, equipo propio, rechazo de equipo ajeno y conversación posterior. También pasaron 128 pruebas backend de usuarios/solicitudes y nueve pruebas de navegador, incluida inactivación con activos conservados y devolución posterior. Desplegar primero API y web desde main, después del PR; luego instalar esta actualización y verificar el formulario, teclado, temas y notificaciones en Android físico. La compilación y las pruebas automatizadas no sustituyen esa validación de dispositivo. No se hizo push ni despliegue de producción.
