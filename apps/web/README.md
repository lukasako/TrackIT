# Track IT Web

Aplicación administrativa React. La integración incluye sesión WEB real, usuarios y roles, perfil propio, cambio de contraseña, gestión de sesiones, activos, categorías, asignaciones, devoluciones, onboarding, offboarding, solicitudes, aprobaciones, envíos, seguimiento, notificaciones, alertas, dashboard, mapa de ubicaciones, reportes, importación Excel y referencias documentales. El diseño responsive y los temas claro/oscuro se conservan.

## Estado de integración

El panel operativo es el inicio de ADMIN/Soporte/HR/Manager y consulta `/dashboard`. Muestra métricas, distribuciones y seguimiento calculados en una instantánea consistente del servidor; no genera tendencias ni porcentajes de crecimiento. Cada tarjeta explica su alcance: HR consulta solicitudes propias y Manager combina equipo directo con consultas propias donde corresponde. EMPLOYEE conserva su inicio personal, sin solicitar métricas administrativas. Las fechas de vencimiento se calculan en UTC. Hay estados de carga, error, reintento y ausencia de registros; los fallos no se convierten en contadores cero. El panel se actualiza al volver a la pestaña y cada minuto mientras está visible, además del botón manual.

El detalle del activo incluye Referencias y comentarios para ADMIN/Soporte, con consulta paginada, alta y edición de nombre, tipo (factura, fotografía, garantía u otro), enlace HTTPS y comentario opcional multilínea. No hay adjuntos físicos, borrado de referencias ni chat nuevo del activo. HR/Manager pueden consultar inventario según su alcance, pero no solicitan ni muestran referencias; EMPLOYEE mantiene sus consultas personales. El servidor vuelve a autorizar cada endpoint y vincula cada referencia con su activo.

Antes de editar se consulta el detalle vigente de la referencia. El servidor determina autor/fecha y rechaza URLs repetidas dentro del mismo equipo. Vaciar el comentario lo limpia mediante PUT. Los enlaces se validan antes de abrirse y solo se permiten HTTPS explícito, sin credenciales ni sintaxis ambigua. Se abren por acción del usuario en otra pestaña con `noopener noreferrer` y `no-referrer`; no se cargan vistas previas ni se descargan destinos automáticamente. El contenido de comentarios se muestra como texto, sin interpretar HTML.

Durante una operación de referencias se bloquean el cierre/edición del modal y las operaciones de renovaciones; el bloqueo también funciona en sentido inverso. Una respuesta incierta no repite escrituras y exige actualizar y revisar las referencias antes de habilitar otra edición. Los cambios confirmados refrescan el historial contextual existente del activo, que conserva actor y acción sin copiar URLs ni comentarios privados a sus eventos.

La importación Excel se abre desde Inventario y está reservada a ADMIN/Soporte. Descarga la plantilla real del backend y envía `.xlsx` como multipart, sin fijar manualmente su boundary. Admite una fila por activo, hasta 1.000 filas y 5 MiB. Nombre, modelo y condición física son obligatorios; categoría/sede se eligen para el archivo o por fila, con prioridad de la celda. Las sedes deben ser oficinas o depósitos activos. El código se genera al confirmar y el estado por defecto es ACTIVE. La serie se conserva como texto. Los valores válidos y las restricciones están en la plantilla y en la pantalla; el servidor vuelve a validarlos.

La revisión presenta datos originales, referencias y estados resueltos, errores por campo, filtros de filas válidas/con errores, selección persistente entre páginas y cantidades a importar/omitir. Solo se confirman filas válidas seleccionadas. La creación se realiza mediante el lote transaccional del backend, sin guardar activos desde el navegador. Los cambios de categoría, sede o serie entre revisión y confirmación se revalidan antes de crear cualquier equipo.

“Mis lotes” consulta cargas propias paginadas en `/asset-imports`, incluidas revisiones pendientes y resultados confirmados. Ni otro ADMIN puede acceder al lote ajeno. El vínculo de revisión permite retomarla tras recargar; no se guardan archivos ni selecciones en localStorage. Los lotes pendientes vencen a las 24 horas y se pueden descartar. Un resultado confirmado conserva los códigos y motivos de omisión.

Una respuesta incierta de subida se recupera desde los lotes propios; no crea activos. Ante una confirmación incierta se bloquea la selección y se ofrece consultar el resultado o reintentar expresamente la misma selección. No hay repetición automática de escrituras: el backend reconoce el lote y la selección para impedir duplicados. Las solicitudes se cancelan al abandonar la pantalla y los resultados de sesiones anteriores se descartan.

Reportes consulta inventario, historial de asignaciones, usuarios y solicitudes mediante `/reports`, con filtros por texto, estado y fechas aplicados en el servidor. El rango utiliza la fecha de alta del registro, o de asignación para el historial; ambos extremos incluyen el día completo en UTC. ADMIN/Soporte consultan globalmente; HR consulta globalmente excepto solicitudes propias; Manager consulta equipo directo y, en solicitudes, también las propias. EMPLOYEE no accede. Los indicadores generales permanecen en el dashboard: no se calculan distribuciones ni totales a partir de una página parcial. Las columnas distinguen estado operativo, condición física y reserva de envíos. La ubicación del reporte de inventario es la base del activo.

