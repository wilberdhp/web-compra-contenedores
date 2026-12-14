import type { Metadata } from "next";
import { requireSession } from "@/lib/session";
import { formatDate, formatDateTime } from "@/lib/money";
import { listCustomerShipments } from "@/modules/logistics/service";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Seguimiento de envíos" };

/** Portal cliente (RN-L03): la línea de tiempo se construye solo con eventos de envíos propios o consolidados donde la empresa tiene ítems; las mercancías mostradas son únicamente suyas. */
export default async function ShipmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/portal/envios");
  // Admin/interno sin empresa: la vista es del portal cliente (aislamiento por empresa).
  const shipments = ctx.companyId ? await listCustomerShipments(ctx.companyId) : [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Seguimiento de envíos</h1>
          <div className="breadcrumb">Solo la información de tus pedidos — aislamiento por empresa (RN-L03). En envíos consolidados ves únicamente tu mercancía.</div>
        </div>
      </div>
      {sp.err ? <div className="banner banner-danger mb-4">{sp.err}</div> : null}
      {shipments.length === 0 ? (
        <EmptyState icon="🚚" title="Sin envíos" text={ctx.companyId ? "Cuando un pedido entre en logística aparecerá aquí con su línea de tiempo de eventos." : "El seguimiento de envíos está disponible para cuentas de cliente con empresa asociada."} />
      ) : null}
      <div className="grid gap-4">
        {shipments.map((s) => (
          <div key={s.id} className="panel">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b className="num">{s.code}</b>
              <span className="badge badge-ok">{s.statusLabel}</span>
              <span className="text-sm text-muted">{s.origin} → {s.destination}</span>
              <span className="text-xs num text-muted">ETD {s.etd ? formatDate(s.etd) : "—"} · ETA {s.eta ? formatDate(s.eta) : "—"}</span>
            </div>
            <div className="mt-2 text-sm"><b>Tu mercancía en este envío:</b> {s.ownItems.map((i) => `${i.description} × ${i.quantity}`).join(" · ") || "—"}</div>
            <ol className="mt-3 grid gap-1.5">
              {s.timeline.map((e) => (
                <li key={e.statusLabel + e.eventAt.toISOString()} className="flex flex-wrap items-baseline gap-2 text-sm">
                  <span className="badge badge-neutral">{e.statusLabel}</span>
                  <span className="text-xs text-muted num">{formatDateTime(e.eventAt)}</span>
                  {e.location ? <span className="text-xs text-muted">📍 {e.location}</span> : null}
                  {e.description ? <span className="text-muted">{e.description}</span> : null}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </>
  );
}
