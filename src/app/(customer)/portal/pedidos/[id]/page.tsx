import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireSession } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { formatMoney, formatNumber, formatDate } from "@/lib/money";
import { getOrderDetailView } from "@/modules/orders/service";
import { transitionOrderAction } from "@/modules/orders/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Pedido" };

const UNIT_LABEL: Record<string, string> = { UNIT: "Unidad", BOX: "Caja", PACKAGE: "Paquete", BULK: "Bulto" };

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireSession(`/portal/pedidos/${id}`);
  let order;
  try {
    order = await getOrderDetailView(ctx, id);
  } catch (e) {
    // F10 (IDOR): un pedido de otra empresa se comporta como inexistente (404 uniforme)
    if (e instanceof AppError && ["NOT_FOUND", "FORBIDDEN"].includes(e.code)) notFound();
    throw e;
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Pedido {order.code}</h1>
          <div className="breadcrumb">
            <Link href="/portal/pedidos">Pedidos</Link> › <span className="badge badge-warn">{order.status}</span> · creado {formatDate(order.createdAt)}
          </div>
        </div>
        <Link href="/portal/pedidos" className="btn btn-ghost btn-sm">← Volver</Link>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      {order.availableTransitions.length > 0 ? (
        <section className="panel border-warn">
          <b className="text-[15px]">Acciones disponibles (RN-Q05)</b>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {order.availableTransitions.map((t) => (
              <form key={t.to} action={transitionOrderAction} className="grid gap-2">
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="to" value={t.to} />
                {t.needsReason ? (
                  <input name="note" placeholder="Motivo (mínimo 5 caracteres)" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
                ) : null}
                <button className={`btn ${t.to === "CONFIRMED" ? "btn-primary" : "btn-danger"}`} type="submit">
                  {t.to === "CONFIRMED" ? "✅ Confirmar pedido" : `❌ ${t.label}`}
                </button>
              </form>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1fr_320px] max-[1024px]:grid-cols-1">
        <section className="panel">
          <b className="text-[15px]">Líneas del pedido (snapshot RN-K04)</b>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm min-w-[620px]">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="pb-2">Producto</th><th className="pb-2">Unidad</th><th className="pb-2 text-right">Cantidad</th>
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
        </section>

        <aside className="grid gap-5">
          <section className="panel">
            <b className="text-[15px]">Totales</b>
            <dl className="mt-2 grid gap-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="num">{formatMoney(order.subtotal, order.currencyCode)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Impuestos</dt><dd className="num">{formatMoney(order.taxTotal, order.currencyCode)}</dd></div>
              <div className="flex justify-between border-t border-line pt-2"><dt className="font-bold">Total</dt><dd className="num font-bold">{formatMoney(order.total, order.currencyCode)}</dd></div>
              <div className="flex justify-between text-xs text-muted"><dt>Volumen / peso</dt><dd className="num">{formatNumber(order.volumeM3, 3)} m³ · {formatNumber(order.weightKg, 0)} kg</dd></div>
              {order.customerNotes ? <div className="mt-2 text-xs text-muted">📝 {order.customerNotes}</div> : null}
            </dl>
          </section>

          <section className="panel">
            <b className="text-[15px]">Historial de estados</b>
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
