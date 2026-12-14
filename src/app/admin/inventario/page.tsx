import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { formatDateTime, formatMoney } from "@/lib/money";
import { listMovements, listStock } from "@/modules/inventory/service";
import { createLocationAction, createWarehouseAction, recordMovementAction } from "@/modules/inventory/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Inventario" };

const TYPE_BADGE: Record<string, string> = {
  IN: "badge-ok", OUT: "badge-danger", TRANSFER: "badge-neutral", ADJUSTMENT: "badge-warn", DAMAGE: "badge-danger",
};

/** Inventario (F8): saldos, libro mayor de movimientos (RN-I01/I03), almacenes/ubicaciones y ajustes con motivo (RN-I02). */
export default async function AdminInventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string; wh?: string; productId?: string; type?: string; from?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/admin/inventario");
  const [stock, movements, warehouses, products] = await Promise.all([
    listStock(ctx, { warehouseId: sp.wh || undefined }),
    listMovements(ctx, {
      warehouseId: sp.wh || undefined,
      productId: sp.productId || undefined,
      type: sp.type as never,
      dateFrom: sp.from ? new Date(sp.from) : undefined,
      dateTo: sp.to ? new Date(`${sp.to}T23:59:59`) : undefined,
    }),
    prisma.warehouse.findMany({ where: { isActive: true }, include: { locations: { where: { isActive: true } } } }),
    prisma.product.findMany({ where: { status: "ACTIVE", deletedAt: null }, select: { id: true, sku: true, name: true }, orderBy: { sku: "asc" } }),
  ]);
  const totalOnHand = stock.reduce((s, r) => s + r.onHand, 0);
  const totalReserved = stock.reduce((s, r) => s + r.reserved, 0);
  const totalDamaged = stock.reduce((s, r) => s + r.damaged, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Inventario</h1>
          <div className="breadcrumb">El stock solo cambia mediante movimientos auditados (RN-I01) · bloqueo de fila y saldos no negativos salvo ajuste motivado (RN-I02)</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        <div className="kpi"><div className="lbl">📦 En mano</div><b className="num">{totalOnHand}</b></div>
        <div className="kpi"><div className="lbl">🔒 Reservado (pedidos confirmados)</div><b className="num">{totalReserved}</b></div>
        <div className="kpi"><div className="lbl">⚠️ Dañado</div><b className="num">{totalDamaged}</b></div>
        <div className="kpi"><div className="lbl">✅ Disponible</div><b className="num">{totalOnHand - totalReserved}</b></div>
      </div>

      <div className="panel mt-5">
        <b className="text-[15px]">Saldos por almacén ({stock.length} filas)</b>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead><tr className="text-left text-xs text-muted"><th className="pb-2">Producto</th><th className="pb-2">Almacén</th><th className="pb-2">Ubicación</th><th className="pb-2">En mano</th><th className="pb-2">Reservado</th><th className="pb-2">Disponible</th><th className="pb-2">Dañado</th></tr></thead>
            <tbody>
              {stock.map((r) => (
                <tr key={`${r.productId}:${r.warehouseCode}:${r.locationCode ?? ""}`} className="border-t border-line">
                  <td className="py-1.5"><b className="num">{r.sku}</b> <span className="text-xs text-muted">{r.productName}</span></td>
                  <td className="text-xs">{r.warehouseCode}</td>
                  <td className="text-xs text-muted num">{r.locationCode ?? "—"}</td>
                  <td className="num">{r.onHand}</td>
                  <td className="num">{r.reserved}</td>
                  <td className="num font-bold">{r.available}</td>
                  <td className={`num ${r.damaged > 0 ? "text-danger" : ""}`}>{r.damaged}</td>
                </tr>
              ))}
              {stock.length === 0 ? <tr><td colSpan={7} className="py-3 text-sm text-muted">Sin stock con este filtro.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 max-lg:grid-cols-1 mt-5">
        <div className="panel">
          <b className="text-[15px]">Registrar movimiento (ajustes exigen motivo)</b>
          <form action={recordMovementAction} className="mt-3 grid gap-2">
            <div className="grid gap-2 md:grid-cols-2 max-md:grid-cols-1">
              <label className="grid gap-1 text-xs text-muted">Tipo
                <select name="type" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  {["IN", "OUT", "TRANSFER", "ADJUSTMENT", "DAMAGE"].map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">Producto
                <select name="productId" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  {products.map((p) => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">Almacén origen
                <select name="warehouseId" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">Almacén destino (solo TRANSFER)
                <select name="toWarehouseId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  <option value="">—</option>
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">Ubicación
                <select name="locationId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  <option value="">— general —</option>
                  {warehouses.flatMap((w) => w.locations.map((l) => <option key={l.id} value={l.id}>{w.code}/{l.code}</option>))}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">Cantidad
                <input name="quantity" type="number" step="1" min="1" required className="num rounded-sm border border-line px-2.5 py-2 text-sm" />
              </label>
              <label className="grid gap-1 text-xs text-muted">Costo unitario (opcional)
                <input name="unitCost" type="number" step="0.0001" min="0" className="num rounded-sm border border-line px-2.5 py-2 text-sm" />
              </label>
              <label className="grid gap-1 text-xs text-muted">Motivo (obligatorio en OUT/DAMAGE/ADJUSTMENT)
                <input name="reason" placeholder="p. ej. conteo cíclico, vencimiento, merma" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
              </label>
            </div>
            <button className="btn btn-primary w-fit" type="submit">Registrar movimiento</button>
          </form>
        </div>

        <div className="panel">
          <b className="text-[15px]">Almacenes y ubicaciones</b>
          <div className="mt-3 grid gap-2">
            {warehouses.map((w) => (
              <div key={w.id} className="rounded-sm border border-line p-2.5">
                <b className="num text-sm">{w.code}</b> <span className="text-sm">{w.name}</span>
                <span className="text-xs text-muted"> · {w.city}, {w.country} · {w.locations.length} ubicaciones</span>
                <div className="mt-1 text-xs text-muted num">{w.locations.map((l) => l.code).join(" · ") || "sin ubicaciones"}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 grid gap-2 md:grid-cols-2 max-md:grid-cols-1">
            <form action={createWarehouseAction} className="grid gap-1.5 rounded-sm border border-dashed border-line p-2.5">
              <b className="text-[13px]">Nuevo almacén</b>
              <input name="code" placeholder="ALM-LIM" required className="num rounded-sm border border-line px-2 py-1.5 text-sm" />
              <input name="name" placeholder="Nombre" required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
              <input name="country" placeholder="País" required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
              <input name="city" placeholder="Ciudad" className="rounded-sm border border-line px-2 py-1.5 text-sm" />
              <button className="btn btn-ghost btn-sm w-fit" type="submit">Crear</button>
            </form>
            <form action={createLocationAction} className="grid gap-1.5 rounded-sm border border-dashed border-line p-2.5">
              <b className="text-[13px]">Nueva ubicación</b>
              <select name="warehouseId" required className="rounded-sm border border-line px-2 py-1.5 text-sm">
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
              </select>
              <input name="code" placeholder="C-02-A" required className="num rounded-sm border border-line px-2 py-1.5 text-sm" />
              <input name="capacityM3" type="number" step="0.1" min="0" placeholder="Capacidad m³" className="num rounded-sm border border-line px-2 py-1.5 text-sm" />
              <button className="btn btn-ghost btn-sm w-fit" type="submit">Crear</button>
            </form>
          </div>
        </div>
      </div>

      <div className="panel mt-5 p-0">
        <div className="p-4 pb-0">
          <b className="text-[15px]">Libro mayor de movimientos (RN-I03)</b>
          <form method="get" className="mt-2 grid gap-2 md:grid-cols-[1fr_1fr_120px_140px_140px_auto] max-md:grid-cols-1">
            <select name="wh" defaultValue={sp.wh ?? ""} className="rounded-sm border border-line px-2.5 py-2 text-sm">
              <option value="">Todos los almacenes</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
            </select>
            <select name="productId" defaultValue={sp.productId ?? ""} className="rounded-sm border border-line px-2.5 py-2 text-sm">
              <option value="">Todos los productos</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.sku}</option>)}
            </select>
            <select name="type" defaultValue={sp.type ?? ""} className="rounded-sm border border-line px-2.5 py-2 text-sm">
              <option value="">Tipo</option>
              {["IN", "OUT", "TRANSFER", "ADJUSTMENT", "DAMAGE"].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <input name="from" type="date" defaultValue={sp.from ?? ""} className="rounded-sm border border-line px-2.5 py-2 text-sm" aria-label="Desde" />
            <input name="to" type="date" defaultValue={sp.to ?? ""} className="rounded-sm border border-line px-2.5 py-2 text-sm" aria-label="Hasta" />
            <button className="btn btn-primary btn-sm" type="submit">Filtrar</button>
          </form>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm min-w-[860px]">
            <thead><tr className="text-left text-xs text-muted"><th className="p-3">Fecha</th><th className="p-3">Tipo</th><th className="p-3">Producto</th><th className="p-3">Almacén →</th><th className="p-3">Ref.</th><th className="p-3">Cant.</th><th className="p-3">Costo</th><th className="p-3">Motivo / Usuario</th></tr></thead>
            <tbody>
              {movements.length === 0 ? <tr><td colSpan={8} className="p-4 text-sm text-muted">Sin movimientos con este filtro.</td></tr> : null}
              {movements.map((m) => (
                <tr key={m.id} className="border-t border-line">
                  <td className="p-3 text-xs text-muted whitespace-nowrap">{formatDateTime(m.createdAt)}</td>
                  <td><span className={`badge ${TYPE_BADGE[m.type] ?? "badge-neutral"}`}>{m.type}</span></td>
                  <td className="text-sm"><b className="num">{m.sku}</b> <span className="text-xs text-muted">{m.productName}</span></td>
                  <td className="text-xs num">{m.warehouseCode}{m.toWarehouseCode ? ` → ${m.toWarehouseCode}` : ""}{m.fromLocation ? `/${m.fromLocation}` : ""}{m.toLocation ? ` → /${m.toLocation}` : ""}</td>
                  <td className="text-xs text-muted">{m.referenceType}{m.referenceId ? <span className="num"> · {m.referenceId.slice(0, 8)}…</span> : null}</td>
                  <td className="num font-bold">{m.quantity}</td>
                  <td className="num text-xs">{m.unitCost === null ? "—" : formatMoney(m.unitCost, "USD")}</td>
                  <td className="text-xs text-muted">{m.reason ?? "—"} <span className="text-[11px]">· {m.userName ?? "—"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
