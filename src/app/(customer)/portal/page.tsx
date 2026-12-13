import Link from "next/link";
import type { Metadata } from "next";
import { requireSession } from "@/lib/session";
import { Badge } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Portal de clientes" };

const KPIS = [
  ["📦", "Pedidos activos", "0", "Fase 4"],
  ["🧾", "Cotizaciones pendientes", "0", "Fase 6"],
  ["🚢", "Contenedores guardados", "0", "Fase 5"],
  ["🚚", "Envíos en tránsito", "0", "Fase 9"],
  ["💳", "Facturas pendientes", "0", "Fase 9"],
  ["📈", "Total de compras", "—", "Fase 9"],
];

export default async function PortalDashboard() {
  const ctx = await requireSession("/portal");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Hola, {ctx.user.name.split(" ")[0]} 👋</h1>
          <div className="breadcrumb">
            {ctx.companyName ? (
              <>
                {ctx.companyName}{" "}
                {ctx.companyStatus === "APPROVED" ? (
                  <Badge tone="ok">Cuenta aprobada</Badge>
                ) : (
                  <Badge tone="warn">Cuenta en revisión</Badge>
                )}
              </>
            ) : (
              "Perfil de empresa pendiente de configurar (Fase 4)"
            )}
          </div>
        </div>
        <Link href="/catalogo" className="btn btn-primary btn-sm">
          🛒 Nueva compra
        </Link>
      </div>

      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        {KPIS.map(([icon, label, value, phase]) => (
          <div className="kpi" key={label}>
            <div className="lbl">
              <span aria-hidden>{icon}</span> {label}
            </div>
            <b className="num">{value}</b>
            <div className="sub">módulo {phase}</div>
          </div>
        ))}
      </div>

      <div className="mt-6">
        <EmptyState
          icon="🏗️"
          title="Tu portal se completa por fases"
          text="Pedidos, cotizaciones, contenedores comerciales, envíos y facturas se activan en las fases 4–9 según docs/DEVELOPMENT_ROADMAP.md. La sesión, los roles y los permisos ya están operativos."
          cta={
            <Link href="/catalogo" className="btn btn-ghost btn-sm">
              Explorar el catálogo
            </Link>
          }
        />
      </div>
    </>
  );
}
