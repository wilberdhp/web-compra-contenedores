# DATABASE — Modelo de datos PostgreSQL / Prisma

**Versión:** 1.0 — Fase 1 · **Definición completa:** [`prisma/schema.prisma`](../prisma/schema.prisma)

---

## 1. Convenciones generales

1. **Identificadores:** UUID v4 (`@default(uuid())`) como clave primaria en todas las entidades; códigos de negocio legibles (`ORD-2026-00001`, `COT-2026-031`, `SHT-2026-021`) únicos y generados por secuencia por año.
2. **Dinero:** `Decimal(14,2)` para importes y `Decimal(14,4)` para precios unitarios; moneda explícita en cada documento; tasas de cambio `Decimal(18,8)`. Nunca `Float`.
3. **Unidades normalizadas:** volumen `Decimal(12,6)` en m³, peso `Decimal(12,3)` en kg, dimensiones `Decimal(10,2)` en cm. La conversión ft³↔m³ ocurre en `lib/units.ts`, no en la BD.
4. **Cantidades:** `Decimal(14,3)` para permitir fracciones de unidad comercial (p. ej. kg de producto a granel) y enteros para unidades por embalaje.
5. **Auditoría de filas:** `createdAt` y `updatedAt` en todas las entidades.
6. **Borrado lógico:** `deletedAt` en catálogo, clientes y documentos. Los registros con efecto comercial/financiero (pedidos, cotizaciones, facturas, pagos, OC, movimientos) **no se eliminan**: se cancelan/anulan con estado y motivo.
7. **Integridad:** claves foráneas explícitas; `onDelete: Restrict` en cadenas financieras; `SetNull`/`Cascade` donde el snapshot conserva la información.
8. **Snapshots:** ítems de pedido, cotización, factura y líneas logísticas guardan SKU, nombre, embalaje, precio y unidades congelados al momento de la operación.
9. **Índices:** toda clave foránea consultada, campos de búsqueda (`sku`, `name`, `code`, `email`, `taxId`) y combinaciones de listado (`companyId+status+createdAt`, `productId+warehouseId`).
10. **Transacciones:** operaciones que tocan varias entidades (checkout, conversión de contenedor, recepción de compra, movimientos de stock, pagos) se ejecutan en `prisma.$transaction` con nivel de aislamiento por defecto y reglas re-verificadas dentro de la transacción.

---

## 2. Dominios y entidades

### 2.1 Seguridad y auditoría

| Entidad | Descripción | Relaciones clave |
|---|---|---|
| `User` | Cuentas (Better Auth): email, nombre, teléfono, idioma, `isActive`, `deletedAt`. | 1:N `Session`, `Account`; N:M `Role` vía `UserRole`; 1:1 `CustomerProfile` |
| `Session` | Sesiones activas: token, expiración, IP, user-agent. | N:1 `User` |
| `Account` | Credenciales externas (Better Auth; hoy `credential`). | N:1 `User` |
| `Verification` | Tokens de verificación/recuperación. | identifier único |
| `Role` | Roles de sistema (`SUPER_ADMIN`, `ADMIN`, `SALES`, `WAREHOUSE`, `LOGISTICS`, `ACCOUNTING`, `CUSTOMER`). | N:M `Permission` |
| `Permission` | Permisos atómicos `recurso.acción` (p. ej. `orders.update`). | — |
| `RolePermission` | Unión con decisión de acceso. | @@id([roleId, permissionId]) |
| `UserRole` | Unión usuario-rol (con `companyId` opcional para el rol cliente). | @@id([userId, roleId]) |
| `AuditLog` | Operaciones críticas: actor, acción, entidad, entityId, empresa, `before/after` (Json), IP, UA. | índices por entidad y fecha |

### 2.2 Clientes y empresas

| Entidad | Descripción | Relaciones clave |
|---|---|---|
| `Company` | Empresa cliente: razón social, nombre comercial, `taxId` único, país, moneda preferida, estado (`PENDING/APPROVED/SUSPENDED/REJECTED`), condiciones comerciales (plazo de pago, descuento global), notas internas. | 1:N users, addresses, contacts, orders, quotations, containers, invoices, documents |
| `CustomerProfile` | Extensión de usuario cliente: cargo, teléfono, contacto principal, `approvedAt`. | 1:1 `User`, N:1 `Company` |
| `Address` | Direcciones (principal/facturación/entrega), país/ciudad/código postal, `isDefault`. | N:1 `Company` |
| `Contact` | Personas de contacto de la empresa. | N:1 `Company` |

