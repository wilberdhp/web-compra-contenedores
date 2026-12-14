import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { getSessionContext } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatMoney, formatDateTime } from "@/lib/money";
import { listAudit } from "@/modules/audit/service";

export const metadata: Metadata = { title: "Panel administrativo" };

/**
 * Dashboard de la Fase 7: KPIs agregados reales del negocio (pedidos por
 * estado, ventas comprometidas, empresas por aprobar, cotizaciones activas)
 * más el pulso de la auditoría operativa (RN-U03).
 */

const ACTIVE_ORDER_STATUSES = ["CONFIRMED", "PROCESSING", "IN_LOGISTICS", "IN_TRANSIT", "DELIVERED"] as const;

export default async function AdminDashboard() {
  const ctx = await getSessionContext();
  const internal = ctx?.companyId === null;

  const [
    ordersByStatus, salesByCurrency, companiesByStatus, quotesByStatus,
    usersActive, productsActive, documentsCount, recentAudit, pendingCompanies,
  ] = await Promise.all([
    prisma.order.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.order.groupBy({ by: ["currencyCode"], where: { status: { in: [...ACTIVE_ORDER_STATUSES] }, deletedAt: null }, _sum: { total: true } }),
    prisma.company.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.quotation.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.user.count({ where: { isActive: true } }),
    prisma.product.count({ where: { deletedAt: null, status: "ACTIVE" } }),
    prisma.document.count({ where: { deletedAt: null } }),
    internal && can(ctx!.roles, "audit.read") ? listAudit(ctx!, { take: 8 }) : Promise.resolve([]),
    prisma.company.findMany({ where: { status: "PENDING" }, select: { id: true, tradeName: true, legalName: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: 5 }),
  ]);

  const orderCount = (s: string) => ordersByStatus.find((r) => r.status === s)?._count._all ?? 0;
  const quoteCount = (s: string) => quotesByStatus.find((r) => r.status === s)?._count._all ?? 0;
  const companyCount = (s: string) => companiesByStatus.find((r) => r.status === s)?._count._all ?? 0;
  const pipelineOrders = ACTIVE_ORDER_STATUSES.reduce((sum, s) => sum + orderCount(s), 0);

  const kpis: Array<[string, string, string, string?]> = [
    ["📦", "Pedidos en pipeline", String(pipelineOrders), `${orderCount("CONFIRMED")} confirmados · ${orderCount("IN_TRANSIT")} en tránsito`],
    ["💰", "Ventas comprometidas", salesByCurrency.length ? formatMoney(Number(salesByCurrency[0]!._sum.total ?? 0), salesByCurrency[0]!.currencyCode) : "—", salesByCurrency.length > 1 ? `+ ${salesByCurrency.length - 1} otra(s) moneda(s)` : undefined],
    ["🏢", "Empresas por aprobar", String(companyCount("PENDING")), `${companyCount("APPROVED")} aprobadas · ${companyCount("SUSPENDED")} suspendidas`],
    ["🧾", "Cotizaciones activas", String(quoteCount("DRAFT") + quoteCount("SENT")), `${quoteCount("ACCEPTED")} aceptadas · ${quoteCount("EXPIRED")} vencidas`],
    ["👥", "Usuarios activos", String(usersActive), undefined],
    ["🏷️", "Productos activos", String(productsActive), undefined],
    ["📄", "Documentos generados", String(documentsCount), "PDF de cotizaciones (RN-Q03)"],
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <div className="breadcrumb">
            Panel administrativo núcleo (Fase 7) {ctx ? `· ${ctx.user.email} · ${ctx.roles.join(", ") || "sin roles"}` : ""}
          </div>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/clientes" className="btn btn-primary btn-sm">Aprobar empresas</Link>
          <Link href="/admin/auditoria" className="btn btn-ghost btn-sm">🔍 Auditoría</Link>
        </div>
      </div>

      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
        {kpis.map(([icon, label, value, hint]) => (
          <div className="kpi" key={label}>
            <div className="lbl">
              <span aria-hidden>{icon}</span> {label}
            </div>
            <b className="num">{value}</b>
            {hint ? <div className="text-[11px] text-muted">{hint}</div> : null}
          </div>
        ))}
      </div>

      {pendingCompanies.length > 0 ? (
        <div className="panel mt-5 border-warn">
          <b className="text-[15px]">Solicitudes de empresas pendientes</b>
          <ul className="mt-2 grid gap-1.5 text-sm">
            {pendingCompanies.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-line pb-1.5">
                <span><b>{c.tradeName ?? c.legalName}</b> <span className="text-xs text-muted">· solicitó acceso {formatDateTime(c.createdAt)}</span></span>
                <Link className="btn btn-ghost btn-sm" href="/admin/clientes">Revisar</Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {recentAudit.length > 0 ? (
        <div className="panel mt-5">
          <b className="text-[15px]">Últimas operaciones auditadas (RN-U03)</b>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="pb-2">Acción</th><th className="pb-2">Entidad</th><th className="pb-2">Actor</th><th className="pb-2">Cambio</th><th className="pb-2">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {recentAudit.map((a) => (
                  <tr key={a.id} className="border-t border-line">
                    <td className="py-2 font-bold">{a.action}</td>
                    <td className="text-xs text-muted">{a.entityType}</td>
                    <td className="text-xs">{a.actorEmail ?? "—"}</td>
                    <td className="text-xs text-muted num">{JSON.stringify(a.before)} → {JSON.stringify(a.after)}</td>
                    <td className="text-xs text-muted">{formatDateTime(a.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted"><Link className="text-primary" href="/admin/auditoria">Ver auditoría completa con filtros →</Link></p>
        </div>
      ) : null}
    </>
  );
}
