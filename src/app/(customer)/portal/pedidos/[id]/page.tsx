import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { assertCompanyAccess, ForbiddenError } from "@/lib/company-access";
import { formatMoney, formatNumber, formatDate } from "@/lib/money";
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
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      items: { orderBy: { createdAt: "asc" } },
      statusHistory: { orderBy: { createdAt: "asc" } },
      deliveryAddress: true,
    },
  });
  if (!order) notFound();
  try {
    assertCompanyAccess(ctx, order.companyId); // anti-IDOR
  } catch {
    throw new ForbiddenError();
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

      <div className="grid gap-5 lg:grid-cols-[1fr_320px] max-[1024px]:grid-cols-1">
        <section className="panel">
          <b className="text-[15px]">Líneas del pedido (snapshot RN-K04)</b>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm min-w-[620px]">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="pb-2">Producto</th><th className="pb-2">Unidad</th><th className="pb-2 text-right">Cantidad</th>
                  <th className="pb-2 text-right">P. unit.</th><th className="pb-2 text-right">IVA</th><th className="pb-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((i) => (
                  <tr key={i.id} className="border-t border-line">
                    <td className="py-2">{i.nameSnapshot}<div className="text-xs text-muted">{i.skuSnapshot}</div></td>
                    <td>{UNIT_LABEL[i.unitType]} ×{i.unitsPerPack}</td>
                    <td className="text-right num">{Number(i.quantity)} <span className="text-xs text-muted">({Number(i.quantityBaseUnits)} unid.)</span></td>
                    <td className="text-right num">{formatMoney(i.unitPrice, order.currencyCode)}</td>
                    <td className="text-right num">{Number(i.taxRatePct)} %</td>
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
              {order.deliveryAddress ? (
                <div className="mt-2 text-xs text-muted">📍 Entrega: {order.deliveryAddress.label ?? "Dirección"} — {order.deliveryAddress.line1}, {order.deliveryAddress.city} ({order.deliveryAddress.country})</div>
              ) : null}
            </dl>
          </section>

          <section className="panel">
            <b className="text-[15px]">Historial de estados</b>
            <ul className="mt-2 grid gap-1.5 text-sm">
              {order.statusHistory.map((h) => (
                <li key={h.id} className="border-b border-dashed border-line pb-1.5">
                  <b>{h.toStatus}</b> <span className="text-xs text-muted">· {formatDate(h.createdAt)}</span>
                  {h.note ? <div className="text-xs text-muted">{h.note}</div> : null}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
