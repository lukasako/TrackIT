# Reproducción de la Consigna 4

Todas las ejecuciones utilizan únicamente datos sintéticos en proyectos Docker descartables. No usar las bases de desarrollo ni de producción.

## Herramientas

- detekt CLI 2.0.0-alpha.6, distribución oficial ZIP. Se ejecutó en modo light, sin resolución de tipos, con reglas predeterminadas y compatibilidad de lenguaje 2.3. No se excluyeron reglas ni se creó un baseline de supresiones.
- Grafana k6 1.6.1 en Docker. `carga.js` ejecuta tres consultas de asignaciones autenticadas durante 30 segundos con diez usuarios virtuales. Hay una pausa de 0,2 segundos por iteración. Cada consulta valida HTTP 200 y veinte movimientos. La autenticación en setup se cuenta aparte. No hay umbrales RNF previamente definidos.
- PostgreSQL 17.11. `medir_postgres.py` realiza seis EXPLAIN ANALYZE por consulta, descarta el primero como calentamiento y conserva cinco para calcular la mediana. Las consultas son equivalentes a los accesos del servicio y repositorio, sin los JOIN para componer DTO de Hibernate. No se afirma que sean el SQL completo emitido por la API.

## Código evaluado

El commit de referencia está en `../evidencias/commit-base.txt`. La imagen anterior quedó etiquetada `trackit-tp4-api:antes`. La candidata se construyó desde el árbol de trabajo con la migración V15 y las importaciones explícitas del controlador. El parche y las huellas SHA-256 se conservan con las evidencias.

## Preparación del entorno candidato

Desde la raíz del repositorio:

```sh
docker compose -p trackit-tp4 -f compose.test.yaml -f docs/testing/consigna-04/herramientas/compose.medicion.yaml up -d --build --wait
```

La base se crea con esquema vacío y credenciales exclusivas de prueba. Antes de ejecutar `semilla.sql` se debe crear la cuenta inicial mediante el perfil bootstrap, con nombre TP4, apellido Sintetico, correo `tp4-admin@example.invalid` y contraseña exclusivamente sintética `TP4!Synthetic2026`. El log y el manifiesto conservan el comando de preparación. El SQL es de una sola carga sobre base vacía, no es idempotente.

```sh
docker compose -p trackit-tp4 -f compose.test.yaml -f docs/testing/consigna-04/herramientas/compose.medicion.yaml exec -T db-test psql -U postgres -d trackit -v ON_ERROR_STOP=1 < docs/testing/consigna-04/herramientas/semilla.sql
python3 docs/testing/consigna-04/herramientas/medir_postgres.py despues
```

## Referencia

Para reconstruir la referencia, usar el commit base en otro checkout y construir la imagen `trackit-tp4-api:antes` desde su Dockerfile, target runtime. Iniciar el proyecto `trackit-tp4-antes` con `compose.antes.yaml`, sin reconstruir la imagen. Ejecutar el mismo bootstrap y semilla. El entorno de referencia usa puerto loopback 18085 y el candidato 18084. No iniciar mediciones simultáneas ni compilaciones durante la carga.

## Carga

Se ejecuta `grafana/k6:1.6.1` conectado a la red del proyecto correspondiente, con `herramientas` montado en `/scripts` de solo lectura y la carpeta de evidencias de esa fase en `/results`. Primero se usa `run --duration 15s /scripts/carga.js`, que configura un único VU. Después se usa `run /scripts/carga.js`, que mantiene los diez VU y los treinta segundos definidos en el script.

El primer intento de carga quedó afectado por un salto de reloj de unos 110 segundos. Se conserva íntegro en `../evidencias/antes/intento-con-salto-de-reloj` y se excluye de la comparación. Las mediciones válidas están en los archivos `k6.json` y `k6.log` de cada fase.

## Capturas

El HTML de detekt es el informe nativo de la herramienta. Las vistas HTML de PostgreSQL y k6 se generaron desde los JSON originales con `visualizar_evidencias.py`. Las PNG son capturas completas de esas vistas en Chromium, sin retocar números ni reconstruir una consola. Los informes originales permiten auditar cada valor.

## Limpieza

Conservar primero los reportes. Para retirar los entornos descartables:

```sh
docker compose -p trackit-tp4 -f compose.test.yaml -f docs/testing/consigna-04/herramientas/compose.medicion.yaml down
docker compose -p trackit-tp4-antes -f compose.test.yaml -f docs/testing/consigna-04/herramientas/compose.antes.yaml down
```
