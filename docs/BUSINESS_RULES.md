# BUSINESS_RULES — Reglas de negocio, máquinas de estado y matriz de permisos

**Versión:** 1.0 — Fase 1 · Implementadas en `modules/*/*.service.ts` y validadas con Vitest.

---

## 1. Catálogo y unidades de venta

- **RN-C01 Unidad de venta:** todo producto define unidades comerciales (`ProductUnit`): `UNIT` (1), `BOX`, `PACKAGE` y `BULK`, cada una con equivalencia en unidades base, precio, volumen (m³) y peso (kg). El carrito, contenedor, pedido y cotización siempre operan sobre una unidad comercial concreta.
- **RN-C02 Equivalencias:** `unidades base = cantidad comercial × unitsPerUnit`. Los volúmenes/pesos se calculan desde la equivalencia, nunca estimados por el cliente.
- **RN-C03 Ejemplo de referencia:** Freidora — precio unitario 24 USD, 2 uds/bulto, precio bulto 48 USD, volumen bulto 2,85 ft³ = 0,0807 m³ (1 ft³ = 0,0283168 m³). Los valores son configurables por producto.
- **RN-C04 Mínimo de compra:** `Product.minOrderQty` sobre `minOrderUnit`. Se valida en servidor al agregar al carrito, al actualizar cantidades y al confirmar cualquier pedido/cotización.
- **RN-C05 Precios y moneda:** importes `Decimal`; moneda explícita en producto, carrito y documentos. Las tasas de cambio (tabla `Currency`) solo se aplican en el servidor y con fecha de actualización.
- **RN-C06 Resolución de precio (orden estricto):** 1) lista `CUSTOMER` asignada a la empresa; 2) lista `GROUP`; 3) lista `DEFAULT` vigente; 4) `Product.basePrice`. Dentro de lista: primer tramo `minQty ≤ cantidad`; se aplica `discountPct` si existe. Resolución re-ejecutada en servidor al convertir carrito→pedido (el precio del carrito es informativo).
- **RN-C07 Disponibilidad vs. stock:** el catálogo muestra *disponibilidad estimada* (proveedor + `supplierLeadTimeDays`); el stock físico vive por almacén (`Stock`) y solo se expone de forma agregada. Son conceptos independientes y así se etiquetan en la UI.
- **RN-C08 Visibilidad de precios (Setting `catalog.price_visibility`):** `PUBLIC` | `REGISTERED` | `APPROVED_ONLY` (inicial). Si el usuario no tiene derecho a precio: la tarjeta muestra "Precio a consultar" y los filtros de rango de precio se ocultan. Cambiable desde administración sin tocar código.
- **RN-C09 Borrado:** productos/categorías/marcas con historial comercial usan borrado lógico (`deletedAt`); no desaparecen de pedidos históricos (los ítems tienen snapshot).

## 2. Carrito mayorista

- **RN-K01 Persistencia:** un carrito `ACTIVE` por usuario (BD); se recupera al iniciar sesión; se marca `CONVERTED` al generar pedido/cotización y se crea uno nuevo vacío cuando el usuario vuelve a comprar.
- **RN-K02 Cálculos en servidor:** subtotal = Σ línea; volumen y peso totales normalizados a m³/kg; impuestos según `taxRatePct` del producto o del país configurado (si aplica). El cliente no envía importes.
- **RN-K03 Validaciones al confirmar:** mínimo de compra, disponibilidad (`availableForOrder`), existencia del producto y coherencia de moneda. Errores campo por campo con mensaje claro.
- **RN-K04 Conversiones:** carrito → solicitud de pedido (estado `SUBMITTED`) o carrito → solicitud de cotización. Ambas generan snapshot de ítems; el carrito queda `CONVERTED` (transacción).

## 3. Constructor de contenedores comerciales

- **RN-B01 Concepto:** el contenedor comercial es un **borrador de compra por volumen** del cliente (`CustomerContainer`); no es un contenedor marítimo físico (`PhysicalContainer`) ni garantiza espacio de carga.
- **RN-B02 Tipos configurables:** `ContainerType` con capacidad **nominal** y **capacidad útil de planificación** (m³) + payload máximo (kg), editables en administración. Valores de referencia iniciales:

  | Tipo | Capacidad nominal | Cap. planificación | Payload máx. |
  |---|---|---|---|
  | 20 ft Dry | 33,2 m³ | 28,0 m³ | 28.200 kg |
  | 40 ft Dry | 67,7 m³ | 60,0 m³ | 26.700 kg |
  | 40 ft High Cube | 76,4 m³ | 68,0 m³ | 28.600 kg |

