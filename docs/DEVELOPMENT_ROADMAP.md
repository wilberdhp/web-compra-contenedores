# DEVELOPMENT_ROADMAP — Plan de desarrollo por fases

**Versión:** 1.0 — Fase 1 · Regla de avance: cada fase deja una base funcional, estable y verificada antes de iniciar la siguiente. Criterios de aceptación por fase derivados de PROJECT_SPEC §RNF y BUSINESS_RULES.

---

## Fase 1 — Análisis y arquitectura ✅ (esta entrega)

- Análisis de requisitos, módulos y reglas de negocio; arquitectura; modelo de datos; flujos; rutas; matriz de permisos; roadmap.
- **Entregables:** `PROJECT_SPEC.md`, `ARCHITECTURE.md`, `DATABASE.md`, `BUSINESS_RULES.md`, `API_SPEC.md`, `UI_UX_SPEC.md`, `DEVELOPMENT_ROADMAP.md` + `prisma/schema.prisma` validado + prototipo navegable de la experiencia (HTML autocontenido, sin runtime).
- **Verificado:** esquema Prisma validado con `prisma format/validate` (64 modelos, 27 enums); consistencia documento↔esquema.

## Fase 2 — Infraestructura y autenticación

- Proyecto Next.js + TypeScript estricto; ESLint/Prettier; Dockerfile + docker-compose (app, postgres, redis, worker, minio).
- Prisma + migración inicial; Better Auth (registro/login/sesiones/recuperación); RBAC (`Permission`, `Role`, `RolePermission`, `UserRole` + seed de permisos y roles); `requirePermission`.
- Layouts base de las tres áreas (`(store)`, `(customer)`, `admin`) con navegación y estados vacíos; middleware de redirección.
- **Criterios:** login/registro funcionales sobre PostgreSQL; usuario sin permiso recibe 403 real en servidor; layout responsive sin errores de compilación.

## Fase 3 — Catálogo comercial

- CRUD de categorías, marcas, proveedores, productos (unidades comerciales, volúmenes/pesos, mínimos, imágenes, variantes, características); listas de precios y tramos.
- Catálogo público: buscador, filtros combinables, orden, paginación; páginas de categoría/marca; detalle con tabla de unidades comerciales.
- Visibilidad de precios configurable (`APPROVED_ONLY` inicial).
- **Criterios:** filtros con índices (EXPLAIN sin scans completos); precios resueltos en servidor (RN-C06); snapshots intactos al editar catálogo.

## Fase 4 — Portal B2B

- Registro de empresa (estado `PENDING`) + aprobación administrativa; aislamiento por empresa verificado con pruebas.
- Perfil de empresa, contactos, direcciones (ABM); dashboard del cliente con KPIs reales; carrito persistente en BD (RN-K01…K04).
- **Criterios:** usuario de la empresa A no puede leer recursos de la empresa B (pruebas de IDOR); carrito sobrevive sesión; mínimos validados en servidor.

## Fase 5 — Carrito y contenedores comerciales

- Constructor de contenedores comerciales: tipos con capacidades configurables, líneas con unidades comerciales, cálculos m³/kg/valor (RN-B01…B06), advertencias, borradores, duplicado.
- Conversión carrito/contenedor → solicitud de cotización o pedido (transacciones, snapshots).
- **Criterios:** ocupación calculada igual en servidor y prototipo de referencia (±0,01 m³); advertencias ≥90 %/>100 %/peso; conversiones idempotentes por `Idempotency-Key`.

## Fase 6 — Pedidos y cotizaciones

- Máquina de estados de pedidos con historial (RN-O01…O05); cotizaciones completas (RN-Q01…Q05) con aceptación → pedido y congelado de snapshot.
- Generación de PDF vía worker (BullMQ + Redis); notificaciones internas con preferencias y lectura.
- **Criterios:** transiciones inválidas rechazadas (409); snapshot inmutable tras aceptación (prueba: cambiar precio de producto no altera cotización aceptada); PDF disponible como `Document` con acceso controlado.

## Fase 7 — Panel administrativo (núcleo)

- Dashboard con KPIs agregados reales; gestión de usuarios/permisos; aprobación de empresas; productos, pedidos y cotizaciones con acciones según permisos; auditoría operativa.
- **Criterios:** cada acción de la tabla/dialogo verifica permiso en servidor; auditoría registra actor/antes/después; sin `any`; sin errores de consola.

## Fase 8 — Compras e inventario

- Órdenes de compra desde pedidos confirmados o manual; recepciones por línea con diferencias/dañados (RN-P03); almacenes/ubicaciones; libro mayor de movimientos con transacción y bloqueo (RN-I01…I04).
- **Criterios:** imposible modificar `Stock` sin movimiento (única ruta: servicio de inventario); recepción parcial → `PARTIAL`; saldos nunca negativos sin ajuste motivado.

## Fase 9 — Logística y finanzas

- Contenedores físicos, planes de carga, envíos con estados configurables y eventos (RN-L01…L05); seguimiento visible solo para el cliente propietario.
- Facturas con numeración y saldos transaccionales; pagos manuales parciales con comprobante (RN-F01…F03); gastos; centro documental con S3 y control de acceso (RN-D01…D03).
- **Criterios:** cliente ve solo sus envíos/documentos (pruebas); saldo de factura exacto tras pagos parciales concurrentes; descarga de documento ajeno → 404.

## Fase 10 — Pruebas y lanzamiento

- Vitest (reglas de negocio, servicios, transacciones) y Playwright (flujos E2E: registro→aprobación→catálogo→carrito→contenedor→cotización→pedido→envío→factura→pago).
- Auditoría de seguridad (IDOR, permisos, rate limits, validación de archivos); optimización (índices, consultas, caché); backups programados; `.env.example` documentado; Docker/producción.
- **Criterios:** suite verde en CI; presupuesto de consultas por vista cumplido; backup restaurado en entorno de prueba.

---

## MVP y orden de valor

**MVP = Fases 1–7** (vender y cotizar de extremo a extremo con control administrativo). **Post-MVP = Fases 8–10** (operación logística/financiera completa y endurecimiento). Las integraciones (email, WhatsApp, pasarelas) se conectan tras Fase 9 sobre los servicios ya aislados.

## Tareas verificables por fase (checklist de cierre)

1. `prisma migrate deploy` limpio en entorno fresco + seed.
2. `npm run build` sin errores; `npm run test` verde; E2E de la fase verde.
3. Revisión de permisos: matriz implementada = matriz de `BUSINESS_RULES §11`.
4. Revisión de estados UI: carga/vacío/error/éxito en cada vista nueva.
5. Prueba de aislamiento: acceso cruzado entre empresas → 404.
6. Auditoría: cada operación crítica genera `AuditLog`.
