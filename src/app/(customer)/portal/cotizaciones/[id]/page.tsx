import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireSession } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { formatMoney, formatNumber, formatDate } from "@/lib/money";
import { getQuotationView } from "@/modules/quotations/service";
import { acceptQuotationAction, rejectQuotationAction } from "@/modules/quotations/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Cotización" };

const UNIT_LABEL: Record<string, string> = { UNIT: "Unidad", BOX: "Caja", PACKAGE: "Paquete", BULK: "Bulto" };
const STATUS_BADGE: Record<string, string> = {
  DRAFT: "badge-neutral", SENT: "badge-warn", ACCEPTED: "badge-ok", REJECTED: "badge-danger", EXPIRED: "badge-neutral", CANCELLED: "badge-danger",
};

export default async function QuotationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireSession(`/portal/cotizaciones/${id}`);
  let q;
  try {
    q = await getQuotationView(ctx, id);
  } catch (e) {
    if (e instanceof AppError && ["NOT_FOUND", "FORBIDDEN"].includes(e.code)) notFound(); // F10 IDOR: ajeno = inexistente
    throw e;
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Cotización {q.code}</h1>
          <div className="breadcrumb">
            <Link href="/portal/cotizaciones">Cotizaciones</Link> › <span className={`badge ${STATUS_BADGE[q.status] ?? "badge-neutral"}`}>{q.status}</span>
            {q.sentAt ? ` · enviada ${formatDate(q.sentAt)}` : ""}
            {q.validUntil ? ` · vigente hasta ${formatDate(q.validUntil)}` : ""}
            {q.linkedOrderCode ? ` · pedido ${q.linkedOrderCode}` : ""}
          </div>
        </div>
        <div className="flex gap-2">
          {q.documentId ? <a className="btn btn-ghost btn-sm" href={`/api/documents/${q.documentId}/download`} target="_blank">📄 Descargar PDF</a> : null}
          <Link href="/portal/cotizaciones" className="btn btn-ghost btn-sm">← Volver</Link>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      {q.status === "SENT" ? (
        <p className="panel text-sm text-muted">
          📨 Propuesta emitida por el equipo comercial{q.sentAt ? ` el ${formatDate(q.sentAt)}` : ""}. Podés <b>aceptarla</b> (se genera el pedido y la cotización queda congelada) o <b>rechazarla</b> con un motivo.
        </p>
      ) : null}
      {q.status === "ACCEPTED" && q.acceptedSnapshot ? (
        <p className="panel text-sm text-muted">
          🔒 Aceptada {formatDate(q.acceptedAt)} — versión congelada <b>{q.acceptedVersion}</b> (RN-Q04): cambiar precios del catálogo ya no afecta esta cotización.
        </p>
      ) : null}

      {q.canAccept ? (
        <section className="panel border-warn">
          <b className="text-[15px]">Responder propuesta (RF-12 / RN-Q05)</b>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <form action={acceptQuotationAction} className="grid gap-2">
              <input type="hidden" name="quotationId" value={q.id} />
              <button className="btn btn-primary" type="submit">✅ Aceptar propuesta</button>
              <p className="text-xs text-muted">Genera el pedido en <b>PENDING_ACCEPTANCE</b> desde una copia congelada de líneas y precios.</p>
            </form>
            <form action={rejectQuotationAction} className="grid gap-2">
              <input type="hidden" name="quotationId" value={q.id} />
              <input name="reason" placeholder="Motivo del rechazo (mínimo 5 caracteres)" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
              <button className="btn btn-danger" type="submit">❌ Rechazar propuesta</button>
              <p className="text-xs text-muted">El motivo queda auditado y se notifica al equipo comercial.</p>
            </form>
          </div>
        </section>
      ) : null}

      <section className="panel">
        <b className="text-[15px]">Líneas de la propuesta</b>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="pb-2">Producto</th><th className="pb-2">Unidad</th><th className="pb-2 text-right">Cantidad</th>
                <th className="pb-2 text-right">P. unit.</th><th className="pb-2 text-right">Desc.</th><th className="pb-2 text-right">IVA</th><th className="pb-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {q.items.map((i) => (
                <tr key={i.id} className="border-t border-line">
                  <td className="py-2">{i.name}<div className="text-xs text-muted">{i.sku}</div></td>
                  <td>{UNIT_LABEL[i.unitType]} ×{i.unitsPerPack}</td>
                  <td className="text-right num">{i.quantity} <span className="text-xs text-muted">({i.quantityBaseUnits} unid.)</span></td>
                  <td className="text-right num">{formatMoney(i.unitPrice, q.currencyCode)}</td>
                  <td className="text-right num">{i.discountPct} %</td>
                  <td className="text-right num">{i.taxRatePct} %</td>
                  <td className="text-right num font-bold">{formatMoney(i.lineTotal, q.currencyCode)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="mt-4 grid gap-1.5 text-sm md:w-72 md:ml-auto">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="num">{formatMoney(q.subtotal, q.currencyCode)}</dd></div>
          {q.discountTotal > 0 ? <div className="flex justify-between"><dt className="text-muted">Descuentos</dt><dd className="num">- {formatMoney(q.discountTotal, q.currencyCode)}</dd></div> : null}
          {q.extraCharges > 0 ? <div className="flex justify-between"><dt className="text-muted">Gastos adicionales</dt><dd className="num">{formatMoney(q.extraCharges, q.currencyCode)}</dd></div> : null}
          <div className="flex justify-between"><dt className="text-muted">Impuestos</dt><dd className="num">{formatMoney(q.taxTotal, q.currencyCode)}</dd></div>
          <div className="flex justify-between border-t border-line pt-2"><dt className="font-bold">Total</dt><dd className="num font-bold">{formatMoney(q.total, q.currencyCode)}</dd></div>
          <div className="flex justify-between text-xs text-muted"><dt>Volumen / peso</dt><dd className="num">{formatNumber(q.volumeM3, 3)} m³ · {formatNumber(q.weightKg, 0)} kg</dd></div>
        </dl>
        {q.conditions ? <p className="mt-3 text-xs text-muted">Condiciones: {q.conditions}</p> : null}
      </section>

      {q.linkedOrderId ? (
        <p className="panel mt-5 text-sm">
          📦 Pedido generado: <Link className="text-primary font-bold" href={`/portal/pedidos/${q.linkedOrderId}`}>{q.linkedOrderCode}</Link> — confirmalo cuando corresponda.
        </p>
      ) : null}
    </>
  );
}
