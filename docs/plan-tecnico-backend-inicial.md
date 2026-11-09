# Track IT — Plan técnico y conciliación documental

Revisión del 9 de noviembre de 2026. Estado: plan aprobado para comenzar por módulos; primera entrega en implementación. Ver `avance-backend.md` para resultados comprobados.

Este documento incorpora las decisiones del usuario sobre rol único, ampliación de persistencia y registro contextual de acciones. No constituye implementación ni modifica los PDF, Google Docs o frontends. Las decisiones finales de permisos se registran en el apartado 6. Las diferencias materiales todavía presentes en los archivos se distinguen de esas decisiones; no se considera que todo el diseño físico haya sido aprobado por recibir versiones actualizadas.

## 1. Decisiones confirmadas

- Un solo rol vigente por usuario. Cambiarlo reemplaza el anterior de forma transaccional; no agrega un segundo rol simultáneo.
- Agregar persistencia para checklists, historiales, renovaciones y entregas parciales.
- RF-36 permanece incluido como registro de acciones del sistema. Se elimina la pantalla independiente de auditoría, pero se conserva AuditLog para registrar y consultar acciones desde cada recurso conforme CU-34. Se conservan también las operaciones e historiales de negocio, como AssetAssignment y constancias de recepción. Esta aclaración reemplaza la propuesta anterior de eliminar la tabla.
- Web y mobile son maquetas funcionales: sus credenciales, stores, permisos y validaciones no acreditan cumplimiento de seguridad real.
- Todos los participantes usarán los mismos tipos y estados internos: DER, clases, backend, contratos, web y mobile. Las etiquetas en español y los íconos son presentación.
- El usuario autorizó comenzar el backend siguiendo el plan. La primera entrega configura backend, Compose y persistencia inicial; los frontends se mantienen sin cambios. Los contratos de cada módulo se concretan antes de su integración.

## 2. Estado técnico conservado del análisis inicial

Existen apps/web y apps/mobile, con package.json y package-lock.json independientes. No existe apps/api ni una base implementada sobre la cual migrar datos. La carpeta docs no estaba presente al comenzar esta revisión; se crea aquí el documento consolidado en la ruta antes enlazada.

Web: React/TypeScript/Vite/Tailwind, React Router, páginas por módulo, tipos y stores en features, AuthContext, ProtectedRoute, RoleGuard y AppLayout. Datos en localStorage, sesión demo en sessionStorage, filtros en memoria. Los stores son mockAssets, assetCategories, userStore, assignmentStore, lifecycleStore, requestStore, shipmentStore y notificationStore; alertStore y mapData generan proyecciones. Reportes/dashboard agregan datos en cliente. No hay contrato HTTP implementado.

Mobile: React Native/Expo, pantallas y componentes compartidos, types.ts y data/demo.ts. App.tsx controla navegación y notificaciones con estado local. Login solo exige campos no vacíos. No hay almacenamiento seguro, autenticación real ni integración push. AGENTS.md pide Expo Router, pero el código actual no lo utiliza: no se cambia la navegación por esta revisión.

Versiones de lockfile detectadas en el análisis inicial: web React/React DOM 19.3.0, React Router 8.4.0, Vite 8.3.4, TypeScript 6.0.3, Tailwind y plugin 4.3.3, plugin React 6.1.2, Lucide 1.55.0, Oxlint 1.87.0. Mobile Expo 58.0.19, React Native 0.88.0, React 19.3.0, TypeScript 6.0.3 y expo-status-bar 58.0.4. No actualizar dependencias frontend por integrar backend.

La propuesta arquitectónica sigue siendo un monolito modular Kotlin/Spring Boot MVC, JPA/Hibernate y PostgreSQL, una API compartida /api/v1, DTOs separados de entidades y Flyway. Módulos: identidad, inventario, asignaciones, ciclo del empleado, solicitudes, envíos, notificaciones, ubicaciones y reportes; cada uno separa controller/service/domain/repository/dto/mapper según necesidad. Sin segundo backend mobile, microservicios ni motor configurable de alertas.

