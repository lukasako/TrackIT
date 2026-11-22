package com.trackit.api.lifecycle

internal data class TaskDefinition(val code: String, val title: String, val description: String, val required: Boolean)

internal fun lifecycleTaskDefaults(type: LifecycleType): List<TaskDefinition> = when (type) {
    LifecycleType.ONBOARDING -> listOf(
        TaskDefinition("account", "Validar datos del usuario", "Confirmar datos personales, área, puesto y responsable directo.", true),
        TaskDefinition("access", "Coordinar accesos", "Verificar que los accesos necesarios estén solicitados y documentados.", true),
        TaskDefinition("equipment", "Preparar equipamiento", "Confirmar disponibilidad y estado de los activos requeridos.", true),
        TaskDefinition("delivery", "Registrar entrega de activos", "Registrar la asignación de equipos desde el módulo de Asignaciones.", false),
        TaskDefinition("orientation", "Completar bienvenida y políticas", "Informar procedimientos internos y pautas de uso de activos.", false)
    )
    LifecycleType.OFFBOARDING -> listOf(
        TaskDefinition("date", "Confirmar fecha de egreso", "Validar la fecha efectiva de salida con el responsable correspondiente.", true),
        TaskDefinition("assets", "Recuperar activos asignados", "Registrar la devolución de los activos o documentar las pérdidas con confirmación de ADMIN/Soporte.", true),
        TaskDefinition("access", "Coordinar revocación de accesos", "Confirmar la baja de cuentas y permisos en los sistemas corporativos.", true),
        TaskDefinition("documentation", "Cerrar documentación", "Registrar la recepción de elementos y documentación pendiente.", false),
        TaskDefinition("confirmation", "Validar cierre con RR. HH.", "Confirmar que las tareas administrativas quedaron completadas.", true)
    )
}