Solo ADMIN/Soporte exportan inventario e historial de asignaciones. Se descarga el CSV UTF-8 generado por el backend, con todos los resultados del filtro y límite de 10.000 registros, conservando el escape de separadores y la protección frente a fórmulas de hoja de cálculo. No se generan CSV locales a partir de las filas visibles. Los filtros se aplican expresamente y los cambios pendientes bloquean la exportación hasta aplicarlos. Usuarios y solicitudes son reportes de consulta, sin exportación en el MVP.

Las descargas usan el mismo transporte autenticado que el JSON, con refresh concurrente, CSRF, cookies seguras y control de cambio de sesión. Se admite JSON para comunicar errores de exportación, pero una respuesta exitosa debe ser `text/csv`. Al abandonar la pantalla se cancela la descarga pendiente; una respuesta de una sesión anterior no genera archivos. Los errores no producen descargas vacías ni reintentos automáticos. La búsqueda del servidor admite nombres completos conservando los filtros de autorización.

Mapa de ubicaciones consulta registros y totales filtrados en `/map`, con búsqueda y paginación en el servidor. ADMIN/Soporte/HR consultan globalmente; Manager solo usuarios y activos de su equipo directo y EMPLOYEE no accede. El detalle permite consultar los activos actualmente asignados al usuario seleccionado. Los activos asignados muestran la ubicación registrada de su usuario y los demás su ubicación base. Se distinguen registros sin coordenadas, direcciones ausentes y errores de consulta. Los totales no se calculan sobre una página parcial.

El mapa usa únicamente coordenadas persistidas y válidas; no estima posiciones por ciudad, no geocodifica direcciones ni consulta GPS. Los formularios de usuarios y nuevas ubicaciones base permiten ingresar latitud/longitud opcionales, validando el par y sus rangos. Cambiar la dirección del usuario limpia las coordenadas anteriores; se pueden volver a ingresar para la dirección nueva. Editar otros datos conserva las coordenadas. Para reemplazar la ubicación base de un activo se selecciona una ubicación existente o se registra una nueva.

OpenStreetMap se carga al pulsar “Mostrar mapa” o abrir el enlace externo; solo se envían coordenadas, sin nombres, correos, direcciones ni tokens. El iframe utiliza `no-referrer` y la CSP de producción habilita exclusivamente `https://www.openstreetmap.org` como origen de marcos. La consulta de registros y direcciones sigue funcionando si el proveedor del mapa no está disponible. No se requieren claves de Google Maps.

Usuarios usa la API para búsqueda, filtros, paginación y totales. Permite altas con contraseña inicial, edición, cambio de rol único, inactivación y reactivación. Los cambios se guardan en PostgreSQL; no se usan stores del navegador para estas operaciones. El cambio de rol es una acción independiente de la edición de datos. Un cambio del propio rol cierra la sesión web para volver a ingresar con los nuevos permisos.

Al crear o editar usuarios, nombre y apellido admiten solo letras, tildes y espacios, hasta 100 caracteres por campo. Los números, símbolos, guiones y apóstrofos muestran un aviso junto al campo y bloquean el guardado. La API vuelve a validar la regla. Los nombres anteriores no se cambian automáticamente y deben corregirse si no cumplen al editar la cuenta. Los demás campos conservan sus formatos propios.

ADMIN gestiona todos los roles, sujeto a las protecciones de cuentas del servidor. IT_SUPPORT gestiona HR/MANAGER/EMPLOYEE y no puede modificar cuentas ADMIN/IT_SUPPORT. HR consulta globalmente y puede crear, editar e inactivar HR/MANAGER/EMPLOYEE, sin reactivar, cambiar roles existentes ni restablecer contraseñas. ADMIN/IT_SUPPORT quedan protegidos y nadie puede inactivar su propia cuenta. MANAGER consulta su cuenta y su equipo directo. EMPLOYEE accede a su configuración personal. La API autoriza cada operación y recurso, aunque se manipule la interfaz o el identificador.

Inventario consulta y pagina en el servidor, con búsqueda por nombre/modelo/serie/categoría/ubicación, filtros de estado y condición y totales del alcance autorizado. ADMIN/IT_SUPPORT registran y editan equipos; HR consulta globalmente y MANAGER solo activos actualmente asignados a su equipo directo. EMPLOYEE no accede al inventario administrativo. El backend vuelve a validar cada recurso. La condición física y el estado operativo se guardan por separado.

Categorías usa altas, edición y activación/desactivación reales. Los vínculos usan UUID: renombrar una categoría conserva las referencias de los activos. Una categoría inactiva no puede seleccionarse para nuevas vinculaciones; se conserva en las ediciones de equipos ya asociados. Los contadores de activos se consultan por categoría y no se calculan a partir de una página parcial.

El formulario de activos permite elegir una ubicación registrada o registrar nombre, tipo, país, provincia, ciudad y dirección, con código postal opcional. No inventa coordenadas ni modifica ubicaciones compartidas al editar un equipo. La edición conserva por defecto la referencia existente. Las listas de selección recorren todas las páginas del catálogo autorizado, sin truncar silenciosamente a cien registros. La fecha de renovación opcional se envía al mecanismo unificado del backend, y se conserva al editar. Los números de serie duplicados se rechazan globalmente en el servidor, incluso si el duplicado está fuera de la página visible.