- **RN-B03 Ocupación:** `Ocupación (%) = (Volumen ocupado / Capacidad útil de planificación) × 100`, con volumen normalizado a m³ (conversión automática de ft³).
- **RN-B04 Advertencias:** ≥ 90 % de ocupación → advertencia "casi completo"; > 100 % → advertencia de exceso (se permite guardar pero se marca y se comunica en la solicitud); peso > payload → advertencia por peso; siempre se recuerda que los valores nominales no son garantía (distribución, dimensiones y restricciones logísticas se evalúan en logística).
- **RN-B05 Métricas mostradas:** volumen total, capacidad de referencia, espacio ocupado, espacio restante, % de ocupación, peso total estimado, valor comercial total.
- **RN-B06 Operaciones:** crear (nombre + tipo), agregar/editar/eliminar productos con unidad comercial y cantidad, guardar borrador, duplicar (copia con estado `DRAFT`), enviar solicitud de cotización (crea `Quotation` `DRAFT/SENT` con líneas snapshot) y convertir en pedido (`Order` `SUBMITTED`, origen `FROM_CONTAINER`). Todo con validación de mínimos y de pertenencia a la empresa.

## 4. Pedidos — máquina de estados

Estados y transiciones permitidas (validadas en `orders.service.ts`; cualquier otra transición → `BUSINESS_RULE`):

```text
Borrador → Enviado → En revisión → Cotizado → Pendiente de aceptación
        → Confirmado → En procesamiento → En logística → En tránsito → Entregado
```

| Desde | Hacia (permitidos) | Quién |
|---|---|---|
| DRAFT | SUBMITTED, CANCELLED | cliente / vendedor |
| SUBMITTED | UNDER_REVIEW, PENDING_INFO, REJECTED | vendedor, admin |
| UNDER_REVIEW | QUOTED, PENDING_INFO, REJECTED, CANCELLED | vendedor, admin |
| QUOTED | PENDING_ACCEPTANCE, CANCELLED | vendedor, admin |
| PENDING_ACCEPTANCE | CONFIRMED, REJECTED, CANCELLED | cliente (acepta) / vendedor |
| CONFIRMED | PROCESSING, CANCELLED | admin, vendedor |
| PROCESSING | IN_LOGISTICS, CANCELLED | admin, almacenista, logística |
| IN_LOGISTICS | IN_TRANSIT, CANCELLED | logística, admin |
| IN_TRANSIT | DELIVERED | logística, admin |
| * | PENDING_INFO (desde SUBMITTED/UNDER_REVIEW/QUOTED) | vendedor, admin |
| REJECTED / CANCELLED | — (terminales) | — |

- **RN-O01 Historial:** todo cambio escribe `OrderStatusHistory` (estado anterior/nuevo, usuario, nota, fecha) **en la misma transacción**.
- **RN-O02 Notificaciones:** `SUBMITTED`→"Pedido recibido"; `CONFIRMED`→"Pedido confirmado"; `IN_TRANSIT`/`DELIVERED`→"Envío actualizado"/"Entrega completada"; según preferencias.
- **RN-O03 Snapshots:** ítems congelados al crear; cambiar catálogo no altera pedidos.
- **RN-O04 Terminales:** `REJECTED`/`CANCELLED` exigen motivo y quedan auditados; el pedido no se borra.
- **RN-O05 Autorización:** cliente solo ve/actúa sobre pedidos de su empresa (`companyId` de sesión, nunca del cliente); acciones administrativas requieren permiso `orders.update`/`orders.manage_status`.

## 5. Cotizaciones

- **RN-Q01 Flujo:** `DRAFT → SENT → ACCEPTED | REJECTED | EXPIRED | CANCELLED`. `EXPIRED` por `validUntil` (job diario).
- **RN-Q02 Origen:** solicitud desde carrito o contenedor comercial (cliente) o creación manual (vendedor). Al crear desde solicitud, el vendedor puede ajustar precios, cantidades, descuentos, gastos adicionales, condiciones y vencimiento.
- **RN-Q03 Documento:** PDF generado por worker (cola `pdf`); envío por canal interno (email futuro); `sentAt` registra el envío.
- **RN-Q04 Inmutabilidad al aceptar:** al registrar la aceptación se congela la cotización (`acceptedVersion` + `acceptedSnapshot` Json con líneas, SKU, precios, monedas, embalajes y condiciones) y se crean el pedido y sus ítems desde la copia. Cambios posteriores de catálogo **no** alteran cotizaciones ni pedidos anteriores.
- **RN-Q05 Aceptación/rechazo:** la empresa cliente acepta o rechaza desde el portal (estado `PENDING_ACCEPTANCE` del pedido asociado); acción auditada y notificada.