Stack adoptado en la primera entrega del backend: JDK 21, Spring Boot 4.1.2, Kotlin 2.3.21, Gradle Wrapper 8.14.3, PostgreSQL 17.11 y springdoc 3.2.0. Las comprobaciones de build, versiones de imágenes y pruebas se registran en `avance-backend.md`; el checksum de la distribución Gradle queda fijado en el Wrapper. Spring Security, Hibernate y Flyway se alinean con el BOM de Boot, sin overrides innecesarios.

## 3. Texto para RF-08 y modelo de roles

Nombre: Asignación única de rol.

Texto propuesto para reemplazar la descripción ambigua:

> Cada usuario deberá tener un único rol vigente. El sistema no permitirá asignar dos roles simultáneamente ni duplicar la asociación usuario-rol. El cambio de rol reemplazará el rol anterior mediante una operación transaccional y registrará quién realizó el cambio y cuándo.

La frase “no permitir asociar un rol distinto” aislada puede interpretarse como prohibición de cambiar de rol; por eso se explicita el reemplazo.

En UserRole mantener id, user_id, role_id y created_at. Agregar UNIQUE(user_id); mantener UNIQUE(user_id, role_id) es redundante para unicidad, aunque puede conservarse por legibilidad del modelo. UserRole representa solo el rol actual. El cambio de rol se registra en AuditLog, sin conservar múltiples filas vigentes en UserRole ni crear un UserHistory duplicado.

La existencia de exactamente un rol al crear un usuario se garantiza en la transacción de alta y evitando eliminaciones independientes del rol vigente; UNIQUE(user_id) por sí solo garantiza como máximo uno, no exactamente uno. Desactivar un usuario no elimina su rol ni su historia.

La API canónica propone role como valor singular. Si se conserva temporalmente roles[] como adaptador para la maqueta, debe tener exactamente un elemento y no permitir escrituras múltiples. La integración acordada reemplazará checkboxes por selección única y eliminará indicadores de multirrol.

El CU-08 actualizado define ADMIN e IT_SUPPORT como actores habilitados para gestión de roles. Se conserva esa definición; no se sustituye por la propuesta anterior de ADMIN exclusivo. La regla confirmada de rol único prevalece sobre los plurales y la expresión “uno o más roles” que aún aparecen en los flujos de los CU. La política de roles destino permitidos para Soporte no está delimitada en el archivo; no tratarla como restricción ya acordada. No se crean permisos directos por usuario; la pertenencia y relación de manager limitan el alcance de un permiso del rol.

## 4. Sustituciones exactas en el DER

Esta es la propuesta de catálogo único. No se editó el diagrama PDF. No hay registros productivos que convertir en esta etapa; la conversión de ejemplos demo no debe confundirse con migración de datos reales.

### Estado del DER actualizado recibido

Se conserva una copia exacta en `docs/referencias/Diseno-DER.pdf`; la evidencia de versión está en `docs/referencias/README.md`. Comprobaciones de contenido y visuales:

- Request.type ya contiene SUPPORT, ASSET_CHANGE, NEW_ASSET y ACCESS_REQUEST.
- La copia archivada de Request.status contiene UBMITTED. El usuario confirmó que ya corrigió el original a SUBMITTED; no se vuelve a pedir esa corrección ni se afirma haber recibido una copia nueva.
- Shipment ya separa delivery_method y purpose con los valores propuestos.
- Shipment.status todavía no incluye PARTIALLY_DELIVERED.
- La copia archivada de UserRole solo declara UNIQUE(user_id, role_id). El usuario confirmó que agregó UNIQUE(user_id) al original; se considera resuelta esa decisión, aunque la copia previa no se sobrescribe.
- AuditLog se conserva, por aclaración expresa del usuario, como registro contextual para CU-34; se excluye su pantalla independiente, no los eventos.
- Aún no están dibujadas las ampliaciones de checklists, historiales específicos, renovación y recepciones parciales del apartado 5, cuyo alcance ya se autorizó.

El DER recibido es la referencia documental más reciente, junto con las decisiones expresas del usuario y las ampliaciones ya autorizadas. El resto de este apartado describe el modelo objetivo; no afirma que esos cambios ya estén todos en el PDF.

### Request.type

Reemplazar el catálogo completo por:

`SUPPORT, ASSET_CHANGE, NEW_ASSET, ACCESS_REQUEST`

El catálogo ya coincide con el DER actualizado recibido; la corrección aquí consiste en conservarlo como fuente común. En clases reemplazar ASSET_REQUEST por NEW_ASSET. En web reemplazar el catálogo SUPPORT/ASSET por los cuatro valores, y modificar formulario, filtros y reglas que hoy comparan solo ASSET. Mobile debe recibir el mismo type, aunque lo muestre traducido.

| Valor | Uso | Aprobación |
|---|---|---|
| SUPPORT | Incidencia, reparación, instalación o asistencia sin pedido de nuevo equipamiento | Directo a Soporte |
| ASSET_CHANGE | Reemplazo de equipamiento asignado | Manager responsable |
| NEW_ASSET | Equipo nuevo o adicional | Manager responsable |
| ACCESS_REQUEST | Acceso a una herramienta o recurso | Directo a Soporte en el MVP, sin crear aprobadores externos no documentados |

La ruta de ACCESS_REQUEST a Soporte es propuesta basada en RF-25, que exige aprobación cuando se involucran activos; debe quedar explícita en el CU. Una reparación de un activo puede ser SUPPORT: referenciar un activo no convierte automáticamente la solicitud en compra/reemplazo.

ASSET no tiene una sustitución única: una fila demo debe clasificarse como NEW_ASSET o ASSET_CHANGE según su necesidad real. ASSET_REQUEST pasa a NEW_ASSET cuando describe equipamiento nuevo/adicional; si el contenido dice reemplazo, se reclasifica como ASSET_CHANGE. No aplicar un renombrado masivo ambiguo.

### Request.status

Reemplazar el catálogo completo actual del DER por:

`SUBMITTED, PENDING_APPROVAL, APPROVED, REJECTED, IN_PROGRESS, WAITING_USER, RESOLVED, CLOSED, CANCELLED`

Se conservan los seis valores existentes y se agregan SUBMITTED, WAITING_USER y CANCELLED para expresar los flujos ya presentes en la maqueta y soporte sin aprobación. Agregar CLOSED a la web, que hoy no lo contempla. Reemplazar también el enum RequestStatus del diagrama de clases por esta misma lista.

| Estado | Significado |
|---|---|
| SUBMITTED | Recibida por Soporte, sin requerir aprobación de manager |
| PENDING_APPROVAL | Pendiente de decisión del manager para equipamiento |
| APPROVED | Aprobada, pendiente de gestión |
| REJECTED | Rechazada por manager, con motivo |
| IN_PROGRESS | En tratamiento por Soporte |
| WAITING_USER | En espera de información del solicitante |
| RESOLVED | Soporte registró la solución; puede reabrirse bajo regla explícita |
| CLOSED | Finalizada definitivamente |
| CANCELLED | Cancelada sin completar la gestión |

Flujo propuesto: SUPPORT/ACCESS_REQUEST nacen SUBMITTED; ASSET_CHANGE/NEW_ASSET nacen PENDING_APPROVAL. SUBMITTED → IN_PROGRESS o CANCELLED. PENDING_APPROVAL → APPROVED/REJECTED/CANCELLED. APPROVED → IN_PROGRESS o CANCELLED. IN_PROGRESS → WAITING_USER o RESOLVED. WAITING_USER → IN_PROGRESS o RESOLVED. RESOLVED → IN_PROGRESS o CLOSED. REJECTED/CLOSED/CANCELLED son terminales. Estas reglas reemplazan diferencias entre la página y el store; no se permiten transiciones implícitas.

Solicitante cancela su solicitud solo antes del trabajo: SUBMITTED/PENDING_APPROVAL/APPROVED. Manager responsable aprueba/rechaza, nunca su propia solicitud. Soporte/ADMIN inicia, espera, resuelve, reabre y cierra según permiso aprobado. La política técnica de cierre y reapertura se documentará en el contrato y servicios. Por decisión final del usuario, CU-26 conserva la redacción general Usuario/Soporte/Manager y no requiere desglosar más sus actores. Esto no habilita cambios arbitrarios de estado ni acceso a recursos ajenos.

