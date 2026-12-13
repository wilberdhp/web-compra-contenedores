# API_SPEC — Contratos REST `/api/v1`

**Versión:** 1.0 — Fase 1 · Los Route Handlers son una capa fina: Zod → `requirePermission` → servicio de dominio → envelope.

---

## 1. Convenciones generales

- **Base:** `/api/v1`. Autenticación por cookie de sesión de Better Auth (`httpOnly`). No se aceptan credenciales en el cuerpo.
- **Envelope de respuesta:**
  - Éxito: `{ "data": …, "meta"?: { page, pageSize, total, totalPages } }`
  - Error: `{ "error": { "code": "VALIDATION_ERROR" | "UNAUTHORIZED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "BUSINESS_RULE" | "RATE_LIMITED" | "INTERNAL", "message": "…", "details"?: [ { "path", "message" } ] } }`
- **Paginación:** `?page=1&pageSize=20` (máx. 100); orden `?sort=createdAt&dir=desc` con whitelist por endpoint.
- **Filtros:** query strings tipadas con Zod; valores desconocidos → 400.
- **Moneda e importes:** los montos viajan como **string decimal** en JSON (`"1250.40"`) para evitar pérdida de precisión.
- **Fechas:** ISO-8601 UTC.
- **Idempotencia:** operaciones que crean documentos (`orders`, `quotations`, `payments`) aceptan `Idempotency-Key` (UUID) para reintentos seguros.
- **Rate limiting:** login, registro, contacto y escrituras sensibles con límites por IP+usuario (429 con `code: RATE_LIMITED`).
- **Autorización:** cada endpoint declara su permiso requerido; los endpoints del portal filtran siempre por `companyId` de la sesión. Acceso a recurso ajeno → 404 (no filtra existencia).

