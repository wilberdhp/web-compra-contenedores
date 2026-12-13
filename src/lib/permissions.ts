import { AppError } from "@/lib/errors";

/**
 * Catálogo de permisos atómicos `recurso.acción` y matriz por rol.
 * Fuente de verdad: docs/BUSINESS_RULES.md §11 (seedeada a BD en prisma/seed.ts).
 * La autorización real se aplica en servidor en cada operación protegida;
 * la UI solo refleja lo que el backend ya garantiza.
 */
export const PERMISSIONS = [
  // Usuarios, roles y empresas
  { code: "users.manage", description: "Alta, edición y desactivación de usuarios" },
  { code: "roles.manage", description: "Asignación de roles y permisos" },
  { code: "companies.read", description: "Ver empresas/clientes" },
  { code: "companies.manage", description: "Administrar empresas clientes" },
  { code: "companies.approve", description: "Aprobar o rechazar registros de empresas" },
  // Catálogo
  { code: "products.read", description: "Ver productos del catálogo" },
  { code: "products.create", description: "Crear productos" },
  { code: "products.update", description: "Editar productos" },
  { code: "products.delete", description: "Eliminar (lógico) productos" },
  { code: "catalog.manage", description: "Administrar categorías y marcas" },
  { code: "suppliers.read", description: "Ver proveedores" },
  { code: "suppliers.manage", description: "Administrar proveedores" },
  { code: "price_lists.manage", description: "Administrar listas de precios" },
  // Comercio (cliente)
  { code: "carts.use", description: "Usar carrito mayorista" },
  { code: "containers.use", description: "Usar contenedores comerciales (borradores)" },
  // Pedidos y cotizaciones
  { code: "orders.read", description: "Ver pedidos (acotado por empresa en portal)" },
  { code: "orders.create", description: "Crear pedidos" },
  { code: "orders.update", description: "Editar pedidos" },
  { code: "orders.manage_status", description: "Transiciones de estado de pedidos" },
  { code: "quotations.read", description: "Ver cotizaciones" },
  { code: "quotations.create", description: "Crear cotizaciones" },
  { code: "quotations.manage", description: "Emitir/editar/enviar cotizaciones" },
  { code: "quotations.respond", description: "Aceptar/rechazar cotizaciones (cliente)" },
  // Suministro e inventario
  { code: "purchases.read", description: "Ver órdenes de compra" },
  { code: "purchases.manage", description: "Administrar órdenes de compra y recepciones" },
  { code: "inventory.read", description: "Ver existencias y movimientos" },
  { code: "inventory.manage", description: "Registrar movimientos de inventario" },
  { code: "warehouses.manage", description: "Administrar almacenes y ubicaciones" },
  // Logística
  { code: "logistics.read", description: "Ver envíos y contenedores físicos" },
  { code: "logistics.manage", description: "Administrar logística" },
  // Finanzas
  { code: "invoices.read", description: "Ver facturas" },
  { code: "invoices.manage", description: "Emitir/anular facturas" },
  { code: "payments.read", description: "Ver pagos" },
  { code: "payments.manage", description: "Confirmar/rechazar pagos" },
  { code: "payments.register", description: "Registrar pagos con comprobante" },
  { code: "expenses.read", description: "Ver gastos" },
  { code: "expenses.manage", description: "Registrar gastos" },
  // Documentos, notificaciones, reportes y sistema
  { code: "documents.read", description: "Ver/descargar documentos autorizados" },
  { code: "documents.manage", description: "Subir/gestionar documentos" },
  { code: "notifications.read", description: "Ver notificaciones" },
  { code: "reports.read", description: "Ver reportes" },
  { code: "settings.manage", description: "Configuración general" },
  { code: "audit.read", description: "Ver auditoría del sistema" },
] as const;

export type PermissionCode = (typeof PERMISSIONS)[number]["code"];

export const ROLE_NAMES = [
  "SUPER_ADMIN",
  "ADMIN",
  "SALES",
  "WAREHOUSE",
  "LOGISTICS",
  "ACCOUNTING",
  "CUSTOMER",
] as const;

export type RoleName = (typeof ROLE_NAMES)[number];

/** Matriz rol → permisos. SUPER_ADMIN tiene wildcard "*" (ver BUSINESS_RULES §11). */
export const ROLE_PERMISSIONS: Record<RoleName, readonly (PermissionCode | "*")[]> = {
  SUPER_ADMIN: ["*"],
  ADMIN: PERMISSIONS.map((p) => p.code).filter((c) => c !== "roles.manage"),
  SALES: [
    "companies.read",
    "products.read",
    "suppliers.read",
    "orders.read",
    "orders.update",
    "orders.manage_status",
    "quotations.read",
    "quotations.create",
    "quotations.manage",
    "logistics.read",
    "invoices.read",
    "documents.read",
    "documents.manage",
    "notifications.read",
    "reports.read",
  ],
  WAREHOUSE: [
    "products.read",
    "orders.read",
    "orders.manage_status",
    "purchases.read",
    "purchases.manage",
    "inventory.read",
    "inventory.manage",
    "warehouses.manage",
    "logistics.read",
    "documents.read",
    "documents.manage",
    "notifications.read",
    "reports.read",
  ],
  LOGISTICS: [
    "orders.read",
    "orders.manage_status",
    "inventory.read",
    "logistics.read",
    "logistics.manage",
    "documents.read",
    "documents.manage",
    "notifications.read",
    "reports.read",
  ],
  ACCOUNTING: [
    "companies.read",
    "orders.read",
    "quotations.read",
    "purchases.read",
    "invoices.read",
    "invoices.manage",
    "payments.read",
    "payments.manage",
    "payments.register",
    "expenses.read",
    "expenses.manage",
    "documents.read",
    "documents.manage",
    "notifications.read",
    "reports.read",
  ],
  CUSTOMER: [
    "products.read",
    "carts.use",
    "containers.use",
    "orders.read",
    "orders.create",
    "quotations.read",
    "quotations.respond",
    "logistics.read",
    "invoices.read",
    "payments.read",
    "documents.read",
    "notifications.read",
  ],
};

/** ¿El conjunto de roles concede el permiso pedido? */
export function can(roles: readonly string[], permission: PermissionCode | string): boolean {
  return roles.some((role) => {
    const granted = ROLE_PERMISSIONS[role as RoleName];
    if (!granted) return false;
    return granted.includes("*") || granted.includes(permission as PermissionCode);
  });
}

/** Variante que lanza FORBIDDEN (403 real en servidor). */
export function requirePermission(
  roles: readonly string[],
  permission: PermissionCode | string,
): void {
  if (!can(roles, permission)) {
    throw new AppError("FORBIDDEN", "No tienes permiso para realizar esta acción.");
  }
}

export function isInternalRole(role: string): boolean {
  return role !== "CUSTOMER";
}