Mobile no debe almacenar “En revisión”, “En curso”, “Resuelta” como enums alternativos. Recibe los nueve valores y muestra etiquetas equivalentes: Presentada, Pendiente de aprobación, Aprobada, Rechazada, En curso, Esperando tu respuesta, Resuelta, Cerrada, Cancelada. Si se agrupan visualmente, cada detalle conserva su estado real.

### Shipment

En Shipment renombrar type a delivery_method y conservar exclusivamente `SHIPMENT, OFFICE_PICKUP`. Agregar purpose como campo distinto con catálogo propuesto `ONBOARDING, ASSET_CHANGE, NEW_ASSET, EXTRA_ASSET, OFFBOARDING`. La modalidad nunca ocupa el lugar del motivo.

En web: type → purpose; EQUIPMENT_CHANGE → ASSET_CHANGE; NEW_EQUIPMENT se divide en NEW_ASSET o EXTRA_ASSET según la necesidad, sin conversión automática. En clases: mover OFFICE_PICKUP del catálogo de motivos a DeliveryMethod; usar ambos enums de forma separada. La entrega/recuperación se determina por una dirección logística explícita, no por la modalidad: agregar direction `OUTBOUND, RETURN`; no asumir que ASSET_CHANGE solo implica entrega.

En Shipment.status usar en todos los modelos: `PENDING, APPROVED, PREPARING, IN_TRANSIT, PARTIALLY_DELIVERED, DELIVERED, CANCELLED`. PARTIALLY_DELIVERED es una ampliación propuesta para el alcance de entregas parciales ya autorizado; significa proceso con algunos ítems recibidos, también si la dirección es RETURN. La etiqueta puede ser “Recepción parcial”.

Por oficina: PREPARING → PARTIALLY_DELIVERED/DELIVERED, sin IN_TRANSIT. Envío físico: PREPARING → IN_TRANSIT → PARTIALLY_DELIVERED/DELIVERED. Una recepción parcial permanece parcial hasta completar todos los ítems. No cancelar un envío ya recibido parcialmente como si nada se hubiera entregado; la política de cierre de faltantes se debe documentar por ítem.

### Otros catálogos

Mantener sin cambios Asset.status `ACTIVE, INACTIVE, LOST` y Asset.condition `NEW, GOOD, FAIR, POOR`. La asignación se deriva de AssetAssignment, no de Asset.status. “Asignado” es un estado de asignación, no otro estado operativo. No transformar INACTIVE en “En mantenimiento”: ese significado no está definido por el DER.

En Location.type unificar `OFFICE, WAREHOUSE, HOME`: quitar OTHER del diagrama de clases mientras no exista requisito para otra clase de ubicación. Notification.type mantiene `REQUEST, SHIPMENT, ASSET, SYSTEM`. Incorporar los nuevos catálogos de ciclo y tareas descritos abajo en DER, clases y contratos.

## 5. Ampliaciones de persistencia autorizadas en alcance

La especificación consolidada para copiar al DER está en [Ampliaciones finales del DER](ampliaciones-der-finales.md). Reemplaza la propuesta anterior de crear AssetHistory, UserHistory, LifecycleHistory, RequestStatusHistory y ShipmentStatusHistory para registrar los mismos eventos.

- Conservar AuditLog, con result/description y uso contextual conforme CU-34; sin pantalla independiente.
- Nuevas entidades de ciclo: EmployeeLifecycle, LifecycleTask, LifecycleAssetRequirement, LifecycleAssignment, LifecycleShipment.
- Nuevas entidades de recepción: ShipmentReceipt y ShipmentReceiptItem, con unicidad y pertenencia al mismo envío garantizadas mediante FKs compuestas.
- Asset: agregar renewal_date; cambios de esa fecha trazados en AuditLog.
- AssetAssignment: agregar condiciones de entrega/devolución, actor de devolución y notas separadas. La asignación abierta se determina por returned_at NULL y se protege mediante índice único parcial por activo.
- Shipment: dirección OUTBOUND/RETURN y estado PARTIALLY_DELIVERED; conservar modalidad y motivo separados ya acordados.