**Cardinalidad:** `User 1—1 CustomerProfile N—1 Company`; una empresa tiene muchos usuarios con roles `CUSTOMER`.

### 2.3 Catálogo

| Entidad | Descripción |
|---|---|
| `Category` | Jerárquica (auto-relación `parentId`), slug único, orden, activa. |
| `Brand` | Marca con slug y logo opcional. |
| `Product` | SKU único, nombre, slug, descripción, categoría, marca, proveedor principal, estado (`DRAFT/ACTIVE/ARCHIVED/DISCONTINUED`), moneda base, `basePrice` (unitario), `unitsPerBulk`, `bulkPrice`, `volumePerBulkM3`, `weightPerBulkKg`, dimensiones, `minOrderQty` + `minOrderUnit`, `availableForOrder`, `deletedAt`. Índices de búsqueda y filtros. |
| `ProductImage` | Imágenes con `storageKey` S3, `isPrimary`, orden. |
| `ProductVariant` | Variantes con SKU propio, atributos Json, delta de precio. |
| `ProductUnit` | **Unidades de venta y equivalencias**: `unitType` (`UNIT/BOX/PACKAGE/BULK`), `unitsPerUnit` (equivalencia en unidades base: caja de 24 → 24), `price`, `volumeM3`, `weightKg`, `isDefault`. 1:N por producto. |
| `ProductFeature` | Características clave/valor para filtros. |
| `Supplier` | Proveedor interno: código, razón social, país/ciudad, contactos, moneda, condiciones de compra, `leadTimeDays`, estado, notas. |
| `SupplierProduct` | Producto suministrado: SKU del proveedor, precio de compra, moneda, MOQ, lead time propio, preferido. @@unique([supplierId, productId]). **No es stock**: es disponibilidad estimada. |
| `PriceList` | Lista de precios: nombre, tipo (`DEFAULT/GROUP/CUSTOMER`), moneda, vigencia, activa. |
| `PriceListCompany` | Asignación de lista a empresa (para tipo CUSTOMER/GROUP). |
| `ProductPrice` | Precio por producto (y variante) dentro de una lista, con cantidad mínima y descuento. |

**Resolución de precio (orden):** precio específico por cliente (lista CUSTOMER asignada) → lista por grupo → lista DEFAULT → `Product.basePrice`. Cantidad mínima y descuentos por tramo en `ProductPrice.minQty`.

### 2.4 Comercio (carrito, pedidos, cotizaciones)

| Entidad | Descripción |
|---|---|
| `Cart` | Carrito activo por usuario (`status ACTIVE/CONVERTED`), moneda. 1:N `CartItem`. |
| `CartItem` | Producto/variante + `unitType` + cantidad comercial; snapshot de nombre/SKU/precio; importes, volumen y peso calculados al agregar/actualizar (servidor). |
| `Order` | Pedido formal: `code` único, empresa, creador, `status` (máquina de estados), origen (`DIRECT/FROM_QUOTATION/FROM_CONTAINER`), referencias a cotización/contenedor, totales (subtotal, impuestos, descuentos, gastos extra, total), volumen/peso, dirección de entrega, condiciones de pago, notas cliente/internas, fechas clave. |
| `OrderItem` | Líneas con **snapshot inmutable** (SKU, nombre, embalaje, precio unitario, tasa de impuesto) y volúmenes/pesos. |
| `OrderStatusHistory` | Cada cambio: estado anterior/nuevo, usuario, nota, fecha. |
| `Quotation` | Cotización: `code`, empresa, pedido asociado opcional, `status` (`DRAFT/SENT/ACCEPTED/REJECTED/EXPIRED/CANCELLED`), vigencia, condiciones, totales, fechas de envío/aceptación/rechazo. Al **aceptarse** se congela (`version` + copia Json completa) y sus ítems se vuelven inmutables. |
| `QuotationItem` | Líneas con snapshot igual que pedidos. |

### 2.5 Contenedores (comercial ≠ físico)

