# UI_UX_SPEC — Sistema de diseño e inventario de pantallas

**Versión:** 1.0 — Fase 1 · Estilo: profesional, minimalista y comercial. Transmite confianza, orden y transparencia. Identidad original "Andinex" (sin copiar la identidad de la referencia).

---

## 1. Tokens de diseño

| Token | Valor | Uso |
|---|---|---|
| `--color-primary` | `#0B3B5C` (azul marino profundo) | cabeceras, sidebar, botones primarios |
| `--color-primary-600/700` | `#12517D` / `#0A3050` | hover, estados activos |
| `--color-accent` | `#E8A33D` (ámbar) | CTA secundarios, indicadores de volumen |
| `--color-bg` | `#F4F6F8` | fondo general |
| `--color-surface` | `#FFFFFF` | tarjetas, tablas, paneles |
| `--color-border` | `#DCE3EA` | bordes y separadores |
| `--color-text` | `#1B2733` · secundario `#5A6B7B` | tipografía |
| Estados | verde `#2E7D5B` · rojo `#C0392B` · ámbar `#B9770E` · azul info `#2563EB` | badges de estado |
| Tipografía | Inter / system-ui; display 28–40 px, cuerpo 14–16 px, tablas 13–14 px | jerarquía clara |
| Radios | 8 px (cards) · 6 px (controles) | — |
| Espaciado | escala 4/8/12/16/24/32/48 | — |
| Breakpoints | `≥1280` escritorio · `768–1279` tablet · `<768` móvil (sidebar → drawer) | responsive |

Principios: una acción primaria por vista; tablas densas con sticky header; números monoespaciados/tabulares en importes; nunca color como único portador de información (badge con texto).

## 2. Inventario de pantallas — sitio público

| Ruta | Contenido |
|---|---|
| `/` | Cabecera (logo, navegación, buscador, cuenta, carrito), hero con propuesta de valor, categorías destacadas, productos destacados, proceso de abastecimiento (4 pasos), ventajas, marcas, FAQ (acordeón), contacto, footer completo |
| `/catalogo` | Sidebar de filtros (categoría, marca, proveedor, precio, disponibilidad, características) + grid de tarjetas + orden + paginación; chips de filtros activos |
| `/producto/[slug]` | Galería, precio según visibilidad, selector de unidad comercial (unidad/caja/bulto) con tabla de precios y volúmenes, mínimos, disponibilidad estimada y stock agregado, características, variantes, CTAs "Agregar al carrito" / "Agregar a contenedor" |
| `/categorias/[slug]` · `/marcas/[slug]` | Listado filtrado por esa categoría/marca |
| `/contacto` · `/ayuda` | Formulario validado (Zod + RHF), FAQ, medios de contacto |
| `/login` · `/registro` | Formularios con validación y mensajes claros; registro crea usuario+empresa con estado `PENDING` |

**Tarjeta de producto (mayorista):** foto, nombre, SKU, marca/categoría, precio (o "Precio a consultar"), unidad de venta, uds/bulto, volumen/bulto (ft³ y m³), disponibilidad, botones detalle/carrito.

## 3. Inventario de pantallas — portal de cliente (`(customer)`)

Layout: sidebar de navegación + encabezado con campana de notificaciones; colapsa a drawer en móvil; tarjetas KPI y accesos rápidos.

| Ruta | Contenido |
|---|---|
| `/dashboard` | KPIs (pedidos activos, cotizaciones pendientes, contenedores guardados, envíos en tránsito, facturas pendientes, total compras), últimos movimientos, accesos rápidos |
| `/pedidos` · `/pedidos/[id]` | Listado con búsqueda/estado; detalle con ítems (snapshot), totales, documentos y línea de tiempo de estados |
| `/cotizaciones` · `/cotizaciones/[id]` | Listado por estado; detalle con condiciones y vencimiento; aceptar/rechazar cuando `SENT` |
| `/contenedores` · `/contenedores/[id]` | Lista de borradores (estado, ocupación, valor); **constructor**: selección de tipo con capacidades, agregar productos, tabla de líneas, medidor de ocupación con advertencias (≥90 %, >100 %, peso), totales (volumen, peso, valor), guardar/duplicar/enviar cotización/convertir en pedido |
| `/carrito` | Líneas con selector de unidad y cantidad, validación de mínimos en línea, totales (subtotal, impuestos, volumen, peso), CTAs "Solicitar cotización" y "Confirmar pedido" |
| `/envios` · `/envios/[id]` | Tarjetas de envío con estado actual y línea de tiempo de eventos logísticos |
| `/facturas` · `/facturas/[id]` | Listado con saldo; detalle con ítems y pagos; registrar pago con comprobante |
| `/cuenta` | Perfil de empresa (datos fiscales, condiciones), contactos, direcciones (ABM con predeterminada), preferencias de notificación |

