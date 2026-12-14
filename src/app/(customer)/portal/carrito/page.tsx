import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { formatMoney, formatNumber } from "@/lib/money";
import { getCartView } from "@/modules/cart/service";
import { clearCartAction, removeCartItem, updateCartItem } from "@/modules/cart/actions";
import { requestQuotationFromCartAction, submitCartOrderAction } from "@/modules/conversions/actions";
import { AdminAlerts } from "@/components/admin/alerts";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Carrito mayorista" };

const UNIT_LABEL: Record<string, string> = { UNIT: "Unidad", BOX: "Caja", PACKAGE: "Paquete", BULK: "Bulto" };

export default async function CartPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/portal/carrito");
  const cart = await getCartView(ctx);
  const addresses = await prisma.address.findMany({
    where: { companyId: ctx.companyId ?? "—" }, orderBy: [{ isDefault: "desc" }, { city: "asc" }],
  });
  const idempotencyKey = crypto.randomUUID();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Carrito mayorista</h1>
          <div className="breadcrumb">Persistente en BD (RN-K01) · mínimos y totales validados en servidor (RN-C04/K02)</div>
        </div>
        <Link href="/catalogo" className="btn btn-primary btn-sm">🛒 Seguir comprando</Link>
      </div>

      <AdminAlerts ok={sp.ok} err={sp.err} />

      {cart.warnings.length > 0 ? (
        <div className="form-error mb-4">
          {cart.warnings.map((w) => <p key={w}>⚠️ {w}</p>)}
        </div>
      ) : null}

      {cart.lines.length === 0 ? (
        <EmptyState
          icon="🛒"
          title="Tu carrito está vacío"
          text="Explorá el catálogo mayorista y agregá productos por unidad, caja o bulto. Los mínimos de compra y los precios por volumen se validan automáticamente."
          cta={<Link href="/catalogo" className="btn btn-primary btn-sm">Explorar catálogo</Link>}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_300px] max-[1024px]:grid-cols-1">
          <div className="grid gap-3">
            {cart.lines.map((l) => (
              <div key={l.id} className={`panel ${!l.available || !l.meetsMinimum ? "border-warn" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link href={`/catalogo/${l.productSlug}`} className="font-bold text-primary">{l.name}</Link>
                    <div className="text-xs text-muted">SKU {l.sku} · {UNIT_LABEL[l.unitType]} ×{l.unitsPerPack} unid.</div>
                    {!l.meetsMinimum ? <div className="mt-1 text-xs text-warn">Mínimo requerido: {l.minHint}</div> : null}
                    {!l.available ? <div className="mt-1 text-xs text-danger">Ya no disponible para pedir</div> : null}
                  </div>
                  <div className="text-right">
                    <b className="num">{formatMoney(l.lineTotal, cart.currencyCode)}</b>
                    <div className="text-xs text-muted num">{formatMoney(l.unitPrice, cart.currencyCode)} / {(UNIT_LABEL[l.unitType] ?? l.unitType).toLowerCase()}</div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <form action={updateCartItem} className="flex items-center gap-2">
                    <input type="hidden" name="itemId" value={l.id} />
                    <label className="text-sm text-muted" htmlFor={`q-${l.id}`}>Cantidad</label>
                    <input
                      id={`q-${l.id}`}
                      name="quantity"
                      type="number"
                      min="0.001"
                      step="1"
                      defaultValue={l.quantity}
                      className="w-24 rounded-sm border border-line px-2.5 py-1.5 text-sm"
                    />
                    <button className="btn btn-ghost btn-sm" type="submit">Actualizar</button>
                  </form>
                  <form action={removeCartItem}>
                    <input type="hidden" name="itemId" value={l.id} />
                    <button className="btn btn-danger btn-sm" type="submit">Quitar</button>
                  </form>
                  <span className="ml-auto text-xs text-muted num">
                    {formatNumber(l.volumeM3, 4)} m³ · {formatNumber(l.weightKg, 2)} kg · IVA {l.taxRatePct} %
                  </span>
                </div>
              </div>
            ))}
            <form action={clearCartAction}>
              <button className="btn btn-ghost btn-sm" type="submit">Vaciar carrito</button>
            </form>
          </div>

          <aside className="panel h-fit">
            <h2 className="mb-3 text-[15.5px] font-bold">Resumen</h2>
            <dl className="grid gap-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="num">{formatMoney(cart.totals.subtotal, cart.currencyCode)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Impuestos (IVA)</dt><dd className="num">{formatMoney(cart.totals.taxes, cart.currencyCode)}</dd></div>
              <div className="mt-1 flex justify-between border-t border-line pt-2 text-base"><dt className="font-bold">Total</dt><dd className="num font-bold">{formatMoney(cart.totals.total, cart.currencyCode)}</dd></div>
              <div className="mt-2 flex justify-between text-xs text-muted"><dt>Volumen total</dt><dd className="num">{formatNumber(cart.totals.volumeM3, 4)} m³</dd></div>
              <div className="flex justify-between text-xs text-muted"><dt>Peso total</dt><dd className="num">{formatNumber(cart.totals.weightKg, 3)} kg</dd></div>
            </dl>
            <p className="mt-3 text-xs text-muted">
              Los precios por volumen se recalculan en servidor según tu lista asignada (RN-C06).
            </p>

            {/* Conversiones RN-K04: idempotentes por Idempotency-Key generada al renderizar el formulario */}
            <div className="mt-4 border-t border-line pt-4">
              <b className="text-[15px]">Conversión</b>
              <form action={requestQuotationFromCartAction} className="mt-3">
                <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
                <button className="btn btn-ghost w-full" type="submit" disabled={!cart.convertible}>🧾 Solicitar cotización</button>
              </form>
              <form action={submitCartOrderAction} className="mt-3 grid gap-2">
                <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
                <select name="deliveryAddressId" className="rounded-sm border border-line px-2.5 py-2 text-sm" defaultValue={addresses.find((a) => a.isDefault)?.id ?? ""}>
                  <option value="">Sin dirección de entrega</option>
                  {addresses.map((a) => <option key={a.id} value={a.id}>{a.label ?? "Dirección"} — {a.city} ({a.country})</option>)}
                </select>
                <textarea name="customerNotes" placeholder="Notas para el pedido (opcional)" rows={2} className="rounded-sm border border-line px-2.5 py-2 text-sm" />
                <button className="btn btn-primary w-full" type="submit" disabled={!cart.convertible}>📦 Convertir en pedido</button>
              </form>
              {!cart.convertible ? (
                <p className="mt-2 text-xs text-warn">Resolvé los avisos de arriba para habilitar la conversión (RN-K03).</p>
              ) : (
                <p className="mt-2 text-xs text-muted">Ambas acciones validan todo en servidor y son idempotentes (RN-K04): el carrito queda CONVERTED y se crea uno nuevo al volver a comprar.</p>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
