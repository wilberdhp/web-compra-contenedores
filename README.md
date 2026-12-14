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
| `fase-3-catalogo-comercial` | Fase 3 | CRUD de catálogo (productos/categorías/marcas/proveedores), unidades comerciales, listas de precios RN-C06, visibilidad RN-C08, catálogo público con filtros + fichas |
| `fase-4-portal-b2b` | Fase 4 | Registro de empresa (PENDING) + aprobación admin, aislamiento anti-IDOR con pruebas, perfil/contactos/direcciones, dashboard con KPIs reales, carrito persistente RN-K01…K04 |
| `fase-5-contenedores-comerciales` | Fase 5 | Constructor de contenedores comerciales RN-B01…B06 (métricas, advertencias, duplicado), conversiones idempotentes carrito/contenedor → cotización/pedido (RN-K04, migración 0003 con IdempotencyRecord), cotizaciones y pedidos del portal con snapshot e historial |
| `fase-6-pedidos-cotizaciones` | Fase 6 | Máquina de estados de pedidos con tabla completa de transiciones y 409 en inválidas (RN-O01…O05, migración 0004 con PENDING_INFO), cotizaciones RN-Q01…Q05 con emisión de propuesta, aceptación con snapshot congelado e inmutabilidad probada, PDF por cola de trabajos con fallback en proceso (RN-Q03) y documentos con acceso controlado, notificaciones internas con preferencias y lectura |
| `fase-7-panel-administrativo` | Fase 7 | Dashboard con KPIs agregados reales, gestión de usuarios/permisos con guardas y matriz, configuración Settings JSON sin despliegue (§13), auditoría operativa RN-U03 con actor/antes/después cableada en empresas, pedidos, cotizaciones, precios y configuración |
| `fase-8-compras-inventario` | Fase 8 | Órdenes de compra desde pedidos confirmados o manual con ciclo DRAFT→SENT→CONFIRMED→PARTIAL/RECEIVED, recepción por línea con dañados (RN-P03), servicio de inventario como única ruta a Stock con transacción y bloqueo de fila (RN-I01/I02), reservas al confirmar/cancelar pedidos (RN-I04), almacenes/ubicaciones y libro mayor con filtros |
| `fase-9-logistica-finanzas` | Fase 9 | Contenedores físicos con sello/booking y consolidación multi-cliente (RN-L01), estados de envío configurables con validación de saltos y eventos (RN-L02/L03), planes de carga con advertencias (RN-L04), facturas con numeración anual y saldo transaccional (RN-F01), pagos manuales parciales con comprobante aislados tras `payments.service.ts` (RN-F02/F03), gastos por categoría (RN-F04) y centro documental con control de acceso (RN-D01…D03) |

## Ejecutar en local (con Bun)

```bash
bun install
cp .env.example .env            # ajusta DATABASE_URL y BETTER_AUTH_SECRET

# Opción A: PostgreSQL embebido (sin Docker, recomendado para probar rápido)
bun run db:dev                  # arranca Postgres embebido en :5432 (datos en .devdb/)

# Opción B: Docker
docker compose up -d postgres

bun run db:migrate              # prisma migrate deploy (migraciones 0001 + 0002 incluidas)
bun run db:seed                 # RBAC + empresas + 14 productos demo + listas de precios
bun run dev                     # http://localhost:3000
```

**Usuarios demo** (tras el seed): `admin@andinex.demo` (rol ADMIN), `cliente@andinex.demo` (CUSTOMER en Comercial Andina, aprobada, con Lista Andina −3 %) y `pendiente@andinex.demo` (CUSTOMER en Importadora del Valle, empresa **PENDING** para probar la aprobación), clave `Andinex#2026`.

Verificaciones: `bun run typecheck` · `bun run lint` · `bun run test` · `bun run build`. La app completa en producción: `docker compose up --build app` (perfil `full`).

**Criterios de aceptación cumplidos (Fase 2):** registro/login sobre PostgreSQL con Better Auth; RBAC con wildcard para SUPER_ADMIN y matriz por rol (tests); **403 real en servidor** para un usuario solo-CUSTOMER que accede a `/admin`; middleware con comprobación barata de cookie; layouts de las tres áreas con estados vacíos.