ADMIN/IT_SUPPORT consultan la trazabilidad desde el detalle del activo, con paginación, fecha, actor, acción y resultado. No se agrega una pantalla de auditoría transversal. Los flujos web de Excel y referencias documentales se integran en sus bloques correspondientes; este bloque no los presenta como funcionales.

Asignaciones usa el directorio operativo reservado a ADMIN/IT_SUPPORT. Permite entrega individual o de hasta 50 activos a una persona activa, devolución y reasignación mediante los endpoints transaccionales existentes. Una entrega múltiple es atómica; si uno de los activos no está disponible, no queda una entrega parcial. Una reasignación utiliza una única operación backend que cierra la asignación anterior y abre la nueva, conservando ambos registros. No se genera ningún movimiento, fecha o vínculo localmente.

La devolución requiere indicar la condición física observada; permite elegir una ubicación de recepción existente o conservar la ubicación base. Actualiza la condición y la ubicación del activo, sin alterar su estado operativo. Al reasignar se elige una persona activa distinta de la actual. El backend comprueba disponibilidad, reservas de envíos, usuarios activos y ausencia de otra asignación vigente, aunque el formulario se haya abierto antes de un cambio realizado por otro operador.

El listado usa búsqueda y paginación del servidor y filtros Vigentes/Devueltas/Todas. Los contadores usan los totales completos de la API, incluyendo devoluciones registradas; no se presenta un cálculo mensual que el endpoint no ofrece. Los datos de equipo, destinatario y operadores provienen de cada respuesta, sin reconstruirlos desde una página parcial del inventario o de usuarios. El detalle muestra observaciones de entrega/devolución, responsables, condiciones y fechas.

Desde un activo, ADMIN/IT_SUPPORT consultan cronológicamente sus entregas/devoluciones y pueden abrir el directorio filtrado por ese activo. HR/MANAGER conservan sus consultas de inventario y reportes aprobadas, sin acceso al directorio operativo ni a estos historiales. EMPLOYEE conserva exclusivamente sus consultas personales: las asignaciones y devoluciones se reflejan en `/me/assets`, compartido con mobile. Estos movimientos también generan las notificaciones previstas en el backend; la entrega real de FCM en Android se valida manualmente con el dispositivo registrado y su configuración de producción.

No se reintentan escrituras automáticamente. Ante un HTTP 500 o una conexión interrumpida, el formulario no anuncia éxito ni inventa un registro: ofrece cerrar y actualizar para consultar el resultado antes de intentar otra operación. Los controles quedan bloqueados mientras se procesa una escritura. Los datos de selección pueden actualizarse explícitamente si falló su carga.

Ingresos y egresos consulta y pagina los procesos reales, con búsqueda por persona/correo/notas y filtros por tipo y estado. Los contadores usan los totales del servidor, respetando el equipo directo para MANAGER. La creación y edición de fechas/notas corresponde a ADMIN/IT_SUPPORT/HR; MANAGER consulta su equipo y completa únicamente validación de datos, fecha o bienvenida. HR administra las tareas de datos, bienvenida, fecha, documentación y cierre; Soporte gestiona accesos, equipamiento, entrega y recuperación; ADMIN puede realizar todas las tareas. La API vuelve a validar cada acción, tarea y recurso.

Las necesidades del onboarding se editan desde el detalle y se guardan por categoría, cantidad y descripción. Se utiliza el catálogo de consulta autenticada `/requests/item-categories`, que ofrece UUID y nombre de categorías activas sin ampliar acceso a su administración. Las categorías existentes inactivadas conservan su referencia. Las entregas se registran desde Asignaciones y luego se vinculan explícitamente al proceso; las cantidades cubiertas/pendientes las calcula el servidor sobre vínculos y asignaciones vigentes. El cierre exige equipamiento suficiente y confirmación de entrega cuando existen necesidades, además de las tareas obligatorias.

El offboarding muestra las asignaciones pendientes reales y las vinculadas al proceso. ADMIN/Soporte pueden registrar devoluciones desde ese detalle, reutilizando el flujo de condición física y ubicación de recepción. HR/Manager consultan esos datos sin acceso al directorio operativo de asignaciones. Recuperar activos o cerrar el egreso exige devolver todos los equipos y resolver envíos pendientes según las reglas existentes. Completar un egreso tiene una confirmación explícita e inactiva la cuenta en la misma transacción; solo ADMIN puede cerrar los de ADMIN/IT_SUPPORT, sin permitir auto-inactivación ni eliminar al último administrador activo. El backend conserva las protecciones aunque el rol o los equipos cambien mientras el formulario está abierto.

Se pueden cancelar y reabrir procesos cancelados conservando su checklist e historial; los completados permanecen cerrados. Los checklists y sus fechas/actores provienen del servidor: no se crean ni completan tareas ficticias en el cliente. ADMIN/Soporte consultan la trazabilidad dentro del proceso, sin pantalla de auditoría transversal. Las acciones esperan confirmación de la API; no se reintentan automáticamente y se ofrece actualizar ante errores o resultados inciertos. El cierre de egreso hace que una sesión de la persona inactivada pierda acceso a sus consultas personales.