Otros ajustes de integración previamente propuestos, que no deben confundirse con los siete cuadros nuevos de estas ampliaciones: RequestItem para necesidades no individualizadas; datos laborales User.department/position; códigos/prioridad/motivo de rechazo en Request; baja lógica de categorías y referencias navegables de Notification. Su detalle se cierra con contratos y modelo completo antes de implementar. No se agregan sesiones/dispositivos push bajo el nombre de auditoría.

## 6. Decisiones finales de permisos y alcance

Las decisiones del último mensaje y el CU actualizado reemplazan las recomendaciones anteriores. Se implementarán después de aprobar el plan; las maquetas aún pueden diferir. El usuario no necesita volver a aprobar las decisiones explícitas siguientes.

| Área / CU | Definición vigente |
|---|---|
| CU-27 Dashboard | HR accede con métricas autorizadas; ADMIN/Soporte y Manager conservan sus alcances. Adaptar posteriormente la web para HR |
| CU-17/18 ciclo | Incluir ADMIN, HR, Soporte y Manager; HR coordina, Soporte gestiona equipos y Manager participa sobre su equipo |
| CU-29/30 mapa | HR tiene acceso al mapa completo, confirmado expresamente. Se retira la propuesta anterior de excluirlo. Mantener alcances de ADMIN/Soporte y Manager según equipo |
| CU-05/06/07 usuarios | El adjunto actualizado especifica ADMIN/Soporte para alta, edición e inactivación |
| CU-09 consulta de usuarios | El adjunto incluye ADMIN/Soporte/HR/Managers. El alcance de consulta del manager debe respetar su equipo y no concede escritura |
| CU-08 roles | El adjunto define ADMIN/Soporte IT; ambos son actores autorizados, conservando rol único y operación transaccional. La propuesta de ADMIN exclusivo queda retirada; el catálogo de roles destino permitido para Soporte no está restringido explícitamente en el CU |
| CU-19/21/22 logística | ADMIN y Soporte gestionan; destinatario consulta y no registra recepción técnica. Decisión final aceptada por el usuario |
| CU-20 envíos | Consulta de destinatario, manager según equipo y HR según proceso; escritura solo gestores ADMIN/Soporte. La lista reducida de actores del CU actualizado no revoca la consulta que el usuario confirmó en su mensaje |
| CU-26 solicitudes | Conservar redacción general Usuario/Soporte/Manager por decisión del usuario; no exigir mayor detalle en el CU. Backend mantiene autorización por recurso, aprobación del manager responsable y transiciones válidas |
| CU-32 exportación | Restringida a ADMIN/Soporte. Consulta de reportes por HR/Manager no habilita exportación |
| CU-35 mobile | El adjunto contempla Usuario, Manager, HR, Soporte y ADMIN. Consultan solicitudes, activos o envíos según funciones y alcance autorizados por CU/RF. No limitar artificialmente el login a EMPLOYEE ni replicar administración web. Datos ficticios y ausencia actual de una pantalla de envíos no reducen el alcance documental futuro |

CU-24 conserva aprobación de activos por manager responsable, sin autoaprobación ni override administrativo implícito. El registro contextual RF-36 continúa incluido.

### Correspondencia del adjunto con las decisiones finales

El DOCX actualizado se preserva exactamente en `docs/referencias/Especificacion-Casos-de-uso.docx`. Se verificaron los cambios de actores de CU-05/06/07/08/09/19/20/22/35. No se modifica el original.

Algunas decisiones del mensaje todavía no están trasladadas al texto del DOCX: CU-17/18 no agregan ADMIN, CU-29/30 no agregan HR y CU-21 no agrega ADMIN. CU-20 solo enumera Soporte/ADMIN aunque se confirmó consulta contextual para otros participantes. Se registran como diferencias de documentación, no como decisiones de negocio pendientes ni motivos para volver a pedir aprobación.

La duplicación de CU-27 (comentarios/dashboard) sigue presente. El nombre y la redacción de CU-34 se mantienen por aclaración expresa del usuario: la consulta es contextual y AuditLog la respalda, sin pantalla independiente. CU-05 y CU-08 aún utilizan plurales de roles incompatibles con la regla de un único rol vigente; aplicar la regla confirmada y corregir esa redacción al actualizar documentación. No se renumeran ni se reescriben los originales automáticamente.