## 6. Proveedores y compras

- **RN-P01 Proveedores internos:** sin portal propio (no marketplace); los administra la empresa con permiso `suppliers.manage`.
- **RN-P02 Órdenes de compra:** creadas desde pedidos confirmados (agrupando por proveedor) o manualmente; estados `DRAFT → SENT → CONFIRMED → PARTIAL → RECEIVED → CLOSED` (y `CANCELLED`); costo unitario y moneda del proveedor.
- **RN-P03 Recepción:** por línea: `quantityReceived`/`quantityDamaged`; genera `StockMovement` tipo `IN` (y `DAMAGE` para dañados) que actualiza `Stock` en la misma transacción; OC `PARTIAL` si quedan pendientes.
- **RN-P04 Disponibilidad de proveedor ≠ stock:** `SupplierProduct` nunca modifica `Stock`.

## 7. Inventario y almacenes

- **RN-I01 Libro mayor:** el stock solo cambia mediante `StockMovement` (`IN/OUT/TRANSFER/ADJUSTMENT/DAMAGE`) con referencia y usuario; no existen ediciones directas de `Stock`.
- **RN-I02 Transacción atómica:** movimiento + actualización de `Stock` (upsert) con bloqueo de fila para evitar carreras; saldos nunca negativos salvo ajuste con motivo.
- **RN-I03 Trazabilidad:** consultas por producto, almacén, ubicación y rango de fechas; cada movimiento conserva motivo y referencia (OC, pedido, ajuste).
- **RN-I04 Reservas:** `quantityReserved` al confirmar pedidos con stock propio; se libera al cancelar.

## 8. Logística

- **RN-L01 Separación:** `CustomerContainer` (comercial) ≠ `PhysicalContainer` (marítimo real, con sello/booking) ≠ `Shipment` (operación con seguimiento). La consolidación puede mezclar mercancía de varios clientes (`PhysicalContainerItem.companyId`).
- **RN-L02 Estados de envío configurables:** `ShipmentStatusType` con el flujo `Preparación → Consolidación → Carga → Salida → En tránsito → Llegada al puerto → Despacho aduanero → Liberado → Entrega local → Entregado`; orden, etiqueta y actividad editables en administración; el servicio valida saltos inválidos.
- **RN-L03 Eventos:** cada cambio genera `ShipmentEvent` (fecha, ubicación, descripción); la línea de tiempo del cliente se construye solo con eventos de **sus** envíos (aislamiento por empresa; envíos consolidados exponen por ítem).
- **RN-L04 Planes de carga:** volumen/peso planificados por contenedor físico; comparación contra capacidad útil; advertencias iguales a RN-B04.
- **RN-L05 Métricas:** peso y volumen del envío se calculan de sus ítems (m³/kg normalizados).

## 9. Finanzas

- **RN-F01 Facturas:** numeración única por secuencia anual; totales con `Decimal`; `balance = total − paidTotal`, recalculado transaccionalmente con cada pago; estados `ISSUED → PARTIALLY_PAID → PAID` (+ `OVERDUE` por job diario, `CANCELLED`).
- **RN-F02 Pagos manuales:** transferencia/otros con comprobante (`Document`), fecha, referencia y usuario registrador; se permiten pagos parciales; pago `PENDING` puede confirmarse o rechazarse; al confirmar se recalcula el saldo y se notifica.
- **RN-F03 Sin pasarela en v1:** el módulo se aísla tras `payments.service.ts` para incorporar pasarelas después sin tocar pedidos ni facturas.
- **RN-F04 Gastos:** categorías `OPERATIONAL/TRANSPORT/WAREHOUSING/CUSTOMS/OTHER`; asociables a proveedor y envío; con comprobante. Impuestos/fiscalidad parametrizables por país (`TaxRate`), sin inventar normativa.

## 10. Documentos

- **RN-D01 Ubicación:** binarios en S3-compatible; BD guarda metadatos (`Document`), versiones en `DocumentVersion`.
- **RN-D02 Acceso:** `accessLevel CUSTOMER/INTERNAL`; la descarga pasa por handler que valida permiso + pertenencia de la empresa antes de firmar la URL (nunca URL pública del bucket).
- **RN-D03 Tipos:** cotización, factura, comprobante de pago, OC, packing list, BL, certificados, aduana y otros; asociados a empresa/pedido/cotización/envío/factura/OC.

## 11. Usuarios, roles y matriz de permisos