Solicitudes usa los tipos definitivos SUPPORT, ASSET_CHANGE, NEW_ASSET y ACCESS_REQUEST, los nueve estados del backend (incluido CLOSED) y las prioridades LOW/MEDIUM/HIGH/URGENT. La búsqueda, los filtros de tipo/estado/prioridad, la paginación y los contadores consultan la API. ADMIN/IT_SUPPORT ven el directorio global; MANAGER ve sus solicitudes y las de su equipo directo; HR/EMPLOYEE solo las propias. El backend aplica el alcance por recurso, también en comentarios, y mantiene las consultas personales `/me/requests` compartidas con mobile.

Crear una solicitud identifica al solicitante por la sesión: el formulario no admite elegir a otra persona. SUPPORT y ACCESS_REQUEST van directamente a atención. ASSET_CHANGE exige activos relacionados y NEW_ASSET al menos un artículo solicitado; ambos requieren un Manager activo y aprobación. Los artículos usan categorías reales y cantidades entre 1 y 20, hasta 50 artículos. Los equipos relacionados se seleccionan dentro del alcance autorizado: propios para EMPLOYEE; propios/equipo para MANAGER; inventario para ADMIN/Soporte/HR. No se envían artículos o vínculos ocultos de otro tipo al cambiar la selección del formulario.

El detalle utiliza `allowedActions` de la respuesta para mostrar decisiones, cancelación propia, responsable y transiciones operativas. Solo el Manager correspondiente decide solicitudes de equipamiento; no existe aprobación automática de ADMIN ni aprobación propia del Manager. Rechazar exige un motivo. ADMIN/Soporte asignan un responsable activo de esos roles y atienden mediante los pasos autorizados: iniciar, esperar respuesta, resolver, reabrir una resuelta o cerrarla definitivamente. La cancelación queda reservada al solicitante antes de comenzar la atención. Todas las escrituras se vuelven a validar en el servidor, incluyendo estados cambiados por otra persona y restricciones de envíos.

Los comentarios se guardan con actor y fecha del servidor y se consultan cronológicamente con paginación y acceso a la última página. Una solicitud rechazada, cancelada o cerrada conserva los mensajes pero no admite nuevos. ADMIN/Soporte consultan el historial dentro de cada solicitud, sin auditoría transversal. La interfaz no inventa estados o comentarios ni reintenta escrituras: ante un resultado incierto ofrece actualizar para consultar lo persistido antes de intentar de nuevo. Las notificaciones de negocio se generan mediante los servicios existentes; el centro completo ya está integrado y la entrega real de push se valida manualmente en Android.

Envíos utiliza el contrato real de logística: OUTBOUND/RETURN; finalidades ONBOARDING/ASSET_CHANGE/NEW_ASSET/EXTRA_ASSET/OFFBOARDING; modalidades SHIPMENT/OFFICE_PICKUP y siete estados, incluida PARTIALLY_DELIVERED. ADMIN/IT_SUPPORT crean, editan, gestionan estados y registran recepciones. HR consulta globalmente, MANAGER consulta los propios y del equipo directo, y EMPLOYEE los propios. Las recepciones se consultan con el mismo alcance; el historial de acciones está reservado a gestores. La API valida roles y recursos en cada operación.

La creación selecciona personas, sedes y activos reales. Para entregar se muestran equipos activos sin asignación cuya ubicación base coincide con la sede; para devolver se muestran las asignaciones vigentes del destinatario. La API comprueba también reservas y disponibilidad actual al guardar. Los envíos a domicilio usan la ubicación registrada de la persona; el retiro/devolución presencial requiere una oficina y no utiliza seguimiento de transportista. No se crean direcciones libres ni ubicaciones ficticias. Se puede editar fecha estimada, seguimiento y observaciones mientras el envío no sea terminal.

Desde solicitudes de equipamiento aprobadas/en atención y procesos en curso se puede abrir la creación con su contexto precargado. La selección de vínculos sigue limitada al destinatario, finalidad y estados válidos; el servidor vuelve a comprobarla. El detalle del proceso lista sus envíos paginados, con acceso al seguimiento. Las recepciones de un envío vinculado asocian los movimientos al proceso en el backend. Un envío abierto bloquea resolver/cerrar la solicitud o completar el proceso según las reglas existentes.

Entregado y Recepción parcial no son cambios manuales de estado. La recepción requiere seleccionar renglones pendientes e indicar la condición física observada de cada equipo. El backend guarda recepción y movimientos de forma atómica: OUTBOUND asigna solo los equipos recibidos; RETURN cierra solo sus asignaciones y actualiza condición/ubicación conservando el estado operativo. El resto continúa pendiente. La última recepción marca DELIVERED y su fecha; cancelar antes de tránsito/recepciones libera las reservas y conserva el registro. No se permiten recepciones duplicadas, avances o cancelaciones fuera del flujo. La interfaz conserva errores y ofrece actualizar ante respuestas inciertas, sin reintentar escrituras ni anunciar movimientos locales.

La búsqueda por código/seguimiento/destinatario/dirección, los filtros de estado/modalidad/dirección/finalidad y la paginación son del servidor. Los indicadores cuentan estados reales dentro del alcance autorizado. Se muestran cantidades recibidas/pendientes y recepciones con fecha, operador, condiciones y notas; no se usan porcentajes de progreso logístico inventados. La vinculación con procesos y solicitudes no modifica ni reemplaza los flujos existentes de asignaciones.