| Entidad | Descripción |
|---|---|
| `ContainerType` | Tipos configurables (`20FT`, `40FT`, `40HC`, …): capacidad nominal, **capacidad útil de planificación** (m³), payload máximo (kg), dimensiones internas, peso tara, activo. |
| `CustomerContainer` | **Contenedor comercial** (borrador de compra del cliente): nombre, tipo, estado (`DRAFT/SENT/CONVERTED/ARCHIVED`), volumen/peso/valor calculados, ocupación %. |
| `CustomerContainerItem` | Líneas del borrador con snapshot y cálculos. |
| `PhysicalContainer` | **Contenedor marítimo real**: código/contenedor Nº, sello, tipo, transportista, envío asociado, almacén de carga, estado operativo, booking. Gestionado por logística. |
| `PhysicalContainerItem` | Mercancía cargada (puede provenir de **varios clientes/pedidos**): referencia a order/orderItem/shipmentItem, cantidades y volúmenes; `companyId` para consolidados. |
| `LoadPlan` / `LoadPlanItem` | Plan de carga por contenedor físico con volúmenes/pesos planificados y estado. |

### 2.6 Compras e inventario

| Entidad | Descripción |
|---|---|
| `PurchaseOrder` | OC a proveedor: `code`, proveedor, estado (`DRAFT/SENT/CONFIRMED/PARTIAL/RECEIVED/CLOSED/CANCELLED`), moneda, totales, fechas (orden/espera/recepción), OC origen (pedido), notas. |
| `PurchaseOrderItem` | Cantidades pedidas/recibidas/dañadas, costo unitario, moneda. |
| `Warehouse` | Almacén: código, nombre, dirección, activo. |
| `WarehouseLocation` | Ubicación (@@unique([warehouseId, code])). |
| `Stock` | Existencia por producto/almén/ubicación: `quantityOnHand`, `quantityReserved`, `quantityDamaged`. **Único lugar con stock físico.** |
| `StockMovement` | **Libro mayor**: tipo (`IN/OUT/TRANSFER/ADJUSTMENT/DAMAGE`), origen/destino, referencia (OC/pedido/ajuste), cantidad, costo, motivo, usuario, fecha. El stock solo cambia mediante movimientos (misma transacción). |

### 2.7 Logística

| Entidad | Descripción |
|---|---|
| `Carrier` | Transportista: código, nombre, modalidad (`SEA/AIR/LAND`), contactos. |
| `Shipment` | Envío: `code`, empresa, estado (estados configurables: `PREPARATION → CONSOLIDATION → LOADING → DEPARTURE → IN_TRANSIT → PORT_ARRIVAL → CUSTOMS → RELEASED → LOCAL_DELIVERY → DELIVERED`), origen/destino, contenedor físico, ETD/ETA reales, volumen/peso totales, seguimiento. |
| `ShipmentItem` | Mercancía del envío (snapshot, referencia a pedido). |
| `ShipmentEvent` | Eventos con fecha, estado, descripción, ubicación; alimenta la línea de tiempo del cliente. |

### 2.8 Finanzas

| Entidad | Descripción |
|---|---|
| `Invoice` | Factura: `code`, empresa, pedido, estado (`ISSUED/PARTIALLY_PAID/PAID/OVERDUE/CANCELLED`), fechas emisión/vencimiento, totales e impuestos, `paidTotal` y `balance` recalculados con cada pago. |
| `InvoiceItem` | Líneas con snapshot e impuesto. |
| `Payment` | Pago manual: método (`BANK_TRANSFER/…`), importe, moneda, fecha, referencia, comprobante (`Document`), usuario registrador, estado (`PENDING/CONFIRMED/REJECTED`). Parciales permitidos. |
| `Expense` | Gasto: categoría (`OPERATIONAL/TRANSPORT/WAREHOUSING/CUSTOMS/OTHER`), descripción, proveedor/envío asociado, importe, moneda, comprobante. |

### 2.9 Documentos, notificaciones y configuración

