# Track IT

Plataforma web y móvil para centralizar la gestión de activos
tecnológicos corporativos y las operaciones de soporte IT,
orientada a pequeñas y medianas empresas.

## Stack tecnológico

### Aplicación web
- React
- TypeScript
- Vite
- Tailwind CSS

### Aplicación móvil
- React Native
- TypeScript

### Backend previsto
- Kotlin
- Spring Boot
- Spring Security
- JWT

### Persistencia prevista
- PostgreSQL
- Hibernate + JPA

## Estructura del repositorio

- `apps/web`: aplicación web responsive.
- `apps/mobile`: aplicación móvil.
- `apps/api`: API backend.
- `docs`: documentación y definición del proyecto.

## Ejecutar la aplicación web

Desde la raíz del repositorio:

```bash
cd apps/web
npm install
npm run dev
```

## Backend y PostgreSQL

La base de backend vive en `apps/api`, dentro del mismo repositorio Git. Para configuración, ejecución y pruebas consultar [README de la API](apps/api/README.md).

```sh
docker compose up --build -d --wait
```

Requiere configurar previamente `.env` desde `.env.example`. Web y mobile siguen ejecutándose fuera de Docker y todavía usan sus datos demostrativos.

## Diseño aprobado y seguimiento

El diseño del dominio se conserva en [DER Mermaid](docs/diseno-der-actualizado.mmd), [ampliaciones acordadas](docs/ampliaciones-der-finales.md) y [plan técnico](docs/plan-tecnico-backend-inicial.md). El estado verificable de implementación se registra en [avance del backend](docs/avance-backend.md).