Notificaciones consulta exclusivamente `/me/notifications`, con búsqueda, tipo, lectura y paginación de servidor. Permite marcar leída/no leída o marcar todas las propias como leídas. Ni ADMIN puede consultar o modificar avisos de otra cuenta por UUID. Los contadores de cabecera/menú y del centro se invalidan después de una lectura confirmada o al actualizar manualmente; también se consultan al recuperar el foco/visibilidad y periódicamente mientras la página está visible. No se guardan avisos, contadores o estados de lectura en localStorage.

La navegación usa tipos de recurso y UUID conocidos, sin seguir URLs arbitrarias recibidas del servidor. Solicitudes, envíos, activos administrativos y procesos abren sus detalles existentes, donde se vuelve a validar el recurso. EMPLOYEE consulta un activo notificado mediante `/me/assets/{id}` en un detalle personal; no se le habilita inventario administrativo ni procesos. Una notificación conserva su lectura aunque posteriormente el recurso deje de estar disponible dentro del alcance del usuario.

Alertas consulta únicamente los eventos persistidos y evaluados por el backend, con filtros de estado, severidad y reconocimiento personal, paginación e indicadores completos. ADMIN/Soporte consultan globalmente; HR consulta alertas no asociadas a solicitudes y Manager las asociadas a su equipo directo. EMPLOYEE no accede al módulo. Reconocer/quitar reconocimiento modifica solo el seguimiento del actor; no resuelve la condición ni afecta el reconocimiento de otra persona. El backend resuelve las alertas cuando deja de cumplirse la regla operativa; no hay acción para forzar resolución ni editor configurable de reglas. La evaluación de producción está habilitada con intervalo de 60 segundos por defecto, por lo que un cambio de recurso puede requerir esperar al siguiente ciclo antes de actualizar la lista.

ADMIN/Soporte editan el stock mínimo desde cada categoría mediante su endpoint independiente. La alerta considera disponibles únicamente equipos activos sin asignación ni reserva de envío, y se activa cuando la cantidad es menor o igual al umbral. Las renovaciones se consultan dentro del activo: HR/Manager pueden leer dentro de su alcance y ADMIN/Soporte pueden programar, editar, completar o cancelar. Se conserva el historial. Todas estas operaciones utilizan el mismo mecanismo unificado de `asset_renewals` y `assets.renewal_date`; el detalle del equipo se actualiza después del guardado. Durante una escritura se bloquea el cierre del modal y las respuestas tardías de una consulta no vuelven a abrir un detalle cerrado.

Las pruebas usan notificaciones generadas por asignaciones reales y alertas evaluadas a partir de cambios de estado/stock/renovación. No se insertan alertas falsas en el navegador ni se habilitan acciones administrativas nuevas en la API. El envío FCM mantiene el contrato actual Android/iOS. El usuario confirmó el 12/11/2026 la recepción real en Android y la apertura de la solicitud desde el aviso. El centro web consulta la API autenticada y su contador se actualiza por los eventos locales y consultas periódicas descritos arriba.

Se eliminaron las credenciales y el servicio de autenticación demo y los registros demostrativos. Las rutas funcionales descritas en este README consumen la API autenticada; no se usan stores del navegador para guardar usuarios, activos u operaciones. La revisión final retiró los adaptadores históricos de usuarios, categorías, activos, asignaciones y solicitudes, sus guardas de integración pendiente y tipos sin uso. Solo se conserva la limpieza de claves antiguas del navegador para quienes actualizan una versión anterior.

Esta rama contiene también el backend actualizado y la versión mobile ya validada. La publicación web en `https://trackit.uno` está preparada con Docker y el proxy HTTPS compartido. Los cambios locales deben revisarse, subirse y fusionarse a main antes de desplegarlos; no modifican automáticamente el servidor público.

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

El cambio personal de contraseña se realiza desde Configuración e invalida todas las sesiones del usuario, incluidas las mobile. La recuperación por olvido se inicia desde Usuarios por ADMIN o IT_SUPPORT, dentro de sus permisos, y exige la contraseña actual del operador. El titular recibe un enlace personal de 30 minutos y un solo uso para elegir la nueva contraseña. Al completar la recuperación se revocan sus sesiones anteriores. ADMIN no puede solicitar recuperaciones para otras cuentas ADMIN; Soporte únicamente puede hacerlo para HR, MANAGER y EMPLOYEE. La cuenta propia utiliza el cambio personal con contraseña actual. La recuperación del ADMIN por pérdida de acceso continúa disponible mediante el procedimiento del servidor documentado en el README de la API.

## Verificación reproducible

```sh
npm run check
npx playwright install chromium
npm run test:full
```

`check` ejecuta lint, compilación TypeScript/Vite y 29 pruebas del cliente. La prueba de integración se omite si no se habilitó expresamente un entorno aislado. La suite cubre transporte WEB, configuración de URL, renovación concurrente, StrictMode, respuestas tardías, errores de red, logout, permisos de Soporte y adaptación de ubicaciones. Al cambiar una dirección se descartan coordenadas anteriores para evitar ubicaciones incorrectas.

`test:full` requiere Docker Compose, Python 3, Node/npm y puertos locales 18081 y 5173 libres. Construye API y PostgreSQL descartables, crea un ADMIN de prueba con contraseña aleatoria sin imprimirla, ejecuta integración REST y pruebas reales de navegador, y elimina sus contenedores y datos al finalizar o fallar. Usa exclusivamente `compose.test.yaml` y un nombre de proyecto nuevo; no utiliza producción ni sus credenciales. Para usar Chrome ya instalado en lugar de Chromium descargado:

