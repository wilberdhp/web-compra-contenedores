import Link from "next/link";
import { requireSession } from "@/lib/session";
import { SignOutButton } from "@/components/sign-out-button";

/**
 * Layout del portal privado (área cliente). requireSession redirige a /login
 * si no hay sesión; el aislamiento por empresa se aplica en cada consulta (Fase 4+).
 */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireSession("/portal");

  const links: Array<[string, string, string]> = [
    ["/portal", "📊", "Dashboard"],
    ["/portal/carrito", "🛒", "Carrito mayorista"],
    ["/portal/empresa", "🏢", "Mi empresa"],
    ["/portal/pedidos", "📦", "Pedidos (F6)"],
    ["/portal/cotizaciones", "🧾", "Cotizaciones (F6)"],
    ["/portal/contenedores", "🚢", "Contenedores (F5)"],
    ["/portal/envios", "🚚", "Seguimiento (F9)"],
    ["/portal/facturas", "💳", "Facturas (F9)"],
  ];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="flex items-center gap-2 px-2.5 pb-4 text-lg font-extrabold text-white">
          <span className="grid h-8 w-8 place-items-center rounded bg-accent font-black text-[#241703]">A</span>
          Andinex
        </div>
        <div className="grp">Mi empresa</div>
        {links.map(([href, icon, label]) => (
          <Link key={href} href={href}>
            <span aria-hidden>{icon}</span> {label}
          </Link>
        ))}
        <div className="grp">Cuenta</div>
        <div className="px-2.5 pb-2 text-xs text-[#7E9AB4]">
          {ctx.user.name}
          <br />
          {ctx.companyName ?? "Empresa pendiente de configurar (Fase 4)"}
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
