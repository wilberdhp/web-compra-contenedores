# PROJECT_SPEC — Plataforma B2B de Comercio Mayorista, Abastecimiento e Importaciones

**Proyecto:** Andinex (identidad visual original; Riclar se usa solo como referencia funcional, sin copiar marca, textos ni diseño).
**Versión del documento:** 1.0 — Fase 1 (Análisis y arquitectura)
**Fecha:** 2026-12-13

---

## 1. Visión del producto

Andinex es una plataforma B2B de abastecimiento mayorista e importaciones. Permite a comerciantes y empresas:

1. Explorar un catálogo mayorista con unidades de venta comerciales (unidad, caja, paquete, bulto).
2. Preparar compras por volumen y calcular cuánto espacio ocuparían en un contenedor (constructor de contenedores comerciales).
3. Solicitar cotizaciones y convertirlas en pedidos formales.
4. Seguir sus operaciones: estado del pedido, consolidación, tránsito marítimo, despacho y entrega, facturas y pagos.

En paralelo, la empresa operadora dispone de un panel administrativo integral: clientes, proveedores, productos, precios, compras, inventario, contenedores físicos, logística, facturación, pagos, gastos, documentos, reportes y auditoría.

**Principio rector:** no es una tienda minorista. Toda la lógica de compra gira en torno a unidades comerciales, volúmenes, mínimos de compra, cotización y logística de consolidación.

---

## 2. Usuarios y roles

| Rol | Área | Descripción |
|---|---|---|
| Visitante | Público | Explora catálogo y contenido; según configuración puede no ver precios. |
| Cliente | Público + Portal | Usuario vinculado a una empresa; compra, cotiza, arma contenedores, sigue envíos. |
| Vendedor | Admin | Atiende pedidos/cotizaciones, administra clientes comerciales. |
| Almacenista | Admin | Inventario: existencias, movimientos, recepciones. |
| Logística | Admin | Contenedores físicos, planes de carga, envíos y seguimiento. |
| Contabilidad | Admin | Facturas, pagos, gastos, documentos financieros. |
| Administrador | Admin | Configuración general y administración de todos los módulos. |
| Superadministrador | Admin | Acceso total; único que gestiona roles de máxima autoridad. |

Un usuario pertenece como máximo a una empresa (como cliente) y puede tener además un rol interno (p. ej. un vendedor también es usuario interno). El aislamiento de datos por empresa se aplica en el backend en toda consulta del portal.

---

## 3. Alcance funcional — requisitos por módulo

### 3.1 Sitio público y portal comercial (RF-01 … RF-18)

- **RF-01 Inicio:** propuesta de valor, categorías destacadas, productos destacados, proceso de abastecimiento, ventajas, FAQ, contacto, footer completo.
- **RF-02 Catálogo:** tarjetas con foto, nombre, SKU, marca, categoría, precio (según visibilidad configurada), unidad de venta, cantidad por bulto, volumen por bulto, disponibilidad y acciones (detalle / agregar al carrito).
- **RF-03 Categorías:** navegación jerárquica (categoría → subcategoría), páginas de categoría.
- **RF-04 Marcas:** página por marca con sus productos.
- **RF-05 Detalle de producto:** galería, descripción, características, variantes, tabla de unidades comerciales con precios y volúmenes, mínimos de compra, disponibilidad estimada y stock físico (el stock físico solo se expone de forma agregada).
- **RF-06 Buscador:** búsqueda de texto libre (nombre, SKU, marca) en cabecera, con resultados paginados.
- **RF-07 Filtros avanzados:** categoría, marca, proveedor, rango de precio, disponibilidad, características; combinables con búsqueda y ordenamiento.
- **RF-08 Registro e inicio de sesión:** alta de usuario + empresa (datos fiscales), verificación de correo, recuperación de contraseña; sesión persistente.
- **RF-09 Portal privado:** dashboard con navegación lateral, indicadores y accesos rápidos; responsive.
- **RF-10 Carrito mayorista:** persistente en base de datos, unidades comerciales seleccionables, mínimos y múltiplos validados, subtotal, impuestos, volumen y peso totales, precios especiales, conversión a pedido o a solicitud de cotización.
- **RF-11 Constructor de contenedores comerciales:** borradores del cliente con tipo de contenedor, productos, cantidades, ocupación %, peso, valor, advertencias; guardar, editar, duplicar, solicitar cotización o convertir en pedido. Separado del contenedor físico (RF-33).
- **RF-12 Solicitudes de cotización:** desde carrito o contenedor; seguimiento del estado; aceptación o rechazo de la propuesta emitida.
- **RF-13 Gestión de pedidos:** listado, detalle con líneas e historial de estados, documentos asociados.
- **RF-14 Seguimiento de operaciones:** envíos asociados al cliente con línea de tiempo de eventos logísticos.
- **RF-15 Perfil de empresa:** datos fiscales y comerciales, contactos, condiciones comerciales visibles.
- **RF-16 Direcciones de entrega:** alta, edición, baja y dirección por defecto.
- **RF-17 Notificaciones:** campana interna con estados de lectura; preferencias por tipo de evento.
- **RF-18 Centro de ayuda y contacto:** FAQ, formulario de contacto con validación.

