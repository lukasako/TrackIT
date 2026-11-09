# Track IT — Indicaciones finales para ampliar el DER

Estado: especificación documental para incorporar al DER y al diagrama de clases. No es una migración ejecutada. SUBMITTED y UNIQUE(UserRole.user_id) se registran como corregidos según confirmación del usuario; las copias de referencia anteriores no se presentan como nuevas versiones de esos archivos.

## 1. Conservar AuditLog para CU-34

Se conserva la tabla AuditLog como almacenamiento de eventos de negocio. Se elimina únicamente la pantalla/módulo independiente de auditoría. CU-34 se mantiene con su nombre y redacción: ADMIN/IT_SUPPORT consultan los eventos desde el activo o solicitud abiertos, sin modificar ni borrar historia.

No crear además AssetHistory, UserHistory, LifecycleHistory, RequestStatusHistory o ShipmentStatusHistory para guardar los mismos eventos. Esta definición reemplaza la propuesta anterior de separar esas tablas. AssetAssignment y las constancias de recepción siguen existiendo: representan operaciones de negocio y no son duplicados del registro de eventos.

En la entidad AuditLog existente conservar:

| Campo | Tipo | Regla |
|---|---|---|
| id | UUID | PK, NOT NULL |
| user_id | UUID | FK User.id, NOT NULL; actor responsable, no destinatario |
| entity_type | string | NOT NULL; USER, ASSET, ASSET_CATEGORY, REQUEST, SHIPMENT, EMPLOYEE_LIFECYCLE |
| entity_id | UUID | NOT NULL; identificador del recurso cuyo historial se consulta |
| action | string | NOT NULL; código de acción de negocio |
| old_value | string | nullable; valores anteriores pertinentes, JSON controlado si hay varios |
| new_value | string | nullable; valores nuevos pertinentes, JSON controlado si hay varios |
| created_at | timestamp | NOT NULL; instante de servidor, UTC |

Agregar en AuditLog:

```text
result: string NOT NULL
  Resultado de la operación confirmada; por ejemplo SUCCESS.
description: string NULL
  Explicación breve del evento para la consulta contextual.
```

Un ejemplo de asignación: entity_type=ASSET, entity_id=id del activo, user_id=id del operador, action=ASSET_ASSIGNED, result=SUCCESS, new_value con assignmentId y recipientUserId, description breve. El nombre del recurso puede recuperarse del recurso abierto, pero no deben perderse los datos históricos significativos de la acción.

Otros ejemplos: ASSET_RETURNED, ASSET_STATUS_CHANGED, ASSET_CONDITION_CHANGED, ASSET_RENEWAL_DATE_CHANGED, USER_ROLE_CHANGED, REQUEST_STATUS_CHANGED, REQUEST_APPROVED, REQUEST_COMMENT_ADDED, SHIPMENT_STATUS_CHANGED, SHIPMENT_ITEM_RECEIVED, LIFECYCLE_TASK_COMPLETED. Al completar una tarea, el recurso principal es EMPLOYEE_LIFECYCLE y el detalle contiene taskId: así el historial del proceso incluye sus tareas.

Reglas para anotar junto al DER:

- Índice por (entity_type, entity_id, created_at, id), para ordenar cronológicamente y desempatar por id. No imponer unicidad por timestamp.
- entity_id es una referencia polimórfica: no es una FK SQL a varias tablas. El backend valida existencia, tipo y pertenencia al escribir; autoriza el recurso antes de consultar. Si se decide exigir FK física por cada recurso, será necesario reemplazar esa referencia por relaciones explícitas; no dibujar una FK ficticia universal.
- No registrar passwords, hashes de passwords, JWT, refresh tokens ni snapshots completos de usuarios en old_value/new_value. Solo campos de negocio necesarios para la trazabilidad.
- El evento de éxito y el cambio de negocio se guardan en la misma transacción. Si falla, no queda un SUCCESS ficticio. Errores rechazados no requieren agregarse a este historial para cumplir CU-34.
- API runtime puede insertar/consultar eventos, sin operaciones ordinarias para modificarlos o borrarlos. No borrar recursos históricos mediante cascadas.
- Comentarios en RequestComment siguen siendo conversación; por sí solos no reemplazan eventos estructurados.
- Consultas iniciales por recurso, por ejemplo GET /assets/{id}/history y GET /requests/{id}/history, con permiso ADMIN/IT_SUPPORT y validación del recurso conforme CU-34. No exponer una consola o endpoint de búsqueda global por defecto.