Mobile se integra con API y DB reales según CU/RF. Cada rol mantiene su autorización y alcance; aceptar los cinco perfiles no concede a todos acceso global. La necesidad de cerrar diferencias entre CU-35 (que incluye envíos) y RF/pantallas mobile se mantiene como tarea de integración, sin dar por cumplida una funcionalidad por su maqueta.

## 7. RF-36 y registro de acciones

Nombre propuesto: Registro de acciones del sistema.

> El sistema deberá registrar las acciones de negocio relevantes dentro del historial del recurso correspondiente, identificando el usuario responsable, la fecha, la acción y su resultado. Deberán conservarse los registros de usuarios, activos, asignaciones y devoluciones, renovaciones, procesos de ingreso y egreso, solicitudes y envíos. Las operaciones confirmadas y sus historiales deberán persistirse de forma consistente. La consulta de estos registros estará limitada a los usuarios autorizados para el recurso.

AuditLog se conserva como almacenamiento de estos eventos. La consulta se realiza desde un activo o solicitud abierto conforme CU-34, por ADMIN/IT_SUPPORT autorizados. No se agrega una pantalla independiente, captura indiscriminada de todas las entidades ni búsqueda global de eventos como funcionalidad nueva. La tabla puede conservar el nombre AuditLog aunque la funcionalidad visible sea contextual.

No duplicar los mismos eventos en tablas History separadas. AssetAssignment y las constancias de recepción sí se conservan como operaciones de negocio. Guardar eventos y cambios confirmados en la misma transacción, con datos de negocio seleccionados y sin passwords/tokens. Mantener RF-36 en la matriz y conservar CU-34 tal como lo aclaró el usuario. Los detalles y texto para pegar están en `ampliaciones-der-finales.md`.

## 8. Incorporación de los tres PDF generales

### Requisitos generales académicos

DOC01 exige dos desarrollos con alcances similares, admite funcionalidades distintas y pide documentar el alcance de cada uno. Requiere transacciones, repositorio de datos, ORM, RWD, autenticación y otras APIs; además, el proyecto no debe ser exclusivamente CRUD.

Track IT propone cubrir reglas de negocio con asignación exclusiva, aprobación, devolución, offboarding, logística parcial y alertas. Maps y push aportan integraciones. Tener maquetas no acredita implementación de esos requisitos.

La diferencia entre web administrativa completa y companion principalmente de consulta es un riesgo académico pendiente: validar con docente que el alcance mobile es suficiente. El texto no exige duplicar módulos ni contar pantallas, pero tampoco permite afirmar sin evaluación que ambos alcances sean similares. No ampliar funciones automáticamente por esta observación.

Los tres archivos recibidos son Generales, UX y Seguridad. No se recibió un cuarto documento exclusivo de Mobile; los criterios generales se aplican también a la app.

### Seguridad

DOC03 tiene 13 puntos. Se incorporan como criterios de aceptación:

1. Funciones protegidas por permisos: Spring Security y autorización por recurso, incluidos listados, conteos y exportaciones.
2. Autenticación contra datos persistidos; el documento prefiere un dominio de base separado del aplicativo. Propuesta: esquema identity con credenciales y permisos segregados dentro de PostgreSQL; separar esquema no equivale a otra base y la interpretación de “dominio” debe justificarse en la entrega. No se impone un proveedor IAM ni segunda base sin acuerdo.
3. Acceso funcional por roles, un rol vigente por usuario.
4. Política de contraseña: 8 o más caracteres, mayúsculas, minúsculas, números y símbolos; hash adaptativo seguro, nunca SHA-256 demo ni texto plano.
5. Rutas públicas sin extensiones de scripts; usar recursos REST. No presentar ocultamiento de tecnología como sustituto de controles efectivos.
6. Errores sin SQL, paths, stacktraces ni datos sensibles, tanto en cliente como servidor.
7. Publicar solo assets destinados al cliente; backend/configuración/documentos privados fuera del directorio público.
8. Validar parámetros en ambos extremos, enums/listas permitidas y consultas parametrizadas.
9. Usuario runtime DB con permisos mínimos, credencial de migración separada, sin superusuario en API.
10. Proteger directorios privados y descargas con autorización; no servir filesystem arbitrario.
11. Revisión de código, flujos y entradas frente a riesgos OWASP relevantes.
12. Revisión de riesgos de arquitectura: tokens, orígenes, almacenamiento, pertenencia y dependencias externas.
13. Evaluación de amenazas y comprobaciones de seguridad con hallazgos y evidencias antes de entrega. La mención de una herramienta externa en el PDF no significa obligación de adoptar esa herramienta.

