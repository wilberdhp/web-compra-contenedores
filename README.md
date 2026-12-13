# Andinex — Plataforma B2B de Comercio Mayorista, Abastecimiento e Importaciones

Aplicación web Full Stack (Next.js + TypeScript + PostgreSQL + Prisma + Better Auth) inspirada funcionalmente en el modelo de negocio mayorista/importador. Identidad y arquitectura originales.

## Stack

| Capa | Tecnología |
|---|---|
| Frontend + backend | Next.js (App Router) · React Server Components · Server Actions |
| Lenguaje | TypeScript (estricto) |
| Base de datos | PostgreSQL |
| ORM | Prisma |
| Autenticación | Better Auth |
| Estilos | Tailwind CSS |
| Validaciones | Zod |
| Tablas / gráficos | TanStack Table · Recharts |
| Procesos diferidos | Redis + BullMQ (worker independiente) |
| Archivos | S3-compatible (Cloudflare R2 / MinIO) |
| Pruebas | Vitest · Playwright |
| Runtime / despliegue | Bun · Docker |

## Ramas por fase

| Rama | Fase | Contenido |
|---|---|---|
| `main` | — | Descripción del proyecto |
| `fase-1-analisis-arquitectura` | Fase 1 | Análisis, arquitectura, modelo de datos, reglas de negocio, API, UI/UX, roadmap + prototipo navegable |
| `fase-2-infraestructura-autenticacion` | Fase 2 | Scaffold Next.js + TS estricto, Better Auth, RBAC, layouts de las 3 áreas, middleware, migración inicial, Docker |

## Ejecutar en local (Fase 2, con Bun)

```bash
bun install
cp .env.example .env            # ajusta DATABASE_URL y BETTER_AUTH_SECRET
docker compose up -d postgres   # PostgreSQL 16 local
bun run db:migrate              # prisma migrate deploy (migración inicial incluida)
bun run db:seed                 # roles, permisos, empresas y usuarios demo
bun run dev                     # http://localhost:3000
```

**Usuarios demo** (tras el seed): `admin@andinex.demo` (rol ADMIN) y `cliente@andinex.demo` (rol CUSTOMER en Comercial Andina), clave `Andinex#2026`.

Verificaciones: `bun run typecheck` · `bun run lint` · `bun run test` · `bun run build`. La app completa en producción: `docker compose up --build app` (perfil `full`).

**Criterios de aceptación cumplidos (Fase 2):** registro/login sobre PostgreSQL con Better Auth; RBAC con wildcard para SUPER_ADMIN y matriz por rol (tests); **403 real en servidor** para un usuario solo-CUSTOMER que accede a `/admin`; middleware con comprobación barata de cookie; layouts de las tres áreas con estados vacíos.

## Especificaciones (Fase 1)

- [`docs/PROJECT_SPEC.md`](docs/PROJECT_SPEC.md) — requisitos funcionales/no funcionales y MVP
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — arquitectura por capas y organización por módulos
- [`docs/DATABASE.md`](docs/DATABASE.md) — diseño de datos y reglas transaccionales
- [`prisma/schema.prisma`](prisma/schema.prisma) — modelo completo (64 modelos, 27 enums)
- [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) — reglas de negocio y matriz de permisos
- [`docs/API_SPEC.md`](docs/API_SPEC.md) — contratos REST v1
- [`docs/UI_UX_SPEC.md`](docs/UI_UX_SPEC.md) — sistema de diseño e inventario de pantallas
- [`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md) — plan por fases con criterios de aceptación
- [`docs/PROMPT_MAESTRO.md`](docs/PROMPT_MAESTRO.md) — prompt original del proyecto
- [`docs/prototipo.html`](docs/prototipo.html) — prototipo interactivo de referencia (HTML autocontenido)

## Licencia / alcance

Proyecto privado de demostración funcional. La referencia comercial (Riclar) se usó solo como inspiración funcional; no se copió marca, contenido ni identidad visual.