| Entidad | Descripción |
|---|---|
| `Document` | Centro documental: tipo (`QUOTATION/INVOICE/PAYMENT_RECEIPT/PURCHASE_ORDER/PACKING_LIST/BILL_OF_LADING/CERTIFICATE/CUSTOMS_DOC/OTHER`), `storageKey`, mime, tamaño, versión, `accessLevel` (`CUSTOMER/INTERNAL`), referencias a empresa/pedido/cotización/envío/factura/OC, `deletedAt`. |
| `DocumentVersion` | Historial de versiones del documento. |
| `Notification` | Notificación interna por usuario/empresa: tipo, título, cuerpo, entidad referida, `isRead`/`readAt`. |
| `NotificationPreference` | Preferencias por tipo de evento y canal (in-app hoy; email/WhatsApp preparado). |
| `Setting` | Configuración clave/valor Json: visibilidad de precios, datos de empresa, parámetros de negocio. |
| `Currency` | Monedas activas, símbolo, decimales, tasa respecto a moneda base, actualización. |
| `Country` | Catálogo de países ISO activos. |
| `TaxRate` | Impuestos configurables por país/aplicación (sin inventar normativa). |
| `PaymentMethod` | Métodos de pago habilitados. |
| `ShipmentStatusType` | Estados logísticos configurables (orden, etiqueta, color). |
| `ContactMessage` | Mensajes del formulario de contacto con estado de atención. |

---

## 3. Diagrama relacional (resumen)

```text
User ─1:1─ CustomerProfile ─N:1─ Company ─┬─1:N─ Order ─1:N─ OrderItem (snapshot)
                                          ├─1:N─ Quotation ─1:N─ QuotationItem
                                          ├─1:N─ CustomerContainer ─1:N─ Items
                                          ├─1:N─ Invoice ─1:N─ Items ─1:N─ Payment
                                          └─1:N─ Shipment ─1:N─ ShipmentEvent
Product ─┬─1:N─ ProductUnit (equivalencias)   Cart ─1:N─ CartItem ─N:1─ Product
         ├─1:N─ ProductImage/Variant/Feature Supplier ─N:M─ Product (SupplierProduct, precio compra)
         ├─N:1─ Category (jerárquica)        PriceList ─1:N─ ProductPrice (minQty, desc.)
         └─N:1─ Brand
ContainerType ─1:N─ CustomerContainer · PhysicalContainer ─1:N─ PhysicalContainerItem
PurchaseOrder ─1:N─ Items ─(recepción)→ StockMovement ─1:N─ Stock (producto/almacén/ubicación)
Document (S3 metadata) ←─ Payment.receipt · Invoice.pdf · Shipment.docs · Quotation.pdf
AuditLog · Notification · Setting · Currency · TaxRate · Country
```

---

## 4. Reglas transaccionales destacadas

1. **Checkout (carrito → pedido):** validar mínimos/múltiplos/disponibilidad y precios en servidor dentro de la transacción; crear `Order` + `OrderItem` (snapshot) + primer `OrderStatusHistory` + notificación; marcar carrito `CONVERTED`.
2. **Aceptación de cotización:** congelar cotización (snapshot Json + versión), crear pedido con ítems desde la cotización, historial y notificación.
3. **Movimiento de stock:** insertar `StockMovement` y actualizar `Stock` (upsert) en la misma transacción; bloqueo por fila (`SELECT … FOR UPDATE` en SQL crudo) para evitar carreras.
4. **Registro de pago:** insertar `Payment`, recalcular `paidTotal`/`balance`/estado de la factura con sumas dentro de la transacción.
5. **Recepción de OC:** por línea, cantidades recibidas/dañadas; genera `StockMovement IN` y actualiza `PurchaseOrderItem`; estado de OC `PARTIAL/RECEIVED` según líneas.

## 5. Índices principales (resumen)

- `Product(sku unique, slug unique, name, categoryId, brandId, status, availableForOrder)`, búsqueda de texto: índice GIN sobre columna generada `tsvector` (nombre+descripción).
- `Order(companyId, status, createdAt)`, `Order(code unique)`; `OrderStatusHistory(orderId, createdAt)`.
- `Quotation(companyId, status)`, `Invoice(companyId, status, dueDate)`, `Payment(invoiceId)`.
- `Stock(productId, warehouseId, locationId) unique parcial`; `StockMovement(productId, createdAt)`.
- `AuditLog(entityType, entityId, createdAt)`; `Notification(userId, isRead, createdAt)`.
- `Document(companyId, type)`, `CustomerContainer(companyId, status)`, `Shipment(companyId, status)`.