## 2. Autenticación (Better Auth, prefijo propio)

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/v1/auth/register` | Registro usuario + empresa (verificación por correo) |
| POST | `/api/v1/auth/login` · `/logout` | Sesión |
| POST | `/api/v1/auth/forgot-password` · `/reset-password` | Recuperación |
| GET | `/api/v1/auth/session` | Contexto: usuario, empresa, roles, permisos |

## 3. Catálogo (público, lectura)

| Método | Ruta | Permisos | Notas |
|---|---|---|---|
| GET | `/products` | público | `q`, `category`, `brand`, `supplier`, `priceMin/Max`, `available`, `features[]`, sort (`name,price,createdAt`) |
| GET | `/products/:slug` | público | detalle + unidades comerciales + imágenes |
| GET | `/categories` · `/brands` | público | árbol / listado con contadores |
| GET | `/settings/public` | público | visibilidad de precios y datos de empresa visibles |

## 4. Portal del cliente (aislado por empresa)

| Método | Ruta | Permisos | Notas |
|---|---|---|---|
| GET/PATCH | `/cart` | `carts.use` | carrito activo del usuario |
| POST | `/cart/items` · PATCH/DELETE `/cart/items/:id` | `carts.use` | valida mínimos/múltiplos en servidor |
| POST | `/cart/convert-order` | `carts.use` | → `Order` `SUBMITTED` (transacción, snapshot) |
| POST | `/cart/request-quotation` | `carts.use` | → `Quotation` `DRAFT` (solicitud del cliente) |
| GET/POST | `/containers` · GET/PATCH/DELETE `/containers/:id` | `containers.use` | contenedores comerciales (borradores) |
| POST | `/containers/:id/items` · PATCH/DELETE `/containers/:itemId` | `containers.use` | recálculo de ocupación en servidor |
| POST | `/containers/:id/duplicate` · `/request-quotation` · `/convert-order` | `containers.use` | acciones derivadas |
| GET | `/orders` · `/orders/:id` | `orders.read`¹ | historial e ítems incluidos |
| POST | `/quotations/:id/accept` · `/reject` | `quotations.respond` | congela snapshot y crea pedido (accept) |
| GET | `/shipments` · `/shipments/:id` | `logistics.read`¹ | solo envíos de la empresa; eventos |
| GET | `/invoices` · `/invoices/:id` | `invoices.read`¹ | saldos y pagos aplicados |
| POST | `/invoices/:id/payments` | `payments.read`¹⁴ | registra pago con comprobante (estado PENDING) |
| GET/POST/PATCH/DELETE | `/account/addresses[/:id]` | cliente | direcciones de entrega |
| GET/PATCH | `/account/company` · `/account/profile` | cliente | datos visibles |
| GET | `/notifications` · POST `/notifications/:id/read` · PATCH `/preferences` | notif. | campana y preferencias |
| GET | `/documents/:id/download` | `documents.read`¹ | valida pertenencia → URL firmada temporal |

¹ acotado a la empresa de la sesión.

## 5. Panel administrativo (`/api/v1/admin/*`, requieren rol interno)

| Método | Ruta | Permiso | Notas |
|---|---|---|---|
| GET | `/dashboard` | `reports.read` | KPIs agregados + series temporales |
| CRUD | `/products` · `/categories` · `/brands` | `products.*` / `catalog.manage` | borrado lógico; versiones de precio |
| CRUD | `/suppliers` · `/suppliers/:id/products` | `suppliers.*` | disponibilidad de proveedor |
| CRUD | `/price-lists` (+ asignar empresas, precios por tramo) | `price_lists.manage` | vigencias y tramos `minQty` |
| GET | `/companies` · PATCH `/companies/:id` (aprobar/suspender) · notas | `companies.*` | revisión de clientes |
| CRUD | `/users` (roles, activación) | `users.manage` / `roles.manage` | auditoría de cambios de rol |
| GET | `/orders` · PATCH `/orders/:id` (notas) | `orders.read/update` | listado global con filtros |
| POST | `/orders/:id/status` | `orders.manage_status` | cuerpo: `{ toStatus, note }` valida transición + historial + notificación |
| GET/POST | `/quotations` · PATCH `/quotations/:id` (líneas, descuentos, gastos, condiciones) | `quotations.*` | edición solo en DRAFT |
| POST | `/quotations/:id/send` · `/pdf` | `quotations.manage` | PDF vía worker; `sentAt` |
| CRUD | `/purchase-orders` (+ `/receive`) | `purchases.*` | recepción por línea → movimientos de stock |
| CRUD | `/warehouses` · `/warehouses/:id/locations` | `warehouses.manage` | capacidades de referencia |
| GET | `/stock` · `/stock-movements` | `inventory.read` | libro mayor |
| POST | `/stock-movements` | `inventory.manage` | tipos `IN/OUT/TRANSFER/ADJUSTMENT/DAMAGE` (transacción con `Stock`) |
| CRUD | `/physical-containers` (+ ítems, plan de carga) | `logistics.manage` | consolidación multi-cliente |
| CRUD | `/shipments` (+ `/events`, ítems, documentos) | `logistics.manage` | estados configurables |
| CRUD | `/invoices` (+ `/payments`) | `invoices.*` / `payments.*` | saldo recalculado transaccionalmente |
| PATCH | `/payments/:id/confirm` · `/reject` | `payments.manage` | confirma pago manual |
| CRUD | `/expenses` | `expenses.*` | con comprobante |
| GET/POST | `/documents` (metadatos + URL de subida prefirmada) · `/documents/:id/download` | `documents.*` | binarios solo en S3 |
| GET/PATCH | `/settings` | `settings.manage` | claves tipadas (visibilidad de precios, etc.) |
| GET | `/audit-logs` | `audit.read` | filtros por entidad/actor/fecha |
| GET | `/reports/*` | `reports.read` | ventas, top productos, cobranzas, volumen logístico |

## 6. Ejemplos representativos

**POST `/api/v1/cart/convert-order`**
```jsonc
// Request  (montos como string decimal)
{ "deliveryAddressId": "b3c1…", "customerNotes": "Entregar en horario matutino",
  "idempotencyKey": "9f1c2a…-…" }
// 200 OK
{ "data": { "id": "e01…", "code": "ORD-2026-00184", "status": "SUBMITTED",
  "total": "4820.00", "currencyCode": "USD", "itemsCount": 7 } }
// 422 BUSINESS_RULE
{ "error": { "code": "BUSINESS_RULE", "message": "Cantidad por debajo del mínimo",
  "details": [ { "path": "items[2].quantity", "message": "Mínimo 5 bultos" } ] } }
```

**POST `/api/v1/admin/orders/:id/status`**
```jsonc
// Request
{ "toStatus": "CONFIRMED", "note": "Cliente confirmó por teléfono" }
// 200 OK
{ "data": { "id": "e01…", "status": "CONFIRMED", "history": [
  { "fromStatus": "PENDING_ACCEPTANCE", "toStatus": "CONFIRMED",
    "changedBy": "u_admin", "createdAt": "2026-12-13T10:15:00Z",
    "note": "Cliente confirmó por teléfono" } ] } }
// 409 CONFLICT (transición inválida)
{ "error": { "code": "BUSINESS_RULE", "message": "Transición no permitida: SUBMITTED → DELIVERED" } }
```

**GET `/api/v1/products?q=freidora&category=electrodomesticos&page=2`**
```jsonc
{ "data": [ { "id": "p1…", "sku": "ELE-FRD-002", "name": "Freidora de aire 5 L",
  "price": { "amount": "24.50", "currency": "USD", "visible": true },
  "bulk": { "units": 2, "price": "48.00", "volumeFt3": "2.85" },
  "availability": { "inStock": true, "supplierLeadTimeDays": 45 } } ],
  "meta": { "page": 2, "pageSize": 20, "total": 34, "totalPages": 2 } }
```

## 7. Integraciones futuras (fuera de MVP)

- Webhooks entrantes de pasarela de pago (`/api/v1/webhooks/payments/:provider` con verificación de firma).
- Email transaccional vía worker (SMTP/Resend); WhatsApp Business API autorizada.
- Importación masiva de catálogo (CSV/XLSX) vía cola `imports`.