```sh
TRACKIT_TEST_BROWSER_CHANNEL=chrome npm run test:full
```

Playwright prueba altas, edición, rol único, estados, persistencia al recargar, cookie HttpOnly, ausencia de tokens en almacenamiento, acceso por los cinco roles, cierre entre pestañas, manejo de HTTP 500 y cambio de contraseña. Incluye vistas de escritorio y teléfono. Los escenarios de inventario verifican creación/edición, duplicados globales, renovación, ubicación, historial, renombrado/desactivación de categorías, paginación y permisos por rol y recurso. Los escenarios de asignaciones verifican entrega múltiple, devolución, reasignación atómica, ubicaciones, condiciones y estado operativo, historial por activo, consultas personales, paginación, rechazo de lote con conflicto, conflictos entre operadores, permisos de los cinco roles y respuesta incierta después de persistir una escritura sin reintento. Los escenarios de ciclo del empleado verifican cobertura de equipamiento, vinculación de entregas, devolución desde el egreso, cierre e inactivación transaccional, pérdida de acceso de la persona, checklists por rol, consulta del equipo del Manager, cierre protegido de Soporte, cancelación/reactivación, conflicto de tarea sobre proceso cancelado, filtros, paginación y vista en teléfono. Los escenarios de solicitudes verifican los cuatro tipos, aprobación/rechazo, responsables, atención, espera, resolución/reapertura/cierre, comentarios persistidos y paginados, consultas personales, alcance por rol/recurso, cancelación propia, activos ajenos rechazados, ausencia de Manager, decisión obsoleta y respuesta incierta de un comentario sin duplicación. Los escenarios de logística verifican retiro por oficina y envío a domicilio, seguimiento, vínculos con procesos/solicitudes, recepciones parciales de entrega y devolución, movimientos solo de equipos recibidos, reservas, bloqueos de cierre, permisos de consulta/escritura, rechazo de recepción duplicada, resultado incierto sin reintento, cancelación, filtros, paginación y vista en teléfono. Dos pruebas unitarias impiden reintroducir entregas ficticias por cambio de estado y distinguen cuándo se puede recibir cada modalidad. Los escenarios de avisos verifican lectura persistente y contador sincronizado, propiedad incluso frente a ADMIN, navegación personal, respuestas inciertas sin reintentos, stock mínimo, renovaciones unificadas e historial, bloqueo de cierre durante escritura, permisos, alertas reales, reconocimiento individual, alcance del Manager y resolución por cambio del recurso. Dos pruebas unitarias validan que los enlaces usen recursos conocidos y no habiliten rutas administrativas al empleado. Los resultados y capturas sintéticas se guardan en `test-results/`, excluido de Git; no se habilitan trazas con credenciales.

`test:integration` y `test:e2e` pueden usarse por separado con `TRACKIT_TEST_ISOLATED=true`, `TRACKIT_TEST_API_URL` HTTP de loopback terminada en `/api/v1` y `TRACKIT_TEST_ADMIN_EMAIL`/`TRACKIT_TEST_ADMIN_PASSWORD` del entorno descartable. Crean usuarios sintéticos y cambian estados y contraseñas: no ejecutarlos contra una base con datos reales, aunque sea local.

Validación realizada: lint sin advertencias, build, 29 pruebas del cliente, integración real contra Spring/PostgreSQL y treinta y siete escenarios de Chrome. El dashboard incluye pruebas de alcance por rol, recuperación de errores y ausencia de datos simulados. Mapas verifica alcance global/equipo, acceso directo a recursos ajenos rechazado, filtros y totales completos, paginación, ubicaciones de activos asignados, coordenadas cero, guardado desde ambos formularios, limpieza al cambiar dirección y recuperación de errores. La publicación HTTPS local verifica además que la CSP permita únicamente el proveedor de mapa configurado y que el iframe pueda cargar bajo esas cabeceras. Reportes verifica búsquedas, estados, fechas, historiales, exportación de todas las páginas, CSV seguro, permisos por rol, errores y vista en teléfono. La importación verifica plantilla XLSX real, revisión sin creación, selección parcial, paginación, revalidación transaccional, recuperación de respuestas perdidas, reintento idempotente y permisos por rol/propietario. Las referencias verifican altas/ediciones, comentarios vacíos y multilínea, enlaces seguros, duplicados, paginación, metadatos vigentes, historial, bloqueo del modal y renovaciones, respuestas inciertas y permisos por rol/recurso. Los módulos web previstos están integrados. La recepción y navegación push en Android y la recepción real de correo SMTP fueron confirmadas por el operador. Resta registrar la aceptación funcional de los cinco roles y escenarios publicados.

## Limpieza de versiones anteriores

Al iniciar se eliminan de localStorage y sessionStorage las claves antiguas del namespace `track-it-` que contienen `demo`. La limpieza es idempotente, no lee los valores y conserva la preferencia de tema y las claves ajenas. Solo puede limpiar el origen donde se abre la aplicación: una instalación anterior en localhost se limpia al abrir allí la versión actual. No borra usuarios ni datos reales de PostgreSQL. Los datos sintéticos de tests permanecen exclusivamente en entornos descartables.