**Criterios de aceptación cumplidos (Fase 3):** CRUD completo de catálogo con borrado lógico (RN-C09); búsqueda FTS con índices GIN + filtros combinables con índices FK/precio (migración 0002); resolución de precio RN-C06 **verificada en servidor y en vivo** (lista CUSTOMER de Comercial Andina aplica −3 %: 9,80 → 9,51); visibilidad RN-C08 cambiante desde administración sin tocar código (anónimo ve «Precio a consultar»); snapshots intactos (los ítems históricos no se pierden al archivar productos); tabla de unidades comerciales con equivalencias, volumen y peso en la ficha.

**Criterios de aceptación cumplidos (Fase 4):** registro de usuario + empresa con datos fiscales que queda **PENDING** y se aprueba/rechaza desde `/admin/clientes` (permiso `companies.approve`, 403 real); **aislamiento por empresa verificado con pruebas** (`tests/isolation.test.ts`: usuario de la empresa A no accede a recursos de la B, roles internos sí); carrito **persistente en BD** que sobrevive la sesión (RN-K01, un carrito ACTIVE por usuario); mínimos RN-C04 y disponibilidad/moneda **validados en servidor campo a campo** (RN-K03, comprobado en vivo contra BD con `scripts/test-cart-live.ts`); totales/IVA/volumen/peso calculados en servidor (RN-K02); perfil de empresa con contactos y direcciones ABM + predeterminada (RF-15/16); dashboard del cliente con KPIs reales.

**Criterios de aceptación cumplidos (Fase 5):** constructor de contenedores comerciales con tipos de capacidad configurable (20FT/40FT/40HC según RN-B02), **ocupación calculada con la fórmula RN-B03 verificada contra el prototipo (±0,01 m³)** y probada con tests puros (`tests/container-metrics.test.ts`); advertencias **≥90 % / >100 % / peso > payload** (RN-B04) más el aviso permanente de que lo nominal no es garantía; métricas RN-B05 (volumen, capacidad, ocupado, restante, %, peso, valor); **duplicado con estado DRAFT** y borradores editables (RN-B06); conversiones **carrito/contenedor → cotización (SENT) y → pedido (SUBMITTED)** en transacción con snapshot de líneas y `quantityBaseUnits`, el origen queda CONVERTED y se crea carrito nuevo (RN-K04); **idempotencia por Idempotency-Key** con tabla `IdempotencyRecord` (migración 0003): reintentos con la misma clave devuelven el resultado original — verificado en vivo para las tres conversiones con `scripts/test-f5-live.ts`; portal de cotizaciones y pedidos con seguimiento de estado, historial y aislamiento por empresa.

**Criterios de aceptación cumplidos (Fase 9):** **cliente ve solo sus envíos/documentos** — `listCustomerShipments` devuelve envíos propios y consolidados donde la empresa tiene ítems pero expone únicamente su mercancía (probado en vivo: la empresa A nunca ve "Herramientas B"), y `listInvoices`/`listPayments`/documentos se filtran por `ctx.companyId` en servidor; **saldo de factura exacto tras pagos parciales concurrentes** — `confirmPayment` bloquea la fila de la factura (`SELECT … FOR UPDATE`), recalcula `balance = total − Σ pagos CONFIRMED` en la misma transacción y un pago que excede el saldo restante se rechaza con BUSINESS_RULE (probado en vivo: dos parciales → PARTIALLY_PAID → PAID con saldo exacto 0); **descarga de documento ajeno → 404** — el handler `/api/documents/[id]/download` uniformiza cualquier fallo de acceso a 404 sin revelar existencia (verificado por HTTP real: doc CUSTOMER de empresa ajena → 404, doc propio → 200); estados de envío configurables con tabla `ShipmentStatusType` editable en administración y saltos inválidos → CONFLICT (RN-L02); plan de carga advierte al ≥90% ("Casi completo") y marca el >100% como exceso permitiendo guardar (RN-L04/RN-B04, con la capacidad útil real del tipo); facturación con numeración anual FAC-YYYY-NNNN, pagos PAG-YYYY-NNNN en PENDING confirmables/rechazables con motivo y notificación (RN-F02), sin pasarela y aislados tras `payments.service.ts` (RN-F03); gastos GAST-YYYY-NNN por categoría asociables a proveedor/envío con comprobante (RN-F04); OVERDUE por job diario ejecutado perezosamente al listar; upload con versiones (`DocumentVersion`) y soft delete. Verificación en vivo con `scripts/test-f9-live.ts` (29 comprobaciones), `scripts/test-f9-doc404.ts` (404 por HTTP) y `tests/logistics.test.ts` (5 unitarias del plan de carga).