## 2. Checklists de incorporación y egreso

Agregar estas cinco entidades nuevas al DER. El bloque es Mermaid: si el diagrama fuente usa erDiagram, copiar el contenido dentro de ese bloque existente sin repetir la primera línea erDiagram. No redeclarar las entidades User, AssetCategory, AssetAssignment o Shipment: aquí se referencian las existentes.

```mermaid
erDiagram
    EmployeeLifecycle {
        UUID id PK
        UUID user_id FK "NOT NULL -> User.id"
        string type "NOT NULL: ONBOARDING, OFFBOARDING"
        string status "NOT NULL: IN_PROGRESS, COMPLETED, CANCELLED"
        date start_date "NOT NULL"
        date target_date "NOT NULL"
        string notes "nullable"
        UUID created_by_user_id FK "NOT NULL -> User.id"
        timestamp created_at "NOT NULL"
        timestamp updated_at "NOT NULL"
        timestamp completed_at "nullable"
    }
    LifecycleTask {
        UUID id PK
        UUID lifecycle_id FK "NOT NULL -> EmployeeLifecycle.id"
        string code "NOT NULL"
        string title "NOT NULL"
        string description "nullable"
        boolean required "NOT NULL"
        boolean completed "NOT NULL, default false"
        int position "NOT NULL"
        UUID completed_by_user_id FK "nullable -> User.id"
        timestamp completed_at "nullable"
    }
    LifecycleAssetRequirement {
        UUID id PK
        UUID lifecycle_id FK "NOT NULL -> EmployeeLifecycle.id"
        UUID category_id FK "NOT NULL -> AssetCategory.id"
        int quantity "NOT NULL, mayor que cero"
        string description "nullable"
    }
    LifecycleAssignment {
        UUID id PK
        UUID lifecycle_id FK "NOT NULL -> EmployeeLifecycle.id"
        UUID assignment_id FK "NOT NULL -> AssetAssignment.id"
    }
    LifecycleShipment {
        UUID id PK
        UUID lifecycle_id FK "NOT NULL -> EmployeeLifecycle.id"
        UUID shipment_id FK "NOT NULL -> Shipment.id"
    }
    User ||--o{ EmployeeLifecycle : employee
    User ||--o{ EmployeeLifecycle : started_by
    EmployeeLifecycle ||--o{ LifecycleTask : contains
    User o|--o{ LifecycleTask : completed_by
    EmployeeLifecycle ||--o{ LifecycleAssetRequirement : requires
    AssetCategory ||--o{ LifecycleAssetRequirement : category
    EmployeeLifecycle ||--o{ LifecycleAssignment : links
    AssetAssignment ||--o{ LifecycleAssignment : assignment
    EmployeeLifecycle ||--o{ LifecycleShipment : links
    Shipment ||--o{ LifecycleShipment : shipment
```

Agregar las siguientes restricciones como notas del diagrama:

```text
LifecycleTask: UNIQUE(lifecycle_id, code).
LifecycleAssignment: UNIQUE(lifecycle_id, assignment_id).
LifecycleShipment: UNIQUE(lifecycle_id, shipment_id).
LifecycleAssetRequirement: CHECK(quantity > 0).
LifecycleTask: CHECK(position >= 0).
EmployeeLifecycle: CHECK(target_date >= start_date).
LifecycleTask: completed=false implica completed_at y completed_by_user_id NULL;
               completed=true implica ambos NOT NULL.
EmployeeLifecycle: status=COMPLETED implica completed_at NOT NULL;
                   los otros estados implican completed_at NULL.
```

Las tareas se copian al proceso al crearlo; no se necesita una administración configurable de plantillas para el MVP. Al desmarcar una tarea se limpia su estado de finalización, pero AuditLog conserva quién la completó y quién la reabrió. El servicio verifica que las asignaciones y envíos vinculados correspondan al empleado del proceso.