Permisos atómicos `recurso.acción`. Matriz inicial (✓ = permitido; — = denegado). El **superadministrador** tiene wildcard `*` y es el único que asigna los roles de máxima autoridad. Los roles `CUSTOMER` nunca acceden a `/admin`.

| Permiso | Super Admin | Admin | Vendedor | Almacenista | Logística | Contabilidad | Cliente |
|---|---|---|---|---|---|---|---|
| users.manage | ✓ | ✓ | — | — | — | — | — |
| roles.manage | ✓ | — | — | — | — | — | — |
| companies.read | ✓ | ✓ | ✓ | — | — | ✓ | —¹ |
| companies.manage / approve | ✓ | ✓ | — | — | — | — | — |
| products.read | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓² |
| products.create / update | ✓ | ✓ | — | — | — | — | — |
| products.delete | ✓ | ✓ | — | — | — | — | — |
| catalog.manage (categorías/marcas) | ✓ | ✓ | — | — | — | — | — |
| suppliers.read / manage | ✓ | ✓ / ✓ | ✓ / — | ✓ / — | — | — | — |
| price_lists.manage | ✓ | ✓ | ✓³ | — | — | — | — |
| carts.use | ✓ | ✓ | — | — | — | — | ✓ |
| containers.use (comerciales) | — | — | — | — | — | — | ✓ |
| orders.read | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓¹ |
| orders.create | — | — | — | — | — | — | ✓ |
| orders.update | ✓ | ✓ | ✓ | — | — | — | — |
| orders.manage_status | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| quotations.read | ✓ | ✓ | ✓ | — | — | ✓ | ✓¹ |
| quotations.create / manage | ✓ | ✓ | ✓ | — | — | — | — |
| quotations.respond | — | — | — | — | — | — | ✓ |
| purchases.read / manage | ✓ | ✓ | — | ✓ | — | ✓ | — |
| inventory.read | ✓ | ✓ | — | ✓ | ✓ | — | — |
| inventory.manage | ✓ | ✓ | — | ✓ | — | — | — |
| warehouses.manage | ✓ | ✓ | — | ✓ | — | — | — |
| logistics.read | ✓ | ✓ | ✓ | — | ✓ | — | ✓¹ |
| logistics.manage | ✓ | ✓ | — | — | ✓ | — | — |
| invoices.read | ✓ | ✓ | ✓ | — | — | ✓ | ✓¹ |
| invoices.manage | ✓ | ✓ | — | — | — | ✓ | — |
| payments.read / manage | ✓ | ✓ / ✓ | — | — | — | ✓ / ✓ | — |
| payments.register | — | — | — | — | — | ✓ | —⁴ |
| expenses.read / manage | ✓ | ✓ | — | — | — | ✓ / ✓ | — |
| documents.read | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓¹ |
| documents.manage | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| notifications.read | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| reports.read | ✓ | ✓ | ✓ | ✓⁵ | ✓⁵ | ✓ | — |
| settings.manage | ✓ | ✓ | — | — | — | — | — |
| audit.read | ✓ | ✓ | — | — | — | — | — |

¹ acotado a su empresa (aislamiento en servidor). ² según visibilidad configurada. ³ solo lectura/uso de listas en cotizaciones. ⁴ puede *solicitar* registrar pago con comprobante; la confirmación es de contabilidad. ⁵ reportes de su área.

- **RN-U01 Verificación:** cada Server Action, Route Handler y servicio público llama `requirePermission(ctx, code)`; la UI solo refleja permisos ya garantizados en servidor.
- **RN-U02 Aislamiento por empresa:** consultas del portal siempre con `companyId` derivado de la sesión; protección IDOR en cada `:id` (404 en lugar de 403 para no filtrar existencia).
- **RN-U03 Auditoría:** operaciones críticas (login fallido, cambios de estado, aprobación de empresas, precios, pagos, stock, permisos, configuración) escriben `AuditLog` con antes/después.

## 12. Notificaciones

Eventos que generan notificación interna (con preferencias por usuario y `isRead`/historial): pedido recibido, pedido actualizado, cotización emitida, cotización aceptada, pedido confirmado, pago registrado, factura emitida, envío actualizado, entrega completada. Email (SMTP/Resend) y WhatsApp Business API quedan como canales futuros tras `notifications.service.ts`.

## 13. Configuración general (Settings)

Claves iniciales: `catalog.price_visibility` (`APPROVED_ONLY` inicial), `company.profile` (datos/logotipo/contacto), `currency.base` (USD), `tax.defaults`, `containers.types` (referencia a tabla `ContainerType`), `order.statuses`, `logistics.statuses`, `payments.methods`, `documents.templates`, `catalog.preferences`. Cambiar `price_visibility` no requiere despliegue.
