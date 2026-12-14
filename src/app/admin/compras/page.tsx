import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { formatDate, formatMoney } from "@/lib/money";
import { listPurchaseOrders } from "@/modules/purchases/service";
import { createFromOrderAction, createManualAction, receivePurchaseAction, setPurchaseStatusAction } from "@/modules/purchases/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Compras" };

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "badge-neutral", SENT: "badge-warn", CONFIRMED: "badge-ok",
  PARTIAL: "badge-warn", RECEIVED: "badge-ok", CLOSED: "badge-neutral", CANCELLED: "badge-danger",
};

/** Órdenes de compra (F8): desde pedidos confirmados o manual, recepción por línea (RN-P03). */
export default async function AdminPurchasesPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string; status?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/admin/compras");
  const [ocs, suppliers, warehouses, confirmableOrders, locations] = await Promise.all([
    listPurchaseOrders(ctx, { status: sp.status as never }),
    prisma.supplier.findMany({ where: { status: "ACTIVE" }, select: { id: true, legalName: true }, orderBy: { legalName: "asc" } }),
    prisma.warehouse.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true } }),
    prisma.order.findMany({ where: { status: { in: ["CONFIRMED", "PROCESSING", "IN_LOGISTICS"] }, deletedAt: null }, select: { id: true, code: true, total: true }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.warehouseLocation.findMany({ where: { isActive: true }, select: { id: true, code: true, warehouse: { select: { code: true } } } }),
  ]);
  const products = await prisma.product.findMany({ where: { status: "ACTIVE", deletedAt: null }, select: { id: true, sku: true, name: true }, orderBy: { sku: "asc" } });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Compras</h1>
          <div className="breadcrumb">OC desde pedidos confirmados o manual · recepción por línea con diferencias/dañados (RN-P03) · permiso purchases.manage verificado en servidor</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <div className="grid gap-4 lg:grid-cols-2 max-lg:grid-cols-1">
        <div className="panel">
          <b className="text-[15px]">Nueva OC desde pedido confirmado</b>
          <form action={createFromOrderAction} className="mt-3 grid gap-2">
            <label className="grid gap-1 text-xs text-muted">Pedido
              <select name="orderId" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                {confirmableOrders.length === 0 ? <option value="">— sin pedidos confirmados —</option> : null}
                {confirmableOrders.map((o) => <option key={o.id} value={o.id}>{o.code} · {formatMoney(Number(o.total), "USD")}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted">Proveedor (costos de SupplierProduct — RN-P04)
              <select name="supplierId" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.legalName}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted">Almacén de recepción
              <select name="warehouseId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                <option value="">— elegir al recepcionar —</option>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted">Fecha esperada
              <input type="date" name="expectedDate" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
            </label>
            <button className="btn btn-primary w-fit" type="submit" disabled={confirmableOrders.length === 0}>Crear OC</button>
          </form>
        </div>

        <div className="panel">
          <b className="text-[15px]">Nueva OC manual de reposición</b>
          <form action={createManualAction} className="mt-3 grid gap-2">
            <div className="grid gap-2 md:grid-cols-2 max-md:grid-cols-1">
              <label className="grid gap-1 text-xs text-muted">Proveedor
                <select name="supplierId" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.legalName}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">Almacén destino
                <select name="warehouseId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  <option value="">— elegir al recepcionar —</option>
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
                </select>
              </label>
            </div>
            {[1, 2, 3].map((n) => (
              <div className="grid gap-2 md:grid-cols-[1fr_90px_110px] max-md:grid-cols-1" key={n}>
                <label className="grid gap-1 text-xs text-muted">Producto {n}{n === 1 ? " (obligatorio)" : ""}
                  <select name={`productId${n}`} required={n === 1} className="rounded-sm border border-line px-2.5 py-2 text-sm">
                    <option value="">—</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-xs text-muted">Cant.
                  <input name={`quantity${n}`} type="number" step="1" min="0" required={n === 1} className="num rounded-sm border border-line px-2.5 py-2 text-sm" />
                </label>
                <label className="grid gap-1 text-xs text-muted">Costo unit.
                  <input name={`unitCost${n}`} type="number" step="0.0001" min="0" placeholder="auto" className="num rounded-sm border border-line px-2.5 py-2 text-sm" />
                </label>
              </div>
            ))}
            <button className="btn btn-ghost w-fit" type="submit">Crear OC manual</button>
          </form>
        </div>
      </div>

      <div className="panel mt-5">
        <b className="text-[15px]">Órdenes de compra ({ocs.length})</b>
        <form method="get" className="mt-2 flex flex-wrap items-center gap-2">
          <select name="status" defaultValue={sp.status ?? ""} className="rounded-sm border border-line px-2.5 py-1.5 text-sm">
            <option value="">Todos los estados</option>
            {["DRAFT", "SENT", "CONFIRMED", "PARTIAL", "RECEIVED", "CLOSED", "CANCELLED"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button className="btn btn-ghost btn-sm" type="submit">Filtrar</button>
        </form>
        <div className="mt-3 grid gap-4">
          {ocs.length === 0 ? <p className="text-sm text-muted">Sin OC con este filtro.</p> : null}
          {ocs.map((oc) => {
            const pendingLines = oc.lines.filter((l) => l.received + l.damaged < l.ordered);
            const receivable = oc.status === "CONFIRMED" || oc.status === "PARTIAL";
            return (
              <div key={oc.id} className="rounded-sm border border-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b className="num">{oc.code}</b>
                  <span className={`badge ${STATUS_BADGE[oc.status] ?? "badge-neutral"}`}>{oc.status}</span>
                  <span className="text-xs text-muted">{oc.supplierName}{oc.orderCode ? ` · pedido ${oc.orderCode}` : " · manual"}{oc.warehouseCode ? ` · ${oc.warehouseCode}` : ""} · creada {formatDate(oc.orderDate ?? oc.lines[0] ? new Date() : new Date())}</span>
                  <b>{formatMoney(oc.total, oc.currencyCode)}</b>
                  <div className="flex gap-1.5">
                    {oc.status === "DRAFT" ? (
                      <form action={setPurchaseStatusAction}><input type="hidden" name="id" value={oc.id} /><input type="hidden" name="status" value="SENT" /><button className="btn btn-ghost btn-sm" type="submit">Enviar a proveedor</button></form>
                    ) : null}
                    {oc.status === "SENT" ? (
                      <form action={setPurchaseStatusAction}><input type="hidden" name="id" value={oc.id} /><input type="hidden" name="status" value="CONFIRMED" /><button className="btn btn-ghost btn-sm" type="submit">Confirmar</button></form>
                    ) : null}
                    {["DRAFT", "SENT", "CONFIRMED"].includes(oc.status) ? (
                      <form action={setPurchaseStatusAction}><input type="hidden" name="id" value={oc.id} /><input type="hidden" name="status" value="CANCELLED" /><button className="btn btn-danger btn-sm" type="submit">Cancelar</button></form>
                    ) : null}
                    {oc.status === "RECEIVED" ? (
                      <form action={setPurchaseStatusAction}><input type="hidden" name="id" value={oc.id} /><input type="hidden" name="status" value="CLOSED" /><button className="btn btn-ghost btn-sm" type="submit">Cerrar</button></form>
                    ) : null}
                  </div>
                </div>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-sm min-w-[640px]">
                    <thead><tr className="text-left text-xs text-muted"><th className="pb-1">Producto</th><th className="pb-1">Pedidas</th><th className="pb-1">Recibidas</th><th className="pb-1">Dañadas</th><th className="pb-1">Costo unit.</th><th className="pb-1">Total línea</th></tr></thead>
                    <tbody>
                      {oc.lines.map((l) => (
                        <tr key={l.id} className="border-t border-line">
                          <td className="py-1.5"><b className="num">{l.sku}</b> <span className="text-xs text-muted">{l.productName}</span></td>
                          <td className="num">{l.ordered}</td>
                          <td className="num">{l.received}</td>
                          <td className={`num ${l.damaged > 0 ? "text-danger" : ""}`}>{l.damaged}</td>
                          <td className="num">{formatMoney(l.unitCost, oc.currencyCode)}</td>
                          <td className="num">{formatMoney(l.lineTotal, oc.currencyCode)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {receivable && pendingLines.length > 0 ? (
                  <form action={receivePurchaseAction} className="mt-3 rounded-sm border border-dashed border-line p-2.5">
                    <input type="hidden" name="id" value={oc.id} />
                    <div className="flex flex-wrap items-end gap-2">
                      <b className="text-[13px]">Recepción por línea</b>
                      <label className="grid gap-0.5 text-xs text-muted">Ubicación
                        <select name="locationId" className="rounded-sm border border-line px-2 py-1.5 text-sm">
                          <option value="">— general —</option>
                          {locations.filter((l) => !oc.warehouseCode || l.warehouse.code === oc.warehouseCode).map((l) => <option key={l.id} value={l.id}>{l.warehouse.code}/{l.code}</option>)}
                        </select>
                      </label>
                    </div>
                    {pendingLines.map((l) => {
                      const pend = l.ordered - l.received - l.damaged;
                      return (
                        <div key={l.id} className="mt-1.5 grid items-center gap-2 md:grid-cols-[1fr_100px_100px] max-md:grid-cols-1">
                          <input type="hidden" name={`itemId_${l.id}`} value={l.id} />
                          <span className="text-sm num">{l.sku} <span className="text-xs text-muted">pendiente {pend}</span></span>
                          <label className="text-xs text-muted">Recibidas
                            <input name={`rec_${l.id}`} type="number" step="1" min="0" max={pend} defaultValue={pend} className="num w-full rounded-sm border border-line px-2 py-1.5 text-sm" />
                          </label>
                          <label className="text-xs text-muted">Dañadas
                            <input name={`dam_${l.id}`} type="number" step="1" min="0" max={pend} defaultValue={0} className="num w-full rounded-sm border border-line px-2 py-1.5 text-sm" />
                          </label>
                        </div>
                      );
                    })}
                    <button className="btn btn-primary btn-sm mt-2" type="submit">Registrar recepción (stock + auditoría)</button>
                  </form>
                ) : null}
                {oc.status === "PARTIAL" && pendingLines.length === 0 ? <p className="mt-2 text-xs text-muted">Todas las líneas arrivaron; el estado se cerrará como RECEIVED en la próxima recepción.</p> : null}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