También se retiraron métricas fijas, catálogos simulados, coordenadas inventadas, generadores locales de registros y recursos visuales de la plantilla React/Vite. Los datos sintéticos se crean únicamente en los entornos descartables de prueba.

## Publicación HTTPS

El Dockerfile compila con Node 24.22.1 y sirve únicamente `dist` con Caddy, ejecutado como usuario no root y con filesystem de solo lectura. La imagen final no incluye Node, npm, fuentes, tests ni archivos de entorno. `VITE_API_BASE_URL` es una URL pública incorporada durante la compilación; no es un secreto. Compose la obtiene de `API_DOMAIN`.

El servicio `web` solo es accesible desde la red del proxy. El proxy publica `https://trackit.uno` y `https://api.trackit.uno`, con certificados automáticos y una política CSP que autoriza la API configurada. HTML usa `no-cache`; los assets con hash usan caché inmutable. La navegación directa de React Router funciona y las rutas de archivos privados o assets inexistentes responden 404.

Antes de desplegar, ambos registros DNS deben apuntar al servidor y los puertos 80/443 deben estar disponibles. El origen HTTPS de `WEB_DOMAIN` debe figurar en `CORS_ALLOWED_ORIGINS`. La configuración existente conserva todos sus secretos; si falta `WEB_DOMAIN`, se usa `trackit.uno`. No volver a inicializar la base ni ejecutar `create-admin.sh` cuando ya hay usuarios.

Una vez revisados los commits, subir `frontend-web` y fusionar el PR hacia `main`. En el servidor, como `deploy`:

```sh
cd /opt/trackit
git switch main
git pull --ff-only origin main
python3 infra/production/validate-web.py
sh infra/production/deploy.sh
python3 infra/production/verify.py https://api.trackit.uno --web-origin https://trackit.uno
```

Después, ingresar con la cuenta ADMIN existente, crear un usuario, recargar y comprobar persistencia y cierre de sesión. El despliegue respalda PostgreSQL y aplica migraciones sin borrar sus volúmenes. Hay una breve interrupción de API/proxy durante la actualización.

Para reproducir la prueba del build publicado, desde la raíz:

```sh
TRACKIT_TEST_BROWSER_CHANNEL=chrome sh infra/production/test-web-local.sh
python3 -m unittest discover -s infra/production -p 'test_publication.py'
```

Requiere Docker Compose con soporte de `!override`, Python 3, Node/npm, dependencias web instaladas, Chrome y el puerto loopback 18443 libre. Se puede omitir la variable de canal si Chromium de Playwright está instalado. El script usa dominios `.test` resueltos solo en sus procesos, credenciales aleatorias y un proyecto Docker separado, y elimina sus contenedores y volúmenes al terminar. No solicita certificados públicos ni usa datos o secretos de producción. Python verifica TLS con la CA local explícita; Chrome acepta únicamente en este contexto descartable el certificado local. La prueba comprueba CSP, login entre subdominios, cookie Secure/HttpOnly, limpieza de almacenamiento antiguo, alta persistente, recarga y logout sobre el build estático real.

Validación del bloque de publicación: imagen construida, cuatro pruebas de configuración y diagnóstico y prueba HTTPS completa aprobadas con API/PostgreSQL reales en un entorno aislado. El servidor público se verifica después del despliegue manual.

Si `verify.py` falla, el resultado no es una advertencia: la comprobación no se completó. Tras reiniciar el proxy se puede repetir el mismo comando; un fallo persistente requiere revisar el diagnóstico y los logs. El verificador diferencia resolución DNS, certificado inválido, conexión rechazada y timeout, manteniendo la validación HTTPS. No imprime detalles internos de esas excepciones.

La preparación de datos de las suites de navegador comparte una única sesión ADMIN en memoria por worker mediante `withFixtureAdmin`. Los usuarios que ejecutan cada escenario siguen teniendo sesiones independientes. No se debilitan los límites de login del backend ni se persisten tokens; al finalizar, el entorno Docker y sus datos temporales se eliminan. El helper mantiene la restricción de API HTTP descartable en loopback.

Para validar un bloque de navegador por separado con el mismo aislamiento, se pueden pasar filtros a Playwright: `npm run test:full -- shipments.spec.ts`. La comprobación estática y la integración REST se ejecutan igualmente antes del archivo seleccionado.

Para ejecutar también el escenario de evaluación real de alertas, desde la raíz:

```sh
TRACKIT_TEST_ALERTS_ENABLED=true TRACKIT_TEST_BROWSER_CHANNEL=chrome npm --prefix apps/web run test:full
```

El flag habilita exclusivamente el evaluador de la API descartable y reduce su intervalo a un segundo durante la prueba. FCM continúa deshabilitado. Sin el flag, la prueba que depende del evaluador se omite explícitamente. Para probar solo este bloque se puede agregar `-- notifications.spec.ts`. La validación de 20 escenarios se realizó con el evaluador habilitado.

La ejecución completa de navegador se divide por defecto en dos particiones, cada una con API y PostgreSQL nuevos y descartables. Esto evita agotar el límite real de login desde la IP compartida de las pruebas a medida que crece la suite, sin ampliar límites ni desactivar protecciones. Si se pasan filtros o argumentos de Playwright, se usa un único entorno para esa selección.

## Revisión de cierre

