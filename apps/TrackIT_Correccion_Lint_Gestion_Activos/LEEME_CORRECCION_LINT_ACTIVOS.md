# Track IT — Corrección de errores y advertencias en Gestión de activos

Este parche actualiza tres archivos del módulo ya instalado.

## Aplicación

1. Descomprimí el ZIP en la raíz del repositorio Track IT.
2. Permití reemplazar los tres archivos indicados si el sistema lo solicita.
3. Desde `apps/web`, ejecutá:

```bash
npm run build
npm run lint
```

## Cambios

- `AssetDetailsModal.tsx`: se elimina el import no utilizado `ASSET_STATUS_LABELS`.
- `AssetsPage.tsx`: se elimina la función `formatDate` no utilizada. Se añade una `key` al formulario para que, al cambiar de activo, React monte el formulario con los datos iniciales correctos.
- `AssetFormModal.tsx`: el estado inicial del formulario se deriva de la prop `asset` en el inicializador de `useState`. Se elimina el efecto que llamaba a `setState` sincrónicamente y generaba la advertencia de React.

El parche no cambia las reglas funcionales del módulo ni conecta el frontend al backend.