Cerrar offboarding exige verificar activos reales pendientes, no solo checkboxes. Un activo perdido no debe registrarse como físicamente devuelto: el tratamiento de excepciones debe respetar la regla de egreso que se acuerde. No se agrega una regla de unicidad de proceso abierto por empleado sin respaldo funcional.

## 3. Renovaciones

En la entidad Asset existente agregar:

```text
renewal_date: date NULL
  Fecha prevista de próxima renovación del activo.
```

La fecha es nullable para activos sin renovación programada. No agregar un campo maintenance ni reinterpretar INACTIVE como mantenimiento.

Cada alta/cambio/eliminación de esta fecha genera un evento ASSET_RENEWAL_DATE_CHANGED en AuditLog, con fecha anterior/nueva y actor. Una renovación física conserva el activo anterior: se registra su devolución/cierre correspondiente y una nueva asignación del equipo reemplazante. No sobrescribir el id o serie del activo anterior para simular reemplazo.

Para alertas, documentar después el número de días de anticipación como política fija del MVP; no agregar una pantalla de reglas configurables.

## 4. Asignaciones y devoluciones

En AssetAssignment existente agregar:

```text
assigned_condition: enum NOT NULL [NEW, GOOD, FAIR, POOR]
returned_condition: enum NULL [NEW, GOOD, FAIR, POOR]
returned_by_user_id: UUID NULL FK -> User.id
return_comments: string NULL
```

Conservar comments como observación de entrega y returned_at como cierre de la asignación. No es necesario agregar status persistido: ACTIVE se deriva de returned_at NULL y RETURNED del caso contrario.

Notas del DER:

```text
UNIQUE parcial de AssetAssignment(asset_id) WHERE returned_at IS NULL.
CHECK(returned_at IS NULL OR returned_at >= assigned_at).
Asignación abierta: returned_condition, returned_by_user_id y return_comments NULL.
Asignación devuelta: returned_condition y returned_by_user_id NOT NULL;
                    return_comments puede ser NULL.
```

Este bloque corresponde a devolución física normal. Las excepciones de pérdida no deben fabricar recepción ni condición de devolución. AuditLog registra las acciones, mientras AssetAssignment conserva la relación histórica empleado/activo y sus fechas.

## 5. Recepciones y entregas parciales

En Shipment.status reemplazar el catálogo por:

```text
PENDING, APPROVED, PREPARING, IN_TRANSIT,
PARTIALLY_DELIVERED, DELIVERED, CANCELLED
```

En Shipment agregar:

```text
direction: enum NOT NULL [OUTBOUND, RETURN]
  OUTBOUND: entrega de activos al empleado.
  RETURN: recuperación de activos del empleado.
```

delivery_method y purpose ya acordados se conservan. El destinatario/usuario involucrado no se usa para inferir silenciosamente la dirección de la operación.

Agregar dos entidades. El bloque de relaciones usa ShipmentAsset existente, que sigue representando los activos incluidos en el envío:

```mermaid
erDiagram
    ShipmentReceipt {
        UUID id PK
        UUID shipment_id FK "NOT NULL -> Shipment.id"
        timestamp received_at "NOT NULL"
        UUID recorded_by_user_id FK "NOT NULL -> User.id"
        string notes "nullable"
    }
    ShipmentReceiptItem {
        UUID id PK
        UUID receipt_id FK "NOT NULL -> ShipmentReceipt.id"
        UUID shipment_id FK "NOT NULL -> Shipment.id, validacion compuesta"
        UUID shipment_asset_id FK "NOT NULL -> ShipmentAsset.id"
        string condition "NOT NULL: NEW, GOOD, FAIR, POOR"
        string notes "nullable"
    }
    Shipment ||--o{ ShipmentReceipt : receipts
    User ||--o{ ShipmentReceipt : recorded_by
    ShipmentReceipt ||--|{ ShipmentReceiptItem : received_items
    ShipmentAsset ||--o| ShipmentReceiptItem : received_once
    Shipment ||--o{ ShipmentReceiptItem : same_shipment
```

Una constancia tiene uno o más ítems. Un ShipmentAsset es un activo individual serializado, no una cantidad de unidades; por eso puede recibirse solo una vez dentro de ese envío. El mismo activo podrá participar en otro envío posterior mediante un ShipmentAsset diferente.