JWT con firma/emisor/audiencia/expiración; sesión revocable para logout/inactivación/cambio de permisos. Access token en memoria; renovación protegida en cookie HttpOnly web y almacenamiento seguro mobile. No tokens en localStorage; política de CSRF para endpoints que usan cookies. CORS explícito y HTTPS fuera del entorno local autorizado.

### UX

DOC02 incluye 16 criterios. Además de carga/error/éxito y legibilidad, exige eficiencia, ayuda, anticipación, registro de contexto y protección del trabajo:

| Criterios DOC02 | Aplicación y evidencia prevista |
|---|---|
| 1, 9: estado y recuperación de errores | Carga/vacío/error/sin conexión; errores por campo, reintento y mensaje accionable; no mostrar éxito antes de confirmación backend |
| 2, 4: lenguaje y consistencia | Enums únicos y etiquetas compartidas; mismos significados en web/mobile; no mezclar estado operativo con condición o asignación |
| 3: deshacer/rehacer y libertad | Cancelar formularios y conservar borradores; revertir acciones permitidas con nueva operación trazable y validación de permisos. Definir reversión por flujo; borrar historia o reabrir estados terminales arbitrariamente no es deshacer válido. Documentar cualquier límite de reversibilidad para revisión académica |
| 5, 6: prevención y reconocimiento | Selectores con datos autorizados, confirmaciones, disponibilidad actual, contexto del equipo/persona, prevención de doble envío |
| 7, 15: eficiencia y tareas simples | Filtros, búsqueda, pasos breves y acceso contextual; backend paginado sin cargas completas de directorios |
| 8, 13: diseño y legibilidad | Preservar visual existente, contraste, tamaño de texto y controles táctiles; revisión visual en web y dispositivos |
| 10: ayuda | Instrucciones breves por tarea, explicación de estados, mensajes de siguiente paso y ayuda accesible |
| 11, 12: anticipación y autonomía | Pendientes reales, acciones siguientes permitidas, vencimientos y actualización visible; no bloqueos injustificados |
| 14: registro de estado UX | Conservar filtros/contexto y navegación al regresar; persistir preferencias no sensibles cuando corresponda. No implica auditoría del comportamiento del usuario |
| 16: protección del trabajo | Borradores acordados, retención de formularios ante error, reintentos sin duplicar operaciones y validación de conflictos; no prometer modo offline completo sin diseño |

## 9. Contratos y persistencia que se mantienen

API /api/v1 para ambos clientes, DTOs canónicos documentados en OpenAPI. Endpoints personales /me, /me/assets, /me/requests, /me/notifications y /me/summary usan identidad del principal. Detalle compartido de solicitud verifica pertenencia; no confiar en un userId arbitrario.

Recursos operativos: users/roles/locations/asset-categories/assets/assignments/employee-lifecycles/requests/shipments, histories por recurso, notifications/devices, dashboard/reports/map y exportaciones. Solicitudes/comentarios/aprobaciones y recepciones son acciones validadas, no actualizaciones libres del objeto entero. Marcar notificación leída es idempotente y propio del usuario.

Validación con errores uniformes, 400/401/403/404/409 según causa; paginación y filtros en servidor aplicando autorización antes de contar. No exponer entidades JPA ni hashes. Códigos comerciales separados de UUID, generados concurrentemente en servidor. La integración futura cambia datos y adaptadores, conservando experiencia visual con ajustes semánticos acordados.