- Validación del 14/11/2026: lint, build y 29 pruebas unitarias web aprobadas; integración WEB contra Spring/PostgreSQL y 37 escenarios de Chrome aprobados en dos entornos descartables, con evaluación real de alertas habilitada. La primera pasada registró un timeout de login con el correo vacío; la repetición completa en entornos nuevos pasó sin cambios de código ni reintentos automáticos de escenarios. Ese resultado no identifica la causa del timeout aislado.
- Las rutas funcionales tienen una pantalla integrada y autorización en la API. Las rutas desconocidas y módulos excluidos muestran una página no encontrada, con retorno al inicio autorizado; no prometen funciones futuras.
- No permanecen stores demostrativos ni adaptadores `integrationPending` en el código web. localStorage conserva las preferencias de tema y barra lateral, y permite la limpieza de claves antiguas; no se usa para persistir datos del negocio o tokens.
- La verificación pública del 14/11/2026 confirmó HTTPS, readiness, perfil protegido, web, rutas SPA, assets y cabeceras. No acredita por sí sola todos los flujos autenticados ni que el último commit local esté desplegado.
- El usuario confirmó recepción push en Android y apertura de la solicitud. La matriz completa de estados del teléfono y cambios de cuenta requiere pruebas adicionales.
- El operador confirmó la recepción real del correo transaccional con EnvíaloSimple. El envío está pausado en el proveedor; para detener también la cola del backend, desactivar `PRODUCTION_MAIL_ENABLED` y redesplegar según el README de la API.
- Antes de cerrar la entrega deben registrarse las pruebas manuales de los cinco roles en la versión publicada. La ampliación de backups, recuperación y copia externa queda fuera del alcance de este cierre.

## Aprobación adicional del Manager

Desde el detalle de una solicitud existente de soporte/acceso, ADMIN o Soporte puede usar “Solicitar aprobación del Manager” e indicar el motivo. La opción depende de `allowedActions` del servidor. Se muestra la pausa en PENDING_APPROVAL; la atención no continúa hasta aprobar. El Manager actual recibe los avisos existentes y decide desde el detalle. El rechazo exige motivo y termina como Rechazada; la aprobación permite a Soporte continuar hasta Cerrada. No se elige un aprobador arbitrario ni se cambia el tipo de solicitud. La actualización requiere API con migración V15.

## Barra lateral retraíble

En escritorio, la cabecera permite contraer la barra a una columna de íconos y expandirla nuevamente. Los enlaces conservan nombre accesible, indicador activo y tooltip; los permisos y destinos siguen dependiendo del rol. La preferencia se guarda como booleano en `track-it-sidebar-collapsed`, sin usuarios, datos del negocio ni tokens. Si el almacenamiento no está disponible, el control sigue funcionando durante la sesión.

En pantallas pequeñas continúa el menú completo superpuesto: abrir, navegar y cerrar no dependen del estado compacto de escritorio. Escape cierra el menú y devuelve el foco al botón. La comprobación en Chrome cubre teclado, navegación por íconos, persistencia al recargar, cambio de viewport, cierre por navegación y Escape, y expansión posterior.

Validación de estos dos bloques: lint, build y 29 pruebas unitarias aprobados; integración WEB real y diez escenarios focalizados de Chrome validados entre solicitudes y gestión de usuarios, incluida la barra lateral. El escenario nuevo de aprobación se validó con cuentas propias y esperando la confirmación visible del cierre antes de leer el estado persistido. Se verificaron aprobar → continuar → CLOSED y rechazar con motivo → REJECTED, sin modificar los límites de login. La migración y la suite backend se describen en el README de la API.

### Ajustes de experiencia operativa

Los diálogos de usuarios, activos, asignaciones, solicitudes, envíos e ingresos/egresos usan columnas en escritorio y una sola columna en pantallas pequeñas. Las secciones y aprobaciones tienen paneles diferenciados. Las acciones de registros se ordenan en una grilla uniforme, y los textos redundantes de permisos se retiran sin cambiar la autorización. El historial de envíos muestra los estados anterior y siguiente de cada evento y diferencia las recepciones parciales de las completas.

Al cambiar un equipo asignado a Perdido o Inactivo, el formulario advierte el cierre y la confirmación identifica al usuario cuya asignación finalizó. Se conserva el historial como Finalizada sin devolución, separado de Devuelta, y se actualizan las consultas personales. El cambio requiere desplegar la API con V16 junto con la web.

### Egresos sin equipos y pérdidas documentadas

El detalle de offboarding muestra un aviso cuando no hay activos para devolver y otro cuando ya no quedan pendientes. Las asignaciones cerradas por pérdida o inactivación no cuentan como devoluciones físicas: ADMIN/Soporte deben registrar su recepción posterior o, si el activo está LOST, documentar la pérdida con motivo y confirmación explícita. Se muestran responsable, fecha y motivo dentro de las asignaciones vinculadas. Soporte no confirma equipos propios ni de cuentas ADMIN/IT_SUPPORT; RH puede consultar y coordinar el cierre dentro de su alcance, sin otorgarse esas confirmaciones técnicas.

El cierre no habilita equipos perdidos/inactivos ni elimina su historial. Las recepciones normales siguen liberando los activos operativos para futuras asignaciones. Los registros ya completados se muestran como históricos y no se presentan automáticamente como equipos recibidos. Se requieren API y migración V17; no cambian variables de entorno ni el cliente Android.