### 3.2 Panel administrativo (RF-19 … RF-39)

- **RF-19 Dashboard:** ventas del período, pedidos pendientes/confirmados, cotizaciones pendientes, clientes activos, productos disponibles, compras a proveedores, volumen gestionado, envíos en tránsito, facturas pendientes, pagos recibidos, gastos; gráficos de evolución y comparación; operaciones recientes. Todos los indicadores provienen de consultas reales agregadas.
- **RF-20 Usuarios y permisos:** CRUD de usuarios internos, asignación de roles, activación/desactivación.
- **RF-21 Empresas y clientes:** alta, revisión y aprobación de empresas, datos fiscales, notas internas, condiciones comerciales, historial (pedidos, cotizaciones, facturas, pagos, documentos).
- **RF-22 Productos:** CRUD completo con unidades comerciales, imágenes, variantes, características, mínimos, volúmenes/pesos, estados (borrador/activo/archivado/descontinuado); borrado lógico.
- **RF-23 Categorías y marcas:** CRUD y jerarquía de categorías.
- **RF-24 Proveedores:** ficha comercial, contactos, condiciones, lead time, productos suministrados con precio de compra, documentos, historial de compras, estado.
- **RF-25 Listas de precios:** listas generales, por grupo o por cliente, vigencias, descuentos, precios por cantidad, monedas; precios específicos por cliente.
- **RF-26 Pedidos:** revisión, cambio de estado conforme a la máquina de estados, notas internas, historial completo (usuario, fecha, observación).
- **RF-27 Cotizaciones:** creación, edición de precios/cantidades/descuentos/gastos, condiciones, vencimiento, PDF, envío al cliente, registro de aceptación/rechazo; inmutabilidad tras aceptación (snapshot).
- **RF-28 Compras:** órdenes de compra a proveedor generadas desde pedidos confirmados o manualmente; recepciones totales/parciales; diferencias y dañados; documentos adjuntos.
- **RF-29 Inventario:** almacenes y ubicaciones, existencias, entradas, salidas, transferencias, ajustes, dañados; cada cambio de stock genera movimiento histórico (libro mayor).
- **RF-30 Almacenes:** CRUD de almacenes y ubicaciones con capacidades de referencia.
- **RF-31 Contenedores físicos:** registro de contenedor marítimo real, número de sello, tipo, estado, mercancía asignada (consolidable entre clientes), planes de carga.
- **RF-32 Logística y envíos:** operaciones de envío con transportista, origen/destino, fechas, eventos configurables, documentación, cálculo de volumen/peso; seguimiento visible solo para el cliente propietario.
- **RF-33 Facturas:** emisión con numeración, ítems, impuestos, descuentos, gastos, saldo pendiente, estados.
- **RF-34 Pagos:** modelo manual (transferencia bancaria), comprobante adjunto, pagos parciales, saldo calculado automáticamente; arquitectura preparada para pasarela futura.
- **RF-35 Gastos:** categorías (operativo, transporte, almacenaje, aduana, otros), proveedor, envío asociado, comprobante.
- **RF-36 Documentos:** centro documental con generación y adjuntos (cotización, factura, comprobante, OC, packing list, BL, certificados, aduana, otros), versiones, control de acceso por empresa.
- **RF-37 Notificaciones:** emisión por eventos clave, plantillas, canal interno (email/WhatsApp como integración futura).
- **RF-38 Reportes:** ventas por período/cliente/categoría, top productos, desempeño de cotizaciones, volumen logístico gestionado, cobranzas.
- **RF-39 Configuración y auditoría:** datos de empresa, monedas y tasas, impuestos, tipos de contenedor y capacidades, visibilidad de precios, estados configurables, métodos de pago; auditoría de operaciones críticas con actor, entidad, antes/después, IP y fecha.

---

## 4. Requisitos no funcionales (RNF)

