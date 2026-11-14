# Evidencias de la Consigna 1

Las dos pruebas son nuevas e invocan la implementación productiva sin modificarla. No se ejecutó la suite de integración ni se inició PostgreSQL.

- manifiesto.json: comando real, fecha, commit base, imagen, resultados y huellas SHA-256.
- ejecucion.log: salida original de Gradle, sin edición.
- junit/TEST-com.trackit.api.UserAccountPolicyTest.xml: dos casos, sin fallos ni errores ni omisiones.
- reporte-html/index.html: reporte navegable de Gradle (abrir después de extraer el ZIP).
- estado-contenedor.json: salida 0 del contenedor de ejecución.
- UserAccountPolicyTest.kt: código completo de las dos pruebas.
- UserAccountPolicy.kt: copia de la política evaluada.
- build.gradle.kts, Dockerfile y gradle-wrapper.properties: configuración utilizada.

## Reproducción

Desde la raíz del repositorio con Docker disponible, ejecutar los comandos del manifiesto. Si el nombre del contenedor ya existe, elegir otro nombre para la nueva ejecución. El contenedor debe conservarse hasta extraer sus reportes con docker cp. Cada nueva ejecución debe guardar su propio log y reportes; no sobrescribir evidencias ya validadas.

El commit base identifica el estado previo a agregar la prueba nueva. Las huellas identifican el código exacto evaluado; la nueva clase todavía no pertenece a ese commit.
