# PROMPT MAESTRO — Plataforma B2B de Comercio Mayorista, Abastecimiento e Importaciones

## 1. Rol y objetivo

Actúa como un equipo senior de desarrollo de software compuesto por arquitectos de software, desarrolladores Full Stack, especialistas en UX/UI, diseñadores de bases de datos y analistas de procesos comerciales y logísticos.

Tu objetivo es diseñar y desarrollar una aplicación web Full Stack inspirada en el modelo de negocio de **[Riclar](https://www.riclar.com)**.

La aplicación será una plataforma de comercio mayorista B2B que permitirá a empresas y comerciantes explorar productos, preparar compras al por mayor, crear solicitudes de cotización, organizar mercancías por volumen y gestionar pedidos relacionados con procesos de abastecimiento, consolidación, importación y transporte.

No desarrolles una tienda online minorista convencional. La plataforma debe estar orientada a operaciones comerciales mayoristas y a la gestión integral del proceso de compra y distribución.

Utiliza Riclar como referencia funcional y de experiencia de usuario. No copies su código, marca, textos, imágenes, identidad visual ni elementos protegidos. Crea una identidad visual original y una arquitectura propia.

El resultado debe ser una aplicación real, funcional, segura, escalable y preparada para producción. No construyas solamente una demostración visual.

---

# 2. Arquitectura tecnológica

Utiliza una arquitectura Full Stack basada principalmente en Next.js.

### Stack principal

- **Frontend y backend:** Next.js con App Router.
- **Lenguaje:** TypeScript con tipado estricto.
- **Base de datos:** PostgreSQL.
- **ORM:** Prisma.
- **Autenticación:** Better Auth.
- **Estilos:** Tailwind CSS.
- **Componentes UI:** shadcn/ui.
- **Validaciones:** Zod.
- **Formularios:** React Hook Form.
- **Estado global:** Zustand, únicamente cuando sea necesario.
- **Tablas:** TanStack Table.
- **Gráficos:** Recharts.
- **Almacenamiento:** Cloudflare R2 o un servicio compatible con S3.
- **Pruebas:** Vitest y Playwright.
- **Despliegue:** Docker y una plataforma compatible con Next.js y PostgreSQL.
- **Entorno:** Bun

### Criterios arquitectónicos

Utiliza Next.js como aplicación Full Stack:

- React Server Components para las vistas que consultan datos.
- Server Actions para operaciones internas que encajen con este mecanismo.
- Route Handlers para APIs REST, integraciones y operaciones que requieran contratos HTTP.
- Servicios de dominio para centralizar las reglas de negocio.
- Prisma exclusivamente en el servidor.
- Zod para validar los datos en los límites de entrada.
- Autorización en cada operación protegida, no solamente en el frontend.

Organiza el proyecto por módulos de negocio. Evita colocar toda la lógica en componentes, páginas o Server Actions.

No implementes microservicios inicialmente. Mantén una aplicación modular y separa los procesos asíncronos mediante workers cuando sea necesario.

Para tareas pesadas o diferidas, contempla Redis y BullMQ con un worker independiente. No ejecutes procesos largos dentro de las solicitudes HTTP.

---

# 3. Estructura general de la aplicación

La plataforma debe tener dos grandes áreas:

## A. Sitio público y portal comercial B2B

Es la interfaz que utilizan los visitantes y clientes para conocer la empresa, explorar los productos y realizar operaciones comerciales.

Debe incluir:

1. Página de inicio.
2. Catálogo de productos.
3. Categorías.
4. Marcas.
5. Detalles de productos.
6. Buscador.
7. Filtros avanzados.
8. Registro e inicio de sesión.
9. Portal privado de clientes.
10. Carrito mayorista.
11. Constructor de contenedores comerciales.
12. Solicitudes de cotización.
13. Gestión de pedidos.
14. Seguimiento de operaciones.
15. Perfil de empresa.
16. Direcciones de entrega.
17. Notificaciones.
18. Centro de ayuda y contacto.

## B. Panel administrativo

Será el centro de control de toda la operación comercial.

Debe permitir gestionar:

1. Dashboard.
2. Usuarios y permisos.
3. Empresas y clientes.
4. Productos.
5. Categorías y marcas.
6. Proveedores.
7. Listas de precios.
8. Pedidos.
9. Cotizaciones.
10. Compras.
11. Inventario.
12. Almacenes.
13. Contenedores físicos.
14. Logística y envíos.
15. Facturas y pagos.
16. Gastos.
17. Documentos.
18. Notificaciones.
19. Reportes y estadísticas.
20. Configuración general.
21. Auditoría del sistema.

Las dos áreas deben compartir la misma base de datos y las mismas reglas de negocio.

---

# 4. Diseño y experiencia de usuario

Diseña una interfaz profesional, moderna, minimalista y comercial, adecuada para una empresa internacional de abastecimiento mayorista.

La experiencia debe transmitir confianza, organización, transparencia y profesionalidad.

### Sitio público

Crear un diseño comercial con:

- Cabecera con logotipo, navegación y acceso a la cuenta.
- Barra de búsqueda de productos.
- Sección principal con propuesta de valor.
- Categorías destacadas.
- Productos destacados.
- Marcas y proveedores.
- Información sobre el proceso de abastecimiento.
- Ventajas de trabajar con la empresa.
- Sección de preguntas frecuentes.
- Formulario de contacto.
- Footer completo.

### Catálogo

Debe presentar los productos mediante tarjetas con:

- Fotografía.
- Nombre.
- SKU.
- Marca.
- Categoría.
- Precio, cuando corresponda.
- Unidad de venta.
- Cantidad por bulto o caja.
- Volumen por bulto.
- Disponibilidad.
- Botón para consultar detalles o agregar al carrito.

Implementa filtros por categoría, marca, proveedor, rango de precios, disponibilidad y características del producto.

### Portal de clientes

Utiliza un dashboard privado con navegación lateral, encabezado, indicadores y acceso rápido a las operaciones.

Debe ser completamente responsive y funcionar correctamente en escritorio, tablet y móvil.

### Panel administrativo

Debe tener una interfaz independiente del portal comercial, optimizada para gestionar grandes cantidades de información.

Utiliza:

- Sidebar con módulos.
- Dashboard con métricas.
- Tablas con filtros, búsqueda, ordenamiento y paginación.
- Formularios con validaciones.
- Diálogos de confirmación.
- Paneles de detalles.
- Indicadores de estados.
- Historial de operaciones.
- Acciones según los permisos del usuario.

Evita interfaces recargadas. Prioriza la claridad y la eficiencia operativa.

---

# 5. Catálogo y gestión de productos

Desarrolla un sistema completo de catálogo mayorista.

Cada producto debe tener como mínimo:

- ID.
- SKU.
- Nombre.
- Descripción.
- Categoría.
- Marca.
- Proveedor.
- Imágenes.
- Precio.
- Moneda.
- Unidad de venta.
- Unidades por caja o bulto.
- Precio por bulto.
- Volumen por bulto.
- Peso por bulto.
- Dimensiones.
- Cantidad mínima de compra.
- Disponibilidad.
- Estado del producto.
- Variantes.
- Características.
- Fecha de creación y modificación.

### Consideraciones comerciales

Un producto puede venderse por unidad, caja, paquete o bulto.

El sistema debe permitir definir las equivalencias entre unidades de venta.

Ejemplo ilustrativo:

- Producto: Freidora.
- Precio unitario: 24 USD.
- Unidades por bulto: 2.
- Precio por bulto: 48 USD.
- Volumen por bulto: 2,85 ft³.

Estos valores son solamente un ejemplo de cómo debe funcionar el modelo de datos.

Calcula automáticamente los importes y el volumen según las cantidades comerciales seleccionadas.

Permite administrar listas de precios, precios específicos para clientes, descuentos y monedas.

Los valores monetarios deben almacenarse utilizando tipos decimales, nunca `Float`.

---

# 6. Gestión de clientes y empresas

La plataforma debe estar orientada a empresas y comerciantes.

Cada cuenta de cliente podrá representar una empresa.

Implementa:

- Registro de clientes.
- Registro de empresas.
- Datos fiscales y comerciales.
- País.
- Dirección principal.
- Direcciones adicionales.
- Personas de contacto.
- Teléfonos.
- Correos electrónicos.
- Estado de aprobación.
- Historial de pedidos.
- Historial de cotizaciones.
- Facturas.
- Pagos.
- Documentos.
- Notas internas.
- Condiciones comerciales.

Un usuario puede pertenecer a una empresa y acceder únicamente a la información autorizada de esta.

Implementa aislamiento de datos por empresa en el backend. Nunca confíes exclusivamente en filtros o controles del frontend para proteger información de clientes.

---

# 7. Carrito mayorista

Desarrolla un carrito orientado a compras por volumen.

Debe permitir:

- Agregar productos.
- Eliminar productos.
- Cambiar cantidades.
- Seleccionar unidades, cajas o bultos.
- Calcular subtotales.
- Calcular impuestos cuando correspondan.
- Calcular volumen total.
- Calcular peso total.
- Aplicar precios especiales.
- Guardar el carrito en la base de datos.
- Recuperar el carrito al iniciar sesión.
- Convertir el carrito en una solicitud de pedido o cotización.

El carrito debe ser persistente y estar vinculado a la cuenta del cliente.

Valida cantidades mínimas, múltiplos de embalaje y disponibilidad antes de permitir la confirmación.

---

# 8. Constructor de contenedores comerciales

Esta debe ser una de las funcionalidades principales y más diferenciadoras de la aplicación.

Permite que el cliente prepare una compra agrupando diferentes productos y calculando cuánto espacio ocuparían dentro de un contenedor de referencia.

El cliente podrá:

- Crear un nuevo contenedor comercial.
- Asignarle un nombre.
- Seleccionar un tipo de contenedor.
- Agregar productos desde el catálogo.
- Modificar cantidades.
- Eliminar productos.
- Consultar el volumen ocupado.
- Consultar el peso estimado.
- Consultar el importe total.
- Guardar el borrador.
- Editar contenedores anteriores.
- Duplicar un contenedor.
- Enviar una solicitud de cotización.
- Convertirlo en una solicitud de pedido.

### Calculadora de volumen

Normaliza internamente las unidades:

- Volumen: metros cúbicos (m³).
- Peso: kilogramos (kg).
- Dinero: Decimal y moneda correspondiente.

Permite convertir ft³ a m³.

Fórmula de ocupación:

`Ocupación (%) = (Volumen ocupado / Capacidad útil) × 100`

El sistema debe mostrar:

- Volumen total.
- Capacidad de referencia.
- Espacio ocupado.
- Espacio restante.
- Porcentaje de ocupación.
- Peso total estimado.
- Valor comercial total.
- Advertencias por exceso de capacidad.

Contempla diferentes tipos de contenedores, como 20 ft, 40 ft y 40 ft High Cube.

Las capacidades deben ser configurables por administración. Los valores nominales no deben considerarse garantías de carga: también deben evaluarse el peso, las dimensiones, la distribución de carga y las restricciones logísticas.

### Importante: separar dos conceptos

No confundas un contenedor comercial creado por el cliente con un contenedor marítimo físico.

El contenedor comercial es una planificación de compra y volumen. La operación logística puede consolidar mercancías de varios clientes o dividir una compra entre diferentes envíos.

Por tanto, implementa modelos independientes para:

- Contenedor comercial o borrador del cliente.
- Contenedor físico de transporte.
- Plan de carga.
- Envío y seguimiento logístico.

El personal de logística será responsable de registrar y gestionar los contenedores físicos.

---

# 9. Pedidos y cotizaciones

Desarrolla un sistema completo de gestión comercial.

### Diferencia entre conceptos

- **Carrito:** selección temporal de productos.
- **Pedido:** solicitud formal enviada por un cliente.
- **Cotización:** propuesta comercial revisada y emitida por la empresa.

### Flujo sugerido de pedidos

`Borrador → Enviado → En revisión → Cotizado → Pendiente de aceptación → Confirmado → En procesamiento → En logística → En tránsito → Entregado`

También contempla estados alternativos:

- Rechazado.
- Cancelado.
- Pendiente de información.

El sistema debe registrar el historial de cambios de estado, con usuario, fecha, hora y observaciones.

### Cotizaciones

Permite:

- Crear cotizaciones.
- Asociarlas a pedidos.
- Modificar precios y cantidades.
- Definir descuentos.
- Definir gastos adicionales.
- Establecer condiciones comerciales.
- Establecer fecha de vencimiento.
- Agregar observaciones.
- Generar documentos PDF.
- Enviar al cliente.
- Registrar aceptación o rechazo.

Una cotización aceptada debe conservar una copia histórica e inmutable de los productos, SKU, cantidades, precios, monedas, embalajes y condiciones comerciales aprobadas.

Los cambios posteriores en el catálogo no deben modificar cotizaciones anteriores.

---

# 10. Proveedores y compras

Implementa un sistema de gestión de múltiples proveedores administrados internamente por la empresa.

No desarrolles un marketplace abierto para proveedores en la primera versión.

### Proveedores

Cada proveedor debe tener:

- Datos comerciales.
- País.
- Contactos.
- Dirección.
- Condiciones de compra.
- Monedas.
- Productos suministrados.
- Precios.
- Tiempo estimado de suministro.
- Información de contacto.
- Documentos.
- Historial de compras.
- Estado.

### Compras

El administrador podrá generar órdenes de compra a proveedores a partir de pedidos confirmados.

Permite:

- Crear órdenes de compra.
- Asociar proveedores.
- Agregar productos.
- Registrar cantidades.
- Registrar precios de compra.
- Registrar moneda.
- Controlar fechas.
- Registrar estados.
- Registrar recepción.
- Registrar diferencias.
- Registrar productos dañados o faltantes.
- Adjuntar documentos.

Distingue claramente entre disponibilidad estimada de un proveedor y stock físico disponible en un almacén.

---

# 11. Inventario y almacenes

Implementa un módulo de inventario que permita conocer dónde se encuentran físicamente los productos.

Funcionalidades:

- Crear almacenes.
- Crear ubicaciones.
- Registrar existencias.
- Consultar stock.
- Registrar entradas.
- Registrar salidas.
- Registrar transferencias.
- Registrar ajustes.
- Controlar productos dañados.
- Consultar movimientos.
- Consultar historial.
- Asociar mercancías a operaciones logísticas.

Cada movimiento debe generar un registro histórico.

No permitas modificar directamente las existencias sin registrar el movimiento correspondiente.

---

# 12. Logística y seguimiento de envíos

Desarrolla un módulo para administrar las operaciones logísticas.

Debe permitir:

- Crear operaciones de envío.
- Asociar pedidos.
- Asociar clientes.
- Registrar transportistas.
- Crear contenedores físicos.
- Asignar mercancías.
- Registrar fechas.
- Registrar origen y destino.
- Calcular peso.
- Calcular volumen.
- Adjuntar documentación.
- Registrar eventos logísticos.
- Consultar seguimiento.

### Estados logísticos sugeridos

- Preparación.
- Consolidación.
- Carga.
- Salida.
- En tránsito.
- Llegada al puerto.
- Despacho aduanero.
- Liberado.
- Entrega local.
- Entregado.

Los estados deben ser configurables y el sistema debe mantener un historial de eventos.

En el portal de clientes debe mostrarse únicamente la información de seguimiento que corresponda a sus pedidos.

---

# 13. Finanzas, facturación y pagos

Implementa un módulo administrativo para gestionar las operaciones financieras.

### Facturas

- Generación de facturas.
- Asociación a pedidos.
- Asociación a clientes.
- Número de factura.
- Fecha de emisión.
- Fecha de vencimiento.
- Moneda.
- Subtotal.
- Impuestos.
- Descuentos.
- Gastos adicionales.
- Total.
- Saldo pendiente.
- Estado.

### Pagos

Para la primera versión utiliza un modelo de pagos manuales:

- Transferencia bancaria.
- Registro manual.
- Comprobante adjunto.
- Fecha del pago.
- Importe.
- Moneda.
- Referencia.
- Usuario que registró el pago.

Permite registrar pagos parciales y calcular automáticamente los saldos pendientes.

Diseña el módulo de forma que posteriormente pueda incorporar pasarelas de pago online.

### Gastos

Permite registrar:

- Gastos operativos.
- Transporte.
- Almacenamiento.
- Servicios aduaneros.
- Otros gastos.
- Categorías.
- Proveedores.
- Comprobantes.

Los impuestos, documentos fiscales y reglas contables deben poder adaptarse al país donde opere la empresa. No inventes obligaciones fiscales.

---

# 14. Documentos

Implementa un centro documental.

Debe permitir generar, adjuntar, visualizar, descargar y asociar documentos a clientes, pedidos, cotizaciones y envíos.

Documentos contemplados:

- Cotizaciones.
- Facturas.
- Comprobantes de pago.
- Órdenes de compra.
- Packing lists.
- Bill of Lading.
- Certificados.
- Documentación aduanera.
- Otros archivos comerciales.

Utiliza almacenamiento externo compatible con S3.

Guarda en PostgreSQL los metadatos y referencias de los archivos, no los archivos binarios directamente.

Implementa control de acceso para evitar que un cliente pueda consultar documentos pertenecientes a otra empresa.

---

# 15. Usuarios, roles y permisos

Implementa un sistema RBAC (Role-Based Access Control).

Roles iniciales:

1. Superadministrador.
2. Administrador.
3. Vendedor.
4. Almacenista.
5. Logística.
6. Contabilidad.
7. Cliente.
8. Visitante.

### Permisos

Los permisos deben definirse por recurso y acción.

Ejemplos:

- `products.read`
- `products.create`
- `products.update`
- `products.delete`
- `orders.read`
- `orders.update`
- `quotations.create`
- `inventory.manage`
- `logistics.manage`
- `invoices.read`
- `payments.manage`
- `users.manage`
- `settings.manage`

El superadministrador tendrá acceso completo y será el único autorizado para administrar los roles de máxima autoridad.

Los clientes no deben poder acceder a módulos administrativos.

No basta con ocultar botones. Verifica los permisos en cada acción de servidor, Route Handler y servicio de dominio.

Registra en auditoría las operaciones críticas.

---

# 16. Dashboard y reportes

Desarrolla dashboards diferentes según el rol.

### Dashboard administrativo

Debe mostrar indicadores como:

- Ventas del período.
- Pedidos pendientes.
- Pedidos confirmados.
- Cotizaciones pendientes.
- Clientes activos.
- Productos disponibles.
- Compras a proveedores.
- Volumen comercial gestionado.
- Envíos en tránsito.
- Facturas pendientes.
- Pagos recibidos.
- Gastos registrados.

Incluye gráficos de evolución, comparaciones por período y listados de operaciones recientes.

### Dashboard del cliente

Debe mostrar:

- Pedidos activos.
- Cotizaciones pendientes.
- Contenedores comerciales guardados.
- Envíos en tránsito.
- Últimos movimientos.
- Facturas pendientes.
- Total de compras.

Todos los indicadores deben obtenerse de datos reales de la base de datos.

---

# 17. Notificaciones y comunicaciones

Desarrolla un sistema de notificaciones internas.

Debe notificar eventos como:

- Pedido recibido.
- Pedido actualizado.
- Cotización emitida.
- Cotización aceptada.
- Pedido confirmado.
- Pago registrado.
- Factura emitida.
- Envío actualizado.
- Entrega completada.

Contempla integración futura con:

- Email mediante SMTP o Resend.
- WhatsApp Business API, mediante una integración autorizada.

Permite administrar preferencias de notificaciones.

Las notificaciones deben tener estados de lectura y un historial.

---

# 18. Configuración general

Crea un apartado de configuración para administrar:

- Datos de la empresa.
- Logotipo.
- Información de contacto.
- Países.
- Monedas.
- Tasas de cambio.
- Impuestos.
- Unidades de medida.
- Categorías.
- Marcas.
- Tipos de contenedores.
- Capacidades de referencia.
- Condiciones comerciales.
- Estados de pedidos.
- Estados logísticos.
- Métodos de pago.
- Plantillas documentales.
- Preferencias de catálogo.
- Parámetros de negocio.

La visibilidad de precios debe poder configurarse desde administración:

- Precios públicos.
- Precios visibles para usuarios registrados.
- Precios visibles únicamente para clientes aprobados.

Establece inicialmente la opción de precios visibles para clientes aprobados, pero permite modificarla sin cambiar código.

---

# 19. Modelo de datos y Prisma

Diseña un modelo relacional consistente y normalizado.

Como mínimo, analiza e implementa las siguientes entidades:

### Usuarios y seguridad

- User.
- Session.
- Account.
- Role.
- Permission.
- RolePermission.
- UserRole.
- AuditLog.

### Clientes

- Company.
- CustomerProfile.
- Address.
- Contact.

### Catálogo

- Product.
- ProductImage.
- Category.
- Brand.
- ProductVariant.
- ProductUnit.
- Supplier.
- SupplierProduct.
- PriceList.
- ProductPrice.

### Comercio

- Cart.
- CartItem.
- Order.
- OrderItem.
- OrderStatusHistory.
- Quotation.
- QuotationItem.

### Contenedores

- CustomerContainer.
- CustomerContainerItem.
- ContainerType.
- PhysicalContainer.
- PhysicalContainerItem.
- LoadPlan.

### Compras e inventario

- PurchaseOrder.
- PurchaseOrderItem.
- Warehouse.
- WarehouseLocation.
- Stock.
- StockMovement.

### Logística

- Shipment.
- ShipmentItem.
- ShipmentEvent.
- Carrier.

### Finanzas

- Invoice.
- InvoiceItem.
- Payment.
- Expense.

### Documentos y comunicación

- Document.
- DocumentVersion.
- Notification.

Puedes ampliar estas entidades cuando las reglas de negocio lo requieran.

### Reglas importantes del modelo

1. Utiliza UUID o identificadores consistentes.
2. Utiliza Decimal para todos los importes monetarios.
3. Guarda cantidades y unidades de medida de manera coherente.
4. Normaliza internamente el peso a kg y el volumen a m³.
5. Define índices para campos de búsqueda y relaciones frecuentes.
6. Utiliza restricciones y claves foráneas.
7. Incluye fechas de creación y modificación.
8. Utiliza transacciones para operaciones comerciales críticas.
9. Conserva el historial de estados.
10. Mantén snapshots de productos y precios en pedidos y cotizaciones.
11. No confundas stock de proveedor con inventario físico.
12. Diferencia contenedores comerciales de contenedores físicos.
13. Evita eliminar físicamente registros que formen parte de operaciones financieras o comerciales históricas; utiliza cancelación, archivado o borrado lógico cuando corresponda.

Antes de escribir el esquema definitivo, analiza las relaciones, cardinalidades y reglas comerciales.

---

# 20. Seguridad

La seguridad es un requisito fundamental.

Implementa:

- Autenticación segura.
- Hashing de contraseñas mediante mecanismos modernos.
- Control de sesiones.
- Protección de rutas.
- Validación de entrada.
- Autorización en el backend.
- Protección frente a IDOR.
- Aislamiento de información entre empresas.
- Protección contra consultas no autorizadas.
- Rate limiting en operaciones sensibles.
- Validación de archivos.
- Control de acceso a documentos.
- Registro de auditoría.
- Gestión segura de secretos mediante variables de entorno.

No expongas credenciales, secretos ni datos privados en el cliente.

El middleware o proxy de navegación puede realizar comprobaciones iniciales, pero la autorización real siempre debe ejecutarse en el servidor.

---

# 21. Estructura del proyecto

Utiliza una estructura modular parecida a la siguiente:

```text
wholesale-platform/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── public/
├── src/
│   ├── app/
│   │   ├── (store)/
│   │   │   ├── page.tsx
│   │   │   ├── catalog/
│   │   │   ├── products/
│   │   │   └── contact/
│   │   ├── (auth)/
│   │   │   ├── login/
│   │   │   └── register/
│   │   ├── (customer)/
│   │   │   ├── dashboard/
│   │   │   ├── orders/
│   │   │   ├── quotations/
│   │   │   ├── containers/
│   │   │   ├── shipments/
│   │   │   └── account/
│   │   ├── admin/
│   │   │   ├── dashboard/
│   │   │   ├── products/
│   │   │   ├── customers/
│   │   │   ├── suppliers/
│   │   │   ├── orders/
│   │   │   ├── inventory/
│   │   │   ├── logistics/
│   │   │   ├── finance/
│   │   │   └── settings/
│   │   └── api/
│   │       └── v1/
│   ├── modules/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── companies/
│   │   ├── products/
│   │   ├── suppliers/
│   │   ├── carts/
│   │   ├── orders/
│   │   ├── quotations/
│   │   ├── containers/
│   │   ├── purchases/
│   │   ├── inventory/
│   │   ├── logistics/
│   │   ├── payments/
│   │   ├── invoices/
│   │   ├── notifications/
│   │   └── reports/
│   ├── components/
│   │   ├── ui/
│   │   ├── store/
│   │   ├── customer/
│   │   ├── admin/
│   │   └── shared/
│   ├── lib/
│   │   ├── prisma.ts
│   │   ├── auth.ts
│   │   ├── permissions.ts
│   │   ├── storage.ts
│   │   └── utils.ts
│   └── styles/
├── tests/
├── .env.example
├── Dockerfile
└── package.json
```

Adapta la estructura cuando sea necesario, manteniendo la separación por dominios.

Dentro de cada módulo utiliza, cuando corresponda:

- `*.service.ts`
- `*.repository.ts`
- `*.schemas.ts`
- `*.types.ts`
- `*.permissions.ts`

---

# 22. Reglas de implementación

Sigue estrictamente estas reglas durante el desarrollo:

1. No generes una aplicación compuesta únicamente por páginas estáticas.
2. No utilices datos inventados para simular funcionalidades que deberían consultar la base de datos.
3. No dejes botones sin funcionalidad.
4. No utilices `any` indiscriminadamente.
5. No mezcles lógica de negocio con componentes visuales.
6. No permitas operaciones críticas sin validación.
7. No confíes en la información enviada por el frontend.
8. No implementes permisos únicamente mediante controles visuales.
9. No dupliques lógica entre módulos.
10. No construyas todas las funcionalidades en un único archivo.
11. Utiliza componentes reutilizables.
12. Mantén coherencia visual entre las diferentes interfaces.
13. Incluye estados de carga, error, vacío y éxito.
14. Utiliza paginación para listados grandes.
15. Añade mensajes claros de validación.
16. Implementa manejo de errores consistente.
17. Crea migraciones de base de datos.
18. Incluye datos iniciales mediante un sistema de seed.
19. Documenta variables de entorno.
20. Escribe pruebas para reglas de negocio y operaciones críticas.

No introduzcas dependencias innecesarias. Antes de instalar una librería, comprueba que realmente aporta valor al proyecto.

---

# 23. Plan de desarrollo por fases

Desarrolla el proyecto de manera incremental. No intentes generar toda la aplicación de una sola vez.

### Fase 1 — Análisis y arquitectura

- Analizar los requisitos.
- Definir los módulos.
- Identificar las reglas de negocio.
- Diseñar la arquitectura.
- Diseñar el modelo de datos.
- Documentar los flujos.
- Definir las rutas.
- Definir los roles y permisos.

Entregables:

- `PROJECT_SPEC.md`
- `ARCHITECTURE.md`
- `DATABASE.md`
- `BUSINESS_RULES.md`
- `API_SPEC.md`
- `UI_UX_SPEC.md`
- `DEVELOPMENT_ROADMAP.md`

### Fase 2 — Infraestructura y autenticación

- Crear proyecto Next.js.
- Configurar TypeScript.
- Configurar PostgreSQL.
- Configurar Prisma.
- Implementar Better Auth.
- Implementar roles y permisos.
- Crear layout general.
- Crear panel administrativo inicial.
- Crear portal de clientes.

### Fase 3 — Catálogo comercial

- Productos.
- Categorías.
- Marcas.
- Imágenes.
- Proveedores.
- Precios.
- Buscador.
- Filtros.

### Fase 4 — Portal B2B

- Registro.
- Empresas.
- Perfil de cliente.
- Direcciones.
- Dashboard de cliente.
- Catálogo privado.
- Preferencias comerciales.

### Fase 5 — Carrito y contenedores comerciales

- Carrito persistente.
- Cálculos de cantidades.
- Cálculos de peso y volumen.
- Constructor de contenedores.
- Borradores.
- Validaciones.
- Solicitudes de cotización.

### Fase 6 — Pedidos y cotizaciones

- Gestión de pedidos.
- Estados.
- Historial.
- Cotizaciones.
- Aceptación y rechazo.
- Generación de PDF.
- Notificaciones.

### Fase 7 — Panel administrativo

- Dashboard.
- Gestión de usuarios.
- Gestión de clientes.
- Gestión de productos.
- Gestión de proveedores.
- Pedidos.
- Cotizaciones.
- Auditoría.

### Fase 8 — Compras e inventario

- Órdenes de compra.
- Recepciones.
- Almacenes.
- Stock.
- Movimientos.
- Transferencias.

### Fase 9 — Logística y finanzas

- Contenedores físicos.
- Planes de carga.
- Envíos.
- Seguimiento.
- Facturación.
- Pagos.
- Gastos.
- Documentación.

### Fase 10 — Pruebas y lanzamiento

- Pruebas unitarias.
- Pruebas de integración.
- Pruebas E2E.
- Auditoría de seguridad.
- Optimización.
- Backups.
- Configuración de producción.
- Documentación final.

---

# 24. Criterios de aceptación

Una funcionalidad no se considera terminada únicamente porque su interfaz esté implementada.

Debe cumplir lo siguiente:

- Tiene persistencia real en PostgreSQL.
- Valida la información.
- Respeta los permisos.
- Maneja errores.
- Incluye estados de carga y vacío.
- Tiene una interfaz responsive.
- Mantiene coherencia con las reglas comerciales.
- Cuenta con pruebas cuando corresponda.
- No permite acceder a datos de otras empresas.
- No presenta errores en consola ni errores de compilación relacionados con su implementación.

Antes de dar por concluida cada fase, ejecuta las comprobaciones pertinentes y corrige los problemas encontrados.

---

# 25. Instrucciones para comenzar

Antes de escribir código:

1. Analiza detalladamente todos los requisitos de este documento.
2. Identifica posibles contradicciones o dependencias entre módulos.
3. Presenta una arquitectura técnica completa.
4. Diseña el modelo relacional de PostgreSQL y Prisma.
5. Define los principales flujos de negocio.
6. Propón las rutas públicas, privadas y administrativas.
7. Define la matriz de permisos.
8. Divide el desarrollo en tareas verificables.
9. Identifica qué funcionalidades son necesarias para el MVP y cuáles pueden incorporarse posteriormente.

Después comienza la implementación siguiendo las fases establecidas.

**No avances de manera desordenada:** cada fase debe dejar una base funcional y estable para la siguiente.

Si el proyecto ya contiene código, primero inspecciona su estructura y los archivos existentes. Conserva las funcionalidades válidas y evita sobrescribir implementaciones sin analizarlas.

Cuando encuentres una decisión de negocio todavía no definida, documenta la cuestión y utiliza una opción configurable que no bloquee la arquitectura.

## Repositorio y Token
Repositorio: https://github.com/wilberdhp/web-compra-contenedores
Token: **[REDACTADO]** — no versionar secretos; configurar el token como variable de entorno (GH_TOKEN) o con `gh auth login`.

## Resultado esperado

Una plataforma B2B de abastecimiento e importaciones, con una experiencia comercial inspirada en Riclar, que permita a clientes empresariales explorar un catálogo mayorista, preparar compras, organizar productos por volumen, solicitar cotizaciones, gestionar pedidos y consultar sus operaciones.

Al mismo tiempo, la empresa debe contar con un sistema administrativo integral para controlar clientes, proveedores, productos, compras, inventario, contenedores físicos, logística, facturación, pagos y estadísticas.

El sistema debe estar construido con Next.js, TypeScript y PostgreSQL, tener una arquitectura modular, aplicar controles de seguridad y estar preparado para evolucionar a una plataforma comercial de producción.
