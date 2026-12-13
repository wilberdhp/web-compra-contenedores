# ARCHITECTURE — Plataforma B2B Andinex

**Versión:** 1.0 — Fase 1 · **Stack base:** Next.js (App Router) + TypeScript estricto + PostgreSQL + Prisma + Better Auth

---

## 1. Principios arquitectónicos

1. **Una sola aplicación modular** (sin microservicios). Next.js es frontend y backend: React Server Components (RSC) para vistas con datos, Server Actions para mutaciones de la propia UI, Route Handlers bajo `/api/v1` para contratos REST e integraciones.
2. **Lógica de negocio en servicios de dominio** (`modules/*/*.service.ts`), nunca en componentes ni en Server Actions. Las acciones y handlers son capas finas de validación + autorización + orquestación.
3. **Prisma exclusivamente en servidor.** Ningún import de Prisma en código cliente.
4. **Validación Zod en todo límite de entrada** (acciones, handlers, formularios, archivos, webhooks futuros).
5. **Autorización en cada operación protegida** por permisos (`lib/permissions.ts`), verificada en servicio, no solo ocultando botones.
6. **Aislamiento por empresa (tenant)** impuesto en repositorios/servicios: toda consulta del portal lleva `companyId` derivado de la sesión del servidor, jamás del cliente.
7. **Procesos pesados fuera del request:** cola Redis + BullMQ con worker independiente (PDF, correos, procesamiento de archivos, importaciones masivas).
8. **Trazabilidad:** auditoría y libros de historial (estados de pedidos, movimientos de stock, eventos de envío) escritos en la misma transacción que la operación.
9. **Snapshots para inmutabilidad comercial** en pedidos y cotizaciones aceptadas.

---

## 2. Vista por capas

```text
┌──────────────────────────────────────────────────────────────────┐
│ Cliente (browser)  Tailwind + shadcn/ui + RHF + TanStack Table   │
│ Estado global puntual con Zustand (carrito UI, preferencias UI)  │
└───────────────▲──────────────────────────────▲───────────────────┘
                │ RSC (fetch de datos)         │ Server Actions / fetch
┌───────────────┴──────────────────────────────┴───────────────────┐
│ Next.js App Router                                               │
│  (store)/(auth)/(customer)/admin  → RSC + layouts                │
│  Server Actions  → thin wrapper                                  │
│  /api/v1/**      → Route Handlers REST                           │
│  middleware.ts   → comprobación inicial de sesión/ruta (NO authz)│
├──────────────────────────────────────────────────────────────────┤
│ modules/<dominio>/                                               │
│   *.schemas.ts    Zod                                            │
│   *.permissions.ts matriz recurso.acción                          │
│   *.repository.ts acceso a datos (Prisma)                        │
│   *.service.ts    reglas de negocio + transacciones + auditoría  │
│   *.types.ts      tipos derivados                                 │
├──────────────────────────────────────────────────────────────────┤
│ lib/: prisma.ts · auth.ts (Better Auth) · permissions.ts ·       │
│       storage.ts (S3) · audit.ts · units.ts (kg/m³) · money.ts   │
└───────────────┬──────────────────────────────┬───────────────────┘
                │                              │
        PostgreSQL (Prisma)              Redis + BullMQ
                                        ┌─────┴─────┐
                                        │  Worker    │ PDF · email ·
                                        │ (proceso   │ archivos ·
                                        │  separado) │ importaciones
                                        └────────────┘
                                S3-compatible (R2/MinIO): archivos + metadatos en BD
```

- El middleware solo hace comprobación barata de cookie de sesión y redirección de rutas; **la autorización real ocurre en servidor** (servicio/handler).
- Las RSC consultan vía servicios (no llaman Prisma directo desde la página) para que las reglas se apliquen igual en RSC, Actions y handlers.

---

## 3. Organización del proyecto

Estructura (adapta la del prompt maestro, manteniendo separación por dominios):

```text
wholesale-platform/
├── prisma/            schema.prisma · migrations/ · seed.ts
├── public/
├── src/
│   ├── app/
│   │   ├── (store)/        page · catalog · categories · brands · products/[slug] · contact · help
│   │   ├── (auth)/         login · register · forgot-password
│   │   ├── (customer)/     layout con sidebar · dashboard · orders · quotations · containers · shipments · invoices · account
│   │   ├── admin/          layout propio · dashboard · products · categories · brands · suppliers · price-lists · customers · users · orders · quotations · purchases · inventory · warehouses · logistics · finance · documents · reports · settings · audit
│   │   └── api/v1/         Route Handlers (ver API_SPEC.md)
│   ├── modules/            auth · users · companies · products · suppliers · price-lists · carts · orders · quotations · containers · purchases · inventory · logistics · invoices · payments · expenses · documents · notifications · reports · settings · audit
│   ├── components/         ui/ (shadcn) · store/ · customer/ · admin/ · shared/
│   ├── lib/                prisma · auth · permissions · storage · audit · units · money · errors · rate-limit · validators
│   └── styles/
├── worker/             workers BullMQ (pdf · email · files)
├── tests/              unit (Vitest) · e2e (Playwright)
├── .env.example        documentado
├── Dockerfile · docker-compose.yml
└── package.json
```

