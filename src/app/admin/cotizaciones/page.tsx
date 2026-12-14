import Link from "next/link";
import type { Metadata } from "next";
import { requireSession } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { formatMoney, formatDate, formatNumber } from "@/lib/money";
import { listQuotationsAdmin } from "@/modules/quotations/service";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Cotizaciones — administración" };

const STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "CANCELLED"] as const;
const BADGE: Record<string, string> = {
  DRAFT: "badge-neutral", SENT: "badge-warn", ACCEPTED: "badge-ok", REJECTED: "badge-danger", EXPIRED: "badge-neutral", CANCELLED: "badge-danger",
};

export default async function AdminQuotationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/admin/cotizaciones");
  if (!can(ctx.roles, "quotations.read")) {
    throw new AppError("FORBIDDEN", "Tu rol no permite ver cotizaciones.");
  }
  const status = STATUSES.includes(sp.status as never) ? sp.status : undefined;
  const quotations = await listQuotationsAdmin(ctx, { status });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Cotizaciones</h1>
          <div className="breadcrumb">Flujo RN-Q01: DRAFT → SENT → ACCEPTED | REJECTED | EXPIRED | CANCELLED</div>
        </div>
        <Link href="/admin/cotizaciones/nueva" className="btn btn-primary btn-sm">+ Nueva cotización</Link>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <div className="panel">
        <div className="flex flex-wrap gap-1.5">
          <Link href="/admin/cotizaciones" className={`btn btn-sm ${!status ? "btn-primary" : "btn-ghost"}`}>Todas</Link>
          {STATUSES.map((s) => (
            <Link key={s} href={`/admin/cotizaciones?status=${s}`} className={`btn btn-sm ${status === s ? "btn-primary" : "btn-ghost"}`}>{s}</Link>
          ))}
        </div>
      </div>

      {quotations.length === 0 ? (
        <p className="panel mt-5 text-sm text-muted">No hay cotizaciones con este filtro. Las solicitudes del cliente (desde carrito o contenedor) aparecen aquí como SENT.</p>
      ) : (
        <div className="mt-5 overflow-x-auto panel p-0">
          <table className="w-full text-sm min-w-[760px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="p-3">Código</th><th className="p-3">Empresa</th><th className="p-3">Estado</th>
                <th className="p-3 text-right">Total</th><th className="p-3 text-right">m³ / kg</th>
                <th className="p-3">Vigencia</th><th className="p-3">Creada</th><th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {quotations.map((q) => (
                <tr key={q.id} className="border-t border-line hover:bg-surface/60">
                  <td className="p-3 font-bold">{q.code}</td>
                  <td className="p-3">{q.companyName}</td>
                  <td className="p-3"><span className={`badge ${BADGE[q.status] ?? "badge-neutral"}`}>{q.status}</span></td>
                  <td className="p-3 text-right num font-bold">{formatMoney(q.total, q.currencyCode)}</td>
                  <td className="p-3 text-right text-xs text-muted num">{formatNumber(q.volumeM3, 2)} / {formatNumber(q.weightKg, 0)}</td>
                  <td className="p-3 text-xs text-muted">{q.validUntil ? formatDate(q.validUntil) : "—"}</td>
                  <td className="p-3 text-xs text-muted">{formatDate(q.createdAt)}</td>
                  <td className="p-3 text-right"><Link className="btn btn-ghost btn-sm" href={`/admin/cotizaciones/${q.id}`}>Abrir</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