**Criterios de aceptación cumplidos (Fase 8):** **imposible modificar `Stock` sin movimiento** — todo cambio pasa por `recordStockMovement` en `src/modules/inventory/service.ts` (movimiento + actualización de saldo en la misma transacción con `SELECT … FOR UPDATE`, verificado en vivo: cero filas Stock sin movimiento que las explique); **recepción parcial → `PARTIAL`** (y completa → `RECEIVED` cuando recibidos+dañados cubren lo pedido) probada en vivo con la OC generada desde un pedido confirmado; **saldos nunca negativos sin ajuste motivado** — OUT/DAMAGE/TRANSFER exigen disponibilidad (onHand − reservado), solo un ajuste con motivo explícito puede dejar saldo negativo, y una salida sin ubicación cuando el stock está ubicado se rechaza (tests unitarios de la matemática + verificación en vivo); **reservas RN-I04** al confirmar pedidos (`CONFIRMED` reserva cantidades de líneas con producto, probado: reserved 3→0 al cancelar y liberar); **OC desde pedidos confirmados o manual** con costos de `SupplierProduct` (RN-P04: nunca toca Stock), transiciones válidas → CONFLICT en inválidas; **almacenes/ubicaciones** sembrados (ALM-PTY/ALM-BOG con ubicaciones A/B) y CRUD con permiso `warehouses.manage`; **libro mayor** (RN-I03) con filtros por producto, almacén, tipo y rango de fechas; auditoría RN-U03 de recepciones, movimientos y estados de OC. Verificación en vivo con `scripts/test-f8-live.ts` (25 comprobaciones) y `tests/inventory.test.ts` (8 unitarias de la matemática de saldos).

**Criterios de aceptación cumplidos (Fase 7):** **cada acción de tabla/diálogo verifica permiso en servidor** — `requirePermission` en Server Actions (403 real probado en vivo: sin roles y usuario de empresa no gestionan usuarios, roles, configuración ni ven auditoría) y `can()` en servicios; **auditoría operativa RN-U03** en `src/modules/audit/service.ts` escribe `AuditLog` con **actor/antes/después** y está cableada en: aprobación/rechazo/cambio de estado de empresas, transiciones de pedidos, emisión/aceptación/rechazo/cancelación de cotizaciones, listas de precios (create/update/delete) y configuración; visor `/admin/auditoria` con filtros por entidad/acción/actor + últimas operaciones en el dashboard; **gestión de usuarios/permisos** en `/admin/usuarios`: activar/desactivar (nadie desactiva su propia cuenta), asignar/revocar roles (CUSTOMER exige empresa, duplicado → CONFLICT, nadie quita su último rol administrativo — solo SUPER_ADMIN tiene `roles.manage` por diseño) y matriz rol→permisos; **configuración §13** en `/admin/configuracion`: claves JSON CRUD con validación de clave y `getSettingValue` para leer sin despliegue (p. ej. `catalog.price_visibility`); **dashboard con KPIs agregados reales**: pedidos por estado, ventas comprometidas por moneda, empresas por aprobar con acceso directo, cotizaciones activas, usuarios/productos/documentos; **sin `any`** (grep `: any` = 0) y **sin errores de consola** (log dev limpio tras navegar todas las páginas). Verificación en vivo con `scripts/test-f7-live.ts` (20 comprobaciones).

