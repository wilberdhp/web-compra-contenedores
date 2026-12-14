import Link from "next/link";
import { getSessionContext, hasAnyRole } from "@/lib/session";
import { Forbidden } from "@/components/ui/forbidden";
import { SignOutButton } from "@/components/sign-out-button";

const INTERNAL_ROLES = ["SUPER_ADMIN", "ADMIN", "SALES", "WAREHOUSE", "LOGISTICS", "ACCOUNTING"];

/**
 * Layout del panel administrativo. La autorización es real y ocurre en servidor:
 * un usuario solo-CUSTOMER recibe 403 aunque conozca la URL /admin.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getSessionContext();
  if (!ctx) {
    // Sin sesión: el middleware ya redirige, este es el respaldo en servidor
    return <Forbidden message="Sesión requerida. Ingresa con una cuenta interna." />;
  }
  if (!hasAnyRole(ctx, INTERNAL_ROLES)) {
    return <Forbidden />;
  }

  const links: Array<[string, string, string]> = [
    ["/admin", "📊", "Dashboard"],
    ["/admin/productos", "🏷️", "Productos"],
    ["/admin/categorias", "🗂️", "Categorías"],
    ["/admin/marcas", "⭐", "Marcas"],
    ["/admin/proveedores", "🏭", "Proveedores"],
    ["/admin/precios", "💲", "Listas de precios"],
    ["/admin/clientes", "🏢", "Clientes"],
    ["/admin/usuarios", "👥", "Usuarios y permisos"],
    ["/admin/compras", "🛒", "Compras"],
    ["/admin/inventario", "📊", "Inventario"],
    ["/admin/logistica", "🚢", "Logística"],
    ["/admin/finanzas", "💰", "Finanzas"],
    ["/admin/documentos", "📁", "Documentos"],
    ["/admin/auditoria", "🔍", "Auditoría"],
    ["/admin/pedidos", "📦", "Pedidos"],
    ["/admin/cotizaciones", "🧾", "Cotizaciones"],
    ["/admin/inventario", "📐", "Inventario (F8)"],
    ["/admin/logistica", "🚢", "Logística (F9)"],
    ["/admin/finanzas", "💰", "Finanzas (F9)"],
    ["/admin/configuracion", "⚙️", "Configuración"],
  ];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="flex items-center gap-2 px-2.5 pb-4 text-lg font-extrabold text-white">
          <span className="grid h-8 w-8 place-items-center rounded bg-accent font-black text-[#241703]">A</span>
          Andinex
        </div>
        <div className="grp">Administración</div>
        {links.map(([href, icon, label]) => (
          <Link key={href} href={href}>
            <span aria-hidden>{icon}</span> {label}
          </Link>
        ))}
        <div className="grp">Sistema</div>
        <div className="px-2.5 pb-2 text-xs text-[#7E9AB4]">
          {ctx.user.name}
          <br />
          Roles: {ctx.roles.join(", ") || "—"}
        </div>
        <div className="px-2 py-2">
          <SignOutButton className="btn btn-ghost btn-sm w-full text-white" />
        </div>
        <div className="px-2 py-2">
          <Link href="/" className="btn btn-ghost btn-sm w-full text-white" style={{ borderColor: "rgba(255,255,255,.3)" }}>
            ← Sitio público
          </Link>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
