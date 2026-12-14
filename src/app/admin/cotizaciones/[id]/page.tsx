import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { formatMoney, formatDate, formatNumber } from "@/lib/money";
import { getQuotationView } from "@/modules/quotations/service";
import {
  addQuotationLineAction, cancelQuotationAction, issueProposalAction,
  removeQuotationLineAction, updateQuotationLineAction,
} from "@/modules/quotations/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Cotización — administración" };

const UNIT_LABEL: Record<string, string> = { UNIT: "Unidad", BOX: "Caja", PACKAGE: "Paquete", BULK: "Bulto" };

export default async function AdminQuotationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireSession(`/admin/cotizaciones/${id}`);
  let q;
  try {
    q = await getQuotationView(ctx, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") throw new Error("404");
    throw e;
  }
  const products = await prisma.product.findMany({
    where: { deletedAt: null, status: "ACTIVE" },
    select: { id: true, name: true, sku: true },
    orderBy: { name: "asc" },
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Cotización {q.code}</h1>
          <div className="breadcrumb">
            <Link href="/admin/cotizaciones">Cotizaciones</Link> › {q.companyName} ({q.taxId}) · <span className="badge badge-warn">{q.status}</span>
            {q.validUntil ? ` · vigente hasta ${formatDate(q.validUntil)}` : ""}
            {q.linkedOrderCode ? ` · pedido ${q.linkedOrderCode}` : ""}
          </div>
        </div>
        <div className="flex gap-2">
          {q.documentId ? <a className="btn btn-ghost btn-sm" href={`/api/documents/${q.documentId}/download`} target="_blank">📄 PDF</a> : null}
          <Link href="/admin/cotizaciones" className="btn btn-ghost btn-sm">← Volver</Link>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      {q.status === "ACCEPTED" && q.acceptedSnapshot ? (
        <p className="panel text-sm text-muted">
          🔒 Aceptada {formatDate(q.acceptedAt)} — versión congelada <b>{q.acceptedVersion}</b> (RN-Q04): los cambios de catálogo posteriores no alteran esta cotización ni el pedido generado.
        </p>
      ) : null}

      <section className="panel">
        <b className="text-[15px]">Líneas</b>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="pb-2">Producto</th><th className="pb-2">Unidad</th><th className="pb-2 text-right">Cant.</th>
                <th className="pb-2 text-right">P. unit.</th><th className="pb-2 text-right">Desc. %</th>
                <th className="pb-2 text-right">IVA</th><th className="pb-2 text-right">Total</th>
                {q.canEdit ? <th className="pb-2">Ajuste rápido</th> : null}
              </tr>
            </thead>
            <tbody>
              {q.items.map((i) => (
                <tr key={i.id} className="border-t border-line">
                  <td className="py-2">{i.name}<div className="text-xs text-muted">{i.sku}</div></td>
                  <td>{UNIT_LABEL[i.unitType]} ×{i.unitsPerPack}</td>
                  <td className="text-right num">{i.quantity}</td>
                  <td className="text-right num">{formatMoney(i.unitPrice, q.currencyCode)}</td>
                  <td className="text-right num">{i.discountPct}</td>
                  <td className="text-right num">{i.taxRatePct} %</td>
                  <td className="text-right num font-bold">{formatMoney(i.lineTotal, q.currencyCode)}</td>
                  {q.canEdit ? (
                    <td className="py-1.5">
                      <div className="flex items-center gap-1.5">
                        <form action={updateQuotationLineAction} className="flex items-center gap-1">
                          <input type="hidden" name="quotationId" value={q.id} />
                          <input type="hidden" name="itemId" value={i.id} />
                          <input name="quantity" type="number" min="1" step="1" defaultValue={i.quantity} className="w-16 rounded-sm border border-line px-1.5 py-1 text-xs" aria-label="Cantidad" />
                          <input name="discountPct" type="number" min="0" max="100" step="0.5" defaultValue={i.discountPct} className="w-14 rounded-sm border border-line px-1.5 py-1 text-xs" aria-label="Descuento %" />
                          <button className="btn btn-ghost btn-sm" type="submit">✓</button>
                        </form>
                        <form action={removeQuotationLineAction}>
                          <input type="hidden" name="quotationId" value={q.id} />
                          <input type="hidden" name="itemId" value={i.id} />
                          <button className="btn btn-danger btn-sm" type="submit">✕</button>
                        </form>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {q.canEdit ? (
          <form action={addQuotationLineAction} className="mt-4 grid gap-2 border-t border-line pt-4 md:grid-cols-[2fr_0.8fr_0.7fr_0.6fr_auto] max-md:grid-cols-1">
            <input type="hidden" name="quotationId" value={q.id} />
            <select name="productId" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
              <option value="">Agregar producto…</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
            </select>
            <select name="unitType" className="rounded-sm border border-line px-2.5 py-2 text-sm">
              {["UNIT", "BOX", "PACKAGE", "BULK"].map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}
            </select>
            <input name="quantity" type="number" min="1" step="1" placeholder="Cant." required className="rounded-sm border border-line px-2.5 py-2 text-sm" />
            <input name="discountPct" type="number" min="0" max="100" step="0.5" placeholder="Desc. %" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
            <button className="btn btn-ghost" type="submit">Agregar</button>
          </form>
        ) : null}

        <dl className="mt-4 grid gap-1.5 text-sm md:w-80 md:ml-auto">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="num">{formatMoney(q.subtotal, q.currencyCode)}</dd></div>
          {q.extraCharges > 0 ? <div className="flex justify-between"><dt className="text-muted">Gastos adicionales</dt><dd className="num">{formatMoney(q.extraCharges, q.currencyCode)}</dd></div> : null}
          <div className="flex justify-between"><dt className="text-muted">IVA</dt><dd className="num">{formatMoney(q.taxTotal, q.currencyCode)}</dd></div>
          <div className="flex justify-between border-t border-line pt-2"><dt className="font-bold">Total</dt><dd className="num font-bold">{formatMoney(q.total, q.currencyCode)}</dd></div>
          <div className="flex justify-between text-xs text-muted"><dt>Volumen / peso</dt><dd className="num">{formatNumber(q.volumeM3, 3)} m³ · {formatNumber(q.weightKg, 0)} kg</dd></div>
        </dl>
        {q.conditions ? <p className="mt-3 text-xs text-muted">Condiciones: {q.conditions}</p> : null}
      </section>

      <section className="panel mt-5">
        <b className="text-[15px]">Acciones del equipo comercial (RN-Q01/Q03)</b>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          {q.canEdit ? (
            <form action={issueProposalAction} className="grid gap-2">
              <input type="hidden" name="quotationId" value={q.id} />
              <div className="grid grid-cols-[1fr_2fr] gap-2">
                <label className="grid gap-1 text-xs text-muted">Vigencia (días)
                  <input name="validUntilDays" type="number" min="1" max="180" defaultValue={15} className="rounded-sm border border-line px-2.5 py-2 text-sm" />
                </label>
                <label className="grid gap-1 text-xs text-muted">Condiciones al emitir
                  <input name="conditions" placeholder="Opcional: reemplaza las condiciones" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
                </label>
              </div>
              <button className="btn btn-primary" type="submit">📨 Emitir propuesta (SENT + PDF + notificación)</button>
            </form>
          ) : null}
          {q.status === "DRAFT" || q.status === "SENT" ? (
            <form action={cancelQuotationAction} className="grid gap-2">
              <input type="hidden" name="quotationId" value={q.id} />
              <input name="reason" placeholder="Motivo de cancelación (auditado)" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
              <button className="btn btn-danger" type="submit">Cancelar cotización</button>
            </form>
          ) : null}
          {q.status === "ACCEPTED" ? (
            <p className="text-sm text-muted">Propuesta aceptada por el cliente — el pedido quedó en <b>PENDING_ACCEPTANCE</b>; gestioná sus transiciones desde <Link className="text-primary" href="/admin/pedidos">Pedidos</Link>.</p>
          ) : null}
        </div>
      </section>
    </>
  );
}