**Criterios de aceptación cumplidos (Fase 6):** máquina de estados de pedidos en `orders.service.ts` con la **tabla completa de transiciones de BUSINESS_RULES §4** — **transiciones inválidas rechazadas con 409** (CONFLICT), terminales REJECTED/CANCELLED **exigen motivo** y quedan auditadas (RN-O04), historial escrito **en la misma transacción** (RN-O01, migración 0004 agrega `PENDING_INFO`); acciones por rol: cliente solo sobre su empresa (RN-O05) y transiciones internas con permisos `orders.update`/`orders.manage_status`; **cotizaciones RN-Q01…Q05**: emisión de propuesta con precios/descuentos/gastos/vigencia ajustables (RN-Q02), flujo DRAFT → SENT → ACCEPTED | REJECTED | EXPIRED | CANCELLED con barrido de vencidas, **aceptación desde el portal que congela `acceptedVersion` + `acceptedSnapshot` y crea el pedido desde la copia** — prueba en vivo: cambiar el precio del producto +20 % NO altera la cotización aceptada ni el pedido generado (inmutabilidad); **PDF por worker** con cola `pdf` (abstracción en `src/lib/queue.ts`: BullMQ+Redis cuando REDIS_URL está activo, fallback en proceso serial en este sandbox) disponible como `Document` con **acceso controlado** (`/api/documents/[id]/download`: CUSTOMER solo para la empresa dueña, INTERNAL solo con `documents.read` — probado 200/403); **notificaciones internas con preferencias y lectura** (fan-out por usuario según `NotificationPreference`, bandeja con no leídas, marcar leídas, KPI en el menú); flujo completo verificado en vivo con `scripts/test-f6-live.ts` (20 comprobaciones).

**Criterios de aceptación cumplidos (Fase 10):** **suite verde** — vitest 59→65 pruebas de reglas de negocio/servicios/transacciones (incluida la matemática del saldo RN-F01 con tx falso en `tests/finance-recalc.test.ts`) y **E2E Playwright del flujo B2B completo por UI real** (`tests/e2e/full-flow.spec.ts`: registro→aprobación→catálogo→carrito→contenedor/cotización→emisión de propuesta→aceptación→pedido→confirmación→envío→factura→pago parcial→confirmación→PAID con saldo exacto 0→visibilidad del envío en el portal); **auditoría de seguridad por HTTP real** (`scripts/test-f10-security.ts`, 12 comprobaciones): rate limit por IP en login/registro → 429 con Retry-After (nuevo `src/lib/rate-limit.ts`), IDOR (pedido ajeno invisible), Forbidden en servidor para rutas admin, descarga ajena 401/404, upload >20 MB rechazado y storageKey saneado contra path traversal; **descargas siempre como adjunto + `nosniff`** (anti-XSS por HTML/SVG subidos); **presupuesto de consultas por vista** (`scripts/test-f10-queries.ts` con eventos de Prisma: vistas en 1–7 consultas, escritura acotada y auditada); **backups programados** (`scripts/backup-db.mjs` NDJSON topológico + manifiesto, línea de cron sugerida) con **restauración verificable en BD de prueba** (`scripts/restore-db.mjs`: migra, restaura y compara conteos exactos — probado con 66 tablas); **`.env.example` documentado** y **CI en GitHub Actions** (el pipeline completo está preparado en `docs/ci-github-actions.yml` — Postgres como servicio + typecheck + lint + migraciones + tests + build; copiarlo a `.github/workflows/ci.yml` al activar Actions en el repo, requiere token con scope `workflow`). Además: migración `PENDING_INFO` idempotente, `scripts/dev-postgres.sh` (PostgreSQL portable sin Docker para desarrollo/pruebas) y servidor de producción con `next start` (el modo dev puede sufrir OOM en sandboxes de 4 GB).

## Pruebas y lanzamiento (Fase 10)

```bash
bun run typecheck && bun run lint && bun run test   # suite base + reglas de negocio
bunx playwright test                                 # E2E del flujo B2B completo (requiere servidor en :3000)
bun scripts/test-f10-security.ts                     # auditoría de seguridad por HTTP real
bun scripts/test-f10-queries.ts                      # presupuesto de consultas por vista
bun scripts/backup-db.mjs                            # backup lógico NDJSON (cron: 15 3 * * *)
bun scripts/restore-db.mjs backups/<backup>.ndjson   # restaura en BD de prueba y verifica conteos
```

Producción: `bun run build && bun run start` (variables en `.env.example`; Docker/compose de la Fase 2 sigue válido para desplegar el contenedor `app`). Los backups NDJSON son portables entre entornos; la restauración crea `andinex_restore`, aplica migraciones, restaura y compara conteos contra el manifiesto antes de eliminar la BD de prueba.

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