Convención por módulo: `products.service.ts`, `products.repository.ts`, `products.schemas.ts`, `products.permissions.ts`, `products.types.ts`. Las UI consumen servicios; los servicios consumen repositorios; los repositorios consumen Prisma.

---

## 4. Autenticación y sesión (Better Auth)

- Better Auth con adaptador Prisma: modelos `User`, `Session`, `Account`, `Verification` alineados a su contrato; correo/contraseña con hashing moderno gestionado por la librería; sesiones persistidas en BD con expiración y revocación.
- Cookie `httpOnly`, `secure` en producción, `sameSite=lax`; protege CSRF en Server Actions y handlers.
- Flujos: registro (usuario+empresa en una transacción), verificación de correo, recuperación de contraseña, invitación de usuarios por parte del admin.
- Tras login: el contexto de sesión incluye `user`, `companyId` (si es cliente) y `roles[]`; se resuelve en un helper `requireContext()` usado por acciones/handlers/servicios.

## 5. Autorización (RBAC)

- Catálogo de permisos `recurso.acción` en BD (`Permission`), asignados a roles vía `RolePermission`; roles a usuarios vía `UserRole` (opcionalmente acotado a empresa para el rol Cliente).
- `lib/permissions.ts`: `can(ctx, 'orders.update')`, `requirePermission(ctx, code)` que lanza `AppError(403)`.
- La matriz completa vive en `BUSINESS_RULES.md §9` y en seed; el superadministrador tiene wildcard `*`.
- Puntos de verificación obligatorios: cada Server Action, cada Route Handler y cada servicio público. La UI solo refleja (oculta/muestra) lo que el backend ya garantiza.

## 6. Validación y errores

- Zod en el borde; parser estricto (coerce de números, enums, refinement de mínimos/múltiplos).
- Envelope único de respuesta para handlers: `{ data }` o `{ error: { code, message, details? } }`; `AppError` con códigos (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `BUSINESS_RULE`).
- Mensajes de validación en español, campo por campo, listos para React Hook Form (`zodResolver`).

## 7. Dinero, unidades y cálculos

- `lib/money.ts`: aritmética decimal (p. ej. `decimal.js`) redondeando con modo bancario; los montos viajan como strings en JSON (evita float en el cliente).
- `lib/units.ts`: normalización a m³/kg/cm; conversión `1 ft³ = 0.0283168 m³`; fórmula de ocupación y generación de advertencias (capacidad/payload).
- Todo cálculo comercial (carrito, contenedor, cotización, pedido, factura) ocurre **en el servidor** a partir de datos de BD; el cliente solo muestra.

## 8. Almacenamiento de archivos

- S3-compatible (Cloudflare R2 en producción, MinIO en desarrollo); `lib/storage.ts` con URLs prefirmadas para subida/descarga y claves `companyId/entity/uuid`.
- En BD solo metadatos (`Document`: clave, mime, tamaño, versión, propietario, accesos). Control de acceso: descarga vía handler que valida permisos y pertenencia a la empresa antes de emitir la URL firmada.

## 9. Procesos asíncronos (worker)

- Colas BullMQ: `pdf` (cotizaciones/facturas/packing list), `email` (SMTP/Resend), `notifications` (canal interno + futuros canales), `files` (validación/miniaturas), `imports` (carga masiva de catálogo).
- Idempotencia por `jobId` derivado de la operación; reintento exponencial; DLQ para revisión.
- El request HTTP solo encola y responde; la UI consulta el estado (documento notificado, etc.).

## 10. Caché y revalidación

- RSC con `unstable_cache`/`revalidateTag` por entidad (`products`, `categories`, `settings`); mutaciones invalidan tags relevantes.
- Dashboards con consultas agregadas SQL (Prisma `groupBy`/raw optimizado) y cache corto.

## 11. Rate limiting y seguridad operativa

- Rate limit en login, registro, contacto y endpoints de escritura sensibles (Redis token bucket).
- Cabeceras de seguridad, CORS restringido a orígenes propios, tamaños y tipos de archivo validados, secretos solo por entorno, logs sin PII sensible.

## 12. Despliegue

- `Dockerfile` multi-stage (build Next.js standalone → imagen mínima); `docker-compose.yml` local con `app`, `postgres`, `redis`, `worker`, `minio`.
- Migraciones aplicadas por job de despliegue (`prisma migrate deploy`); seed solo en entornos no productivos.
- Variables documentadas en `.env.example`: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `REDIS_URL`, `S3_*` (endpoint, bucket, keys), `SMTP_*`/`RESEND_API_KEY`, `APP_CURRENCY_BASE`, `RATE_LIMIT_*`, `STORAGE_*`, `WORKER_CONCURRENCY`.