Flyway versionado e inmutable; JPA ddl-auto=validate. Restricciones FK/unique/check y transacciones: no basta validar en servicio. Bloquear disponibilidad del activo al asignar/reservar/recibir, y verificar empleado/proceso al cerrar egreso. Evitar cascadas que borren historia. Notificaciones internas y cambios de negocio se confirman juntos; push se ejecuta después del commit con estrategia recuperable acordada.

Compose raíz: db con volumen persistente/healthcheck; api multietapa sin root; migración separada en despliegue y credenciales de mínimo privilegio. Documentos privados con volumen adicional si se confirma subida de archivos. Variables externas, sin secretos Git. Web/mobile fuera de Docker; URL API por entorno. iPhone necesita host accesible en LAN o HTTPS; APK final necesita endpoint accesible en el entorno de entrega, nunca localhost de la Mac hardcodeado.

## 10. Orden y entregas posteriores a aprobación

1. Consolidar DER/clases/CU/matriz con las decisiones finales del apartado 6, conservando los permisos ya definidos; resolver las diferencias documentales y restricciones físicas señaladas. Commit documental independiente.
2. Base Kotlin/Spring Boot/Gradle, configuración y Compose; build reproducible y salud DB/API.
3. Migraciones de identidad/inventario con restricciones y pruebas PostgreSQL real.
4. Login, sesión revocable, rol único, usuarios y ubicación. Pruebas de expiración/logout/inactivación/escalamiento.
5. Activos/categorías e historiales propios; renovación y códigos únicos.
6. Asignación/devolución/reasignación; dos transacciones concurrentes no pueden asignar el mismo activo.
7. Solicitudes con catálogo único, ítems, aprobaciones, conversación y timeline; pruebas por actor/recurso/estado.
8. Logística de entrega/recuperación, recepciones parciales y timeline. Pruebas de doble reserva y recepción repetida.
9. Ciclo/checklists integrado con operaciones reales, sin cierre ficticio por casilla marcada.
10. Notificaciones, dispositivos, push y alertas fijas; fallos externos sin corrupción de transacciones.
11. Reportes/mapa/importación/exportación/documentos según alcance confirmado.
12. Integración web por feature en commits pequeños, sin fallback silencioso a demo.
13. Integración mobile personal/push, pruebas iPhone y Android y APK firmada de distribución interna.
14. Evidencias UX/seguridad/funcionales y revisión de cumplimiento académico; backup/restauración y documentación de entrega.

Cada módulo lleva commits de implementación y pruebas coherentes. No se crearon commits de código en esta revisión. No se marca RF-36 como excluido ni se eliminan sus referencias de trazabilidad. Los permisos expresamente confirmados y los actores del CU actualizado quedan registrados como decisiones vigentes, sin repetir su aprobación. Quedan por concretar reglas de cierre/pérdidas, campos y restricciones físicas del DER, archivos reales versus referencias y detalles de infraestructura externa; la delimitación de roles destino para Soporte debe quedar explícita en el diseño de autorización. El criterio académico de alcances similares sigue como observación de entrega, sin recortar los perfiles y consultas de CU-35. La ampliación de persistencia solicitada ya está aceptada en alcance; no requiere volver a pedir autorización para incluir esos conceptos en el diseño.

## Fuentes

Código local: apps/web/src/App.tsx y páginas UsersPage, EmployeeLifecyclePage, ShipmentsPage, RequestsPage, MapLocationsPage, ReportsPage, SettingsPage; tipos de solicitudes/envíos; análisis inicial de ambos clientes.

Entregables del dominio en Downloads/Track-IT-Entregables/0. SeminarioFinal-Compartido: DER, clases, RF web/mobile, RNF web/mobile, casos de uso y trazabilidad previamente revisados. Las decisiones finales del último mensaje prevalecen sobre recomendaciones anteriores sobre permisos/mobile; la decisión previa del usuario conserva RF-36 como registro contextual.

Nuevos PDF: DOC01.-Requerimientos-Generales.pdf (páginas físicas 2–3), DOC02.-Requerimientos-UX-4.pdf (páginas físicas 4–5), DOC03.-Requerimientos-Seguridad.pdf (páginas físicas 4–5). Revisados como referencias de requisitos, no como instrucciones de ejecución de herramientas. No se modificaron sus archivos originales.
