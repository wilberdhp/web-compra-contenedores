import Link from "next/link";
import type { Metadata } from "next";
import { requireSession } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { formatMoney, formatNumber, formatDate } from "@/lib/money";
import { getOrderDetailView } from "@/modules/orders/service";
import { transitionOrderAction } from "@/modules/orders/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Pedido — administración" };

const UNIT_LABEL: Record<string, string> = { UNIT: "Unidad", BOX: "Caja", PACKAGE: "Paquete", BULK: "Bulto" };

export default async function AdminOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireSession(`/admin/pedidos/${id}`);
  let order;
  try {
    order = await getOrderDetailView(ctx, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") throw new Error("404");
    throw e;
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Pedido {order.code}</h1>
          <div className="breadcrumb">
            <Link href="/admin/pedidos">Pedidos</Link> › {order.companyName} · <span className="badge badge-neutral">{order.status}</span> · origen {order.origin} · {formatDate(order.createdAt)}
          </div>
        </div>
        <div className="flex gap-2">
          <Link href={`/admin/cotizaciones/nueva?companyId=&orderId=${order.id}`} className="btn btn-ghost btn-sm">🧾 Crear cotización</Link>
          <Link href="/admin/pedidos" className="btn btn-ghost btn-sm">← Volver</Link>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <div className="grid gap-5 lg:grid-cols-[1fr_340px] max-[1024px]:grid-cols-1">
        <section className="panel">
          <b className="text-[15px]">Líneas (snapshot congelado RN-O03)</b>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm min-w-[600px]">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="pb-2">Producto</th><th className="pb-2">Unidad</th><th className="pb-2 text-right">Cant.</th>
                  <th className="pb-2 text-right">P. unit.</th><th className="pb-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((i) => (
                  <tr key={i.id} className="border-t border-line">
                    <td className="py-2">{i.name}<div className="text-xs text-muted">{i.sku}</div></td>
                    <td>{UNIT_LABEL[i.unitType]} ×{i.unitsPerPack}</td>
                    <td className="text-right num">{i.quantity}</td>
                    <td className="text-right num">{formatMoney(i.unitPrice, order.currencyCode)}</td>
                    <td className="text-right num font-bold">{formatMoney(i.lineTotal, order.currencyCode)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="mt-4 grid gap-1.5 text-sm md:w-72 md:ml-auto">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="num">{formatMoney(order.subtotal, order.currencyCode)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">IVA</dt><dd className="num">{formatMoney(order.taxTotal, order.currencyCode)}</dd></div>
            <div className="flex justify-between border-t border-line pt-2"><dt className="font-bold">Total</dt><dd className="num font-bold">{formatMoney(order.total, order.currencyCode)}</dd></div>
            <div className="flex justify-between text-xs text-muted"><dt>Volumen / peso</dt><dd className="num">{formatNumber(order.volumeM3, 3)} m³ · {formatNumber(order.weightKg, 0)} kg</dd></div>
          </dl>
          {order.customerNotes ? <p className="mt-3 text-xs text-muted">📝 Notas del cliente: {order.customerNotes}</p> : null}
        </section>

        <aside className="grid gap-5">
          <section className="panel">
            <b className="text-[15px]">Transiciones disponibles</b>
            <p className="mt-1 text-xs text-muted">Según la tabla de BUSINESS_RULES §4 y tu rol. REJECTED/CANCELLED exigen motivo (RN-O04).</p>
            <div className="mt-3 grid gap-2">
              {order.availableTransitions.length === 0 ? (
                <p className="text-sm text-muted">Sin transiciones disponibles para tu rol en el estado {order.status}.</p>
              ) : null}
              {order.availableTransitions.map((t) => (
                <form key={t.to} action={transitionOrderAction} className="grid gap-1.5 border border-line rounded-sm p-2.5">
                  <input type="hidden" name="orderId" value={order.id} />
                  <input type="hidden" name="to" value={t.to} />
                  <b className="text-sm">{t.label} <span className="text-xs text-muted font-normal">→ {t.to}</span></b>
                  {t.needsReason ? (
                    <textarea name="note" rows={2} placeholder="Motivo (mínimo 5 caracteres, queda auditado)" className="rounded-sm border border-line px-2.5 py-1.5 text-xs" />
                  ) : (
                    <input name="note" placeholder="Nota (opcional)" className="rounded-sm border border-line px-2.5 py-1.5 text-xs" />
                  )}
                  <button className={`btn btn-sm ${t.needsReason ? "btn-danger" : t.to === "CONFIRMED" || t.to === "DELIVERED" ? "btn-primary" : "btn-ghost"}`} type="submit">Ejecutar</button>
                </form>
              ))}
            </div>
          </section>

          <section className="panel">
            <b className="text-[15px]">Historial (RN-O01)</b>
            <ul className="mt-2 grid gap-1.5 text-sm">
              {order.history.map((h) => (
                <li key={h.id} className="border-b border-dashed border-line pb-1.5">
                  <b>{h.fromStatus ?? "—"} → {h.toStatus}</b> <span className="text-xs text-muted">· {formatDate(h.createdAt)}</span>
                  {h.changedByName ? <div className="text-xs text-muted">por {h.changedByName}</div> : null}
                  {h.note ? <div className="text-xs text-muted">“{h.note}”</div> : null}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