## 4. Inventario de pantallas — panel administrativo (`/admin`)

Layout independiente: sidebar oscuro con módulos agrupados, cabecera con búsqueda global y usuario; tablas TanStack con búsqueda, filtros, orden y paginación; formularios en diálogos/paneles con Zod; confirmación en acciones destructivas; historial en paneles de detalle.

| Ruta | Contenido |
|---|---|
| `/admin` | KPIs (ventas del período, pedidos pendientes/confirmados, cotizaciones pendientes, clientes activos, productos disponibles, compras, volumen gestionado, envíos en tránsito, facturas pendientes, pagos recibidos, gastos), gráficos de evolución y comparación, operaciones recientes |
| `/admin/productos[/:id]` | Tabla (SKU, nombre, categoría, marca, precio, unidad, disponibilidad, estado); formulario completo (unidades comerciales, volúmenes, mínimos, imágenes, variantes, características) |
| `/admin/categorias` · `/admin/marcas` | ABM y jerarquía |
| `/admin/clientes[/:id]` | Tabla de empresas con estado; detalle: datos fiscales, contactos, direcciones, condiciones, historial (pedidos/cotizaciones/facturas/pagos), notas internas, aprobar/suspender |
| `/admin/usuarios` | ABM de usuarios internos, roles, activación |
| `/admin/proveedores[/:id]` | Ficha comercial, contactos, condiciones, lead time, productos suministrados con costo, documentos, historial |
| `/admin/listas-precios` | ABM de listas (DEFAULT/GROUP/CUSTOMER), vigencias, tramos por cantidad, asignación a empresas |
| `/admin/pedidos[/:id]` | Tabla global; detalle con ítems snapshot, cambio de estado conforme a máquina de estados, notas internas, historial completo, documentos, generar OC |
| `/admin/cotizaciones[/:id]` | Tabla; editor de líneas/descuentos/gastos/condiciones/vencimiento; enviar, PDF, registrar aceptación/rechazo |
| `/admin/compras[/:id]` | Tabla de OC; creación desde pedidos confirmados o manual; recepción por línea con diferencias/dañados; adjuntos |
| `/admin/inventario` | Existencias por almacén/ubicación; movimientos (libro mayor); ajustes/transferencias con motivo; dañados |
| `/admin/almacenes` | ABM almacenes y ubicaciones |
| `/admin/logistica` | Contenedores físicos (sello, booking, estado, mercancía consolidada), planes de carga, envíos con eventos y documentación |
| `/admin/finanzas` | Facturas (emisión, saldo), pagos (confirmar/rechazar, comprobantes), gastos por categoría |
| `/admin/documentos` | Centro documental con filtros por tipo/entidad/empresa; subida con URL prefirmada |
| `/admin/reportes` | Ventas por período/cliente/categoría, top productos, conversión de cotizaciones, volumen logístico, cobranzas |
| `/admin/configuracion` | Datos de empresa, monedas/tasas, impuestos, tipos de contenedor y capacidades, visibilidad de precios (radio), estados de pedido/logística, métodos de pago, plantillas |
| `/admin/auditoria` | Registro de operaciones críticas con actor, entidad, antes/después, IP y fecha |

## 5. Estados de interfaz (obligatorios en toda vista)

- **Carga:** skeleton en tablas/cards; deshabilitar CTA mientras se procesa (Server Action `useFormStatus`).
- **Vacío:** ilustración/lucide simple + explicación + CTA de acción (p. ej. "No hay contenedores guardados — Crear contenedor").
- **Error:** banner por vista y mensajes por campo; código de error del envelope mapeado a texto claro en español; reintentable.
- **Éxito:** toast breve + actualización de la vista (revalidate).
- **Confirmación:** diálogo para acciones destructivas o financieras (cancelar pedido, anular factura, ajuste de stock).

## 6. Accesibilidad y detalles

- Contraste AA en textos y badges; foco visible; navegación por teclado en tablas y diálogos.
- `aria-label` en botones icónicos; labels asociados en formularios.
- Tabla envuelta en contenedor con scroll horizontal en móvil; jamás romper el layout con anchos fijos.
- Importes y volúmenes con `font-variant-numeric: tabular-nums`; unidades siempre explícitas (USD, m³, ft³, kg).
- Imágenes con `next/image` y tamaños responsivos; lazy loading fuera del viewport.