- **RNF-01 Seguridad:** autenticación con hashing moderno, sesiones en BD, autorización por permisos en servidor en cada operación, protección IDOR, aislamiento por empresa, rate limiting en login/registro/contacto, validación Zod en todos los límites de entrada, auditoría.
- **RNF-02 Exactitud monetaria:** `Decimal` en BD y aritmética decimal en servidor; nunca `Float`. Moneda siempre explícita.
- **RNF-03 Unidades normalizadas:** volumen interno en m³, peso en kg, longitud en cm; conversión ft³↔m³ en el límite de entrada/salida.
- **RNF-04 Trazabilidad:** historial de estados de pedidos y envíos; libro mayor de inventario; auditoría de operaciones críticas; snapshots de precio en pedidos/cotizaciones.
- **RNF-05 Rendimiento:** listados paginados con índices; RSC con consultas selectivas; consultas agregadas para dashboards; imágenes optimizadas vía CDN de almacenamiento S3-compatible.
- **RNF-06 Disponibilidad y despliegue:** Docker, app stateless, PostgreSQL administrado, Redis para colas, worker independiente para tareas diferidas (PDF, correos, importaciones).
- **RNF-07 Usabilidad:** responsive (móvil/tablet/escritorio), estados de carga/vacío/error, mensajes de validación claros, confirmaciones en acciones destructivas.
- **RNF-08 Mantenibilidad:** módulos de negocio con service/repository/schemas/types/permissions, tipado estricto, pruebas de reglas críticas (Vitest) y E2E (Playwright).
- **RNF-09 Cumplimiento fiscal:** impuestos y documentos fiscales parametrizables por país; el sistema no inventa obligaciones fiscales.
- **RNF-10 Datos:** migraciones versionadas; seed reproducible; borrado lógico para registros comerciales/financieros históricos.

---

## 5. Análisis de dependencias y contradicciones detectadas

1. **Contenedor comercial vs. contenedor físico:** el prompt exige separarlos. Se modelan entidades independientes (`CustomerContainer` vs `PhysicalContainer` + `LoadPlan` + `Shipment`); la conversión comercial→logística se registra como referencia, no como misma entidad.
2. **Disponibilidad de proveedor vs. stock físico:** el catálogo puede mostrar "disponibilidad estimada" (proveedor/lead time) mientras el stock real vive por almacén. Se distinguen en el modelo (`SupplierProduct` vs `Stock`) y en la UI con etiquetas distintas.
3. **Visibilidad de precios vs. catálogo público:** configurable (`PUBLIC / REGISTERED / APPROVED_ONLY`), con valor inicial `APPROVED_ONLY`. El catálogo público debe renderizar "precio a consultar" sin romper filtros de precio (en ese modo, el filtro por rango de precio se oculta a quienes no pueden ver precios).
4. **Cotización inmutable vs. catálogo vivo:** los ítems de cotización/pedido guardan snapshot (SKU, nombre, embalaje, precio, moneda, volúmenes); cambios posteriores del catálogo no los alteran.
5. **Carrito por usuario vs. por empresa:** el carrito es del usuario; los precios especiales y condiciones son de la empresa. El pedido queda a nombre de la empresa con el usuario creador.
6. **Pagos manuales vs. saldo:** el saldo se recalcula transaccionalmente al registrar cada pago; no se edita a mano.
7. **Estados configurables vs. máquina de estados del código:** los estados logísticos son configurables en catálogo; el flujo de pedidos usa una máquina de estados fija validada en el servicio de dominio (transiciones permitidas en BD+código).
8. **Tareas pesadas:** generación de PDF, envío de correos y procesamiento de archivos van a cola (Redis/BullMQ + worker); nunca dentro del request HTTP.

---

## 6. MVP y fases posteriores

**MVP (Fases 1–6 del roadmap):** autenticación + RBAC, catálogo con filtros, registro/aprobación de empresas, carrito persistente, constructor de contenedores comerciales, cotizaciones y pedidos con historial, portal de cliente, panel admin (dashboard, productos, clientes, pedidos, cotizaciones), notificaciones internas, configuración esencial.

**Post-MVP:** compras e inventario completo (Fase 8), logística con contenedores físicos y planes de carga (Fase 9), facturación/pagos/gastos (Fase 9), centro documental con S3, email/WhatsApp, reportes avanzados, pasarela de pagos, pruebas E2E completas.

---

## 7. Fuera de alcance (v1)

- Marketplace abierto de proveedores (los proveedores los administra internamente la empresa).
- Pagos en línea con pasarela (solo modelo manual, preparado para extensión).
- App móvil nativa (la web es responsive).
- Facturación electrónica específica de un país (se deja parametrizada, sin inventar normativa).