Notas de integridad para agregar al DER:

```text
ShipmentAsset: UNIQUE(shipment_id, asset_id).
ShipmentReceiptItem: UNIQUE(shipment_asset_id).
ShipmentReceipt: UNIQUE(id, shipment_id).
ShipmentAsset: UNIQUE(id, shipment_id).
ShipmentReceiptItem: FK(receipt_id, shipment_id)
    -> ShipmentReceipt(id, shipment_id).
ShipmentReceiptItem: FK(shipment_asset_id, shipment_id)
    -> ShipmentAsset(id, shipment_id).
```

Las FKs compuestas evitan recibir un activo del envío A en una constancia del envío B. Los campos redundantes shipment_id y sus restricciones son intencionales para asegurar esta pertenencia en PostgreSQL; dos FKs simples no alcanzan.

Reglas de servicio:

- Si se recibe una parte de los activos, estado PARTIALLY_DELIVERED y Shipment.delivered_at permanece NULL.
- Cuando se reciben todos, estado DELIVERED y delivered_at registra la recepción final.
- Por OFFICE_PICKUP se pasa desde PREPARING a parcial/entregado, sin IN_TRANSIT.
- Por SHIPMENT se recibe desde IN_TRANSIT o desde PARTIALLY_DELIVERED.
- RETURN valida que cada activo pertenezca a una asignación abierta del empleado; no lo rechaza por estar asignado. OUTBOUND valida disponibilidad y reserva logística.
- No cancelar una recepción física ya realizada como si nunca hubiera ocurrido. Una devolución posterior constituye una operación nueva.
- Crear constancia, ítems, cambios de estado y eventos AuditLog en una transacción. Las devoluciones físicas asociadas cierran solo las asignaciones de los activos efectivamente recuperados.
- AuditLog contiene las acciones; las constancias contienen qué se recibió y cuándo. No se reemplazan entre sí.

## 6. Dónde reflejar los cambios

1. DER: agregar los siete cuadros nuevos, campos en Asset/AssetAssignment/Shipment/AuditLog y notas de integridad anteriores. Conservar UserRole con UNIQUE(user_id), ya corregido por el usuario.
2. Diagrama de clases: agregar las mismas siete clases y relaciones, renewalDate, campos de devolución y ShipmentDirection; actualizar ShipmentStatus con PARTIALLY_DELIVERED. Mantener AuditLog como registro persistido de eventos, sin pantalla separada.
3. RF-15: incluir conservación de fechas anteriores/nuevas de renovación, además de asignación/devolución.
4. RF-17/18: indicar persistencia de procesos, tareas, responsables, fechas y vínculos con asignaciones/envíos; el cumplimiento no se acredita solo por completar manualmente casillas.
5. RF-20/22: incluir recepción por activo, varias constancias posibles y estado parcial hasta completar los ítems.
6. RF-36: mantener registro de acciones relevantes en AuditLog y consulta contextual autorizada, sin módulo independiente de auditoría.
7. CU-17/18/21/22: incorporar tareas persistentes y recepción parcial donde corresponda. No es necesario ampliar la redacción general de CU-26 por estos cambios.
8. CU-34: conservar el texto aprobado por el usuario; AuditLog respalda su consulta cronológica desde el recurso.
9. Matriz de trazabilidad: mantener RF-36 incluido y vincular las nuevas clases/tablas con sus RF y CU; no marcarlo excluido.

## 7. Texto para pegar en RF-36 o aclaración de arquitectura

> Las acciones de negocio relevantes se registrarán en AuditLog, identificando recurso, usuario responsable, acción, fecha y resultado. Los usuarios autorizados consultarán esos eventos desde el historial del recurso correspondiente, conforme a CU-34. No existirá una pantalla independiente de auditoría. Los registros históricos no podrán modificarse ni eliminarse mediante las operaciones ordinarias de la aplicación. No se almacenarán contraseñas, tokens ni otra información sensible de autenticación en los eventos.

Esta propuesta consolida las ampliaciones solicitadas. La existencia de una tabla AuditLog no implica activar auditoría automática de todas las entidades ni añadir una consola global. Los índices, CHECK y FKs compuestas se materializarán posteriormente en migraciones, una vez aprobado el diseño técnico.
