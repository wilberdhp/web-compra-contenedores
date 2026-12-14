import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { formatMoney, formatNumber } from "@/lib/money";
import { getContainerView, ContainerError } from "@/modules/containers/service";
import {
  addContainerItemAction, removeContainerItemAction, renameContainerAction, updateContainerItemAction,
} from "@/modules/containers/actions";
import { requestQuotationFromContainerAction, submitContainerOrderAction } from "@/modules/conversions/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Contenedor comercial" };

const UNIT_LABEL: Record<string, string> = { UNIT: "Unidad", BOX: "Caja", PACKAGE: "Paquete", BULK: "Bulto" };

export default async function ContainerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireSession(`/portal/contenedores/${id}`);

  let view;
  try {
    view = await getContainerView(ctx, id);
  } catch (e) {
    if (e instanceof ContainerError) notFound();
    throw e;
  }
  const products = await prisma.product.findMany({
    where: { deletedAt: null, status: "ACTIVE", availableForOrder: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, sku: true, units: { select: { unitType: true, label: true, unitsPerUnit: true, isDefault: true } } },
  });
  const addresses = await prisma.address.findMany({
    where: { companyId: ctx.companyId ?? "—" }, orderBy: [{ isDefault: "desc" }, { city: "asc" }],
  });

  const m = view.metrics;
  const idempotencyKey = crypto.randomUUID();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{view.name}</h1>
          <div className="breadcrumb">
            <Link href="/portal/contenedores">Contenedores</Link> › {view.code} · {view.typeName} · <span className="badge badge-neutral">{view.status}</span>
          </div>
        </div>
        <Link href="/portal/contenedores" className="btn btn-ghost btn-sm">← Volver</Link>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      {/* RN-B05: métricas mostradas */}
      <section className="panel">
        <b className="text-[15px]">Métricas del borrador</b>
        <div className="mt-3 grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
          <div className="kpi"><div className="lbl">Ocupación</div><b className={`num ${m.occupancyLevel === "over" ? "text-danger" : m.occupancyLevel === "near" ? "text-warn" : ""}`}>{m.occupancyPct.toFixed(1)} %</b><div className="sub">{m.volumeM3.toFixed(3)} / {m.planningCapacityM3.toFixed(1)} m³</div></div>
          <div className="kpi"><div className="lbl">Espacio restante</div><b className="num">{m.remainingM3.toFixed(3)} m³</b><div className="sub">planificación {m.planningCapacityM3} m³</div></div>
          <div className="kpi"><div className="lbl">Peso estimado</div><b className="num">{formatNumber(m.weightKg, 0)} kg</b><div className="sub">{m.payloadPct.toFixed(1)} % del payload {formatNumber(m.maxPayloadKg, 0)} kg</div></div>
          <div className="kpi"><div className="lbl">Valor comercial</div><b className="num">{formatMoney(m.totalValue, view.currencyCode)}</b><div className="sub">{view.lineCount} línea(s)</div></div>
          <div className="kpi"><div className="lbl">Capacidad nominal</div><b className="num">{m.nominalCapacityM3.toFixed(1)} m³</b><div className="sub">referencia, no garantía</div></div>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded bg-line">
          <div className={`h-full ${m.occupancyLevel === "over" ? "bg-danger" : m.occupancyLevel === "near" ? "bg-warn" : "bg-primary"}`} style={{ width: `${Math.min(100, m.occupancyPct)}%` }} />
        </div>
        {m.warnings.map((w) => (
          <p key={w} className={`mt-2 text-xs ${w.startsWith("⚠️") || w.startsWith("⚖️") ? "form-error" : "text-muted"}`}>{w}</p>
        ))}
      </section>

      {view.editable ? (
        <section className="panel mt-5">
          <b className="text-[15px]">Agregar producto</b>
          <form action={addContainerItemAction} className="mt-3 grid gap-2 md:grid-cols-[2fr_1fr_0.8fr_auto]">
            <input type="hidden" name="containerId" value={view.id} />
            <select name="productId" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
              {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
            </select>
            <select name="unitType" className="rounded-sm border border-line px-2.5 py-2 text-sm">
              {["UNIT", "BOX", "PACKAGE", "BULK"].map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}
            </select>
            <input name="quantity" type="number" min="1" step="1" defaultValue={1} className="rounded-sm border border-line px-2.5 py-2 text-sm" aria-label="Cantidad" />
            <button className="btn btn-primary" type="submit">Agregar</button>
          </form>
          <p className="mt-2 text-xs text-muted">Mínimo RN-C04 y precio por tramo RN-C06 validados en servidor.</p>
        </section>
      ) : (
        <p className="panel mt-5 text-sm text-muted">Este contenedor está {view.status === "CONVERTED" ? "convertido en pedido" : "archivado"}: solo lectura.</p>
      )}

      <section className="panel mt-5">
        <b className="text-[15px]">Líneas</b>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="pb-2">Producto</th><th className="pb-2">Unidad</th><th className="pb-2 text-right">Cantidad</th><th className="pb-2 text-right">P. unit.</th><th className="pb-2 text-right">Total</th><th className="pb-2 text-right">m³ / kg</th>{view.editable ? <th className="pb-2"></th> : null}
              </tr>
            </thead>
            <tbody>
              {view.items.map((i) => (
                <tr key={i.id} className="border-t border-line">
                  <td className="py-2">{i.name}<div className="text-xs text-muted">{i.sku}</div></td>
                  <td>{UNIT_LABEL[i.unitType]} ×{i.unitsPerPack}</td>
                  <td className="text-right num">{i.quantity}</td>
                  <td className="text-right num">{formatMoney(i.unitPrice, view.currencyCode)}</td>
                  <td className="text-right num font-bold">{formatMoney(i.lineTotal, view.currencyCode)}</td>
                  <td className="text-right text-xs text-muted num">{formatNumber(i.volumeM3, 3)} / {formatNumber(i.weightKg, 1)}</td>
                  {view.editable ? (
                    <td className="py-1.5">
                      <div className="flex justify-end gap-1.5">
                        <form action={updateContainerItemAction} className="flex items-center gap-1.5">
                          <input type="hidden" name="containerId" value={view.id} />
                          <input type="hidden" name="itemId" value={i.id} />
                          <input name="quantity" type="number" min="1" step="1" defaultValue={i.quantity} className="w-16 rounded-sm border border-line px-1.5 py-1 text-xs" aria-label="Nueva cantidad" />
                          <button className="btn btn-ghost btn-sm" type="submit">Actualizar</button>
                        </form>
                        <form action={removeContainerItemAction}>
                          <input type="hidden" name="containerId" value={view.id} />
                          <input type="hidden" name="itemId" value={i.id} />
                          <button className="btn btn-danger btn-sm" type="submit">✕</button>
                        </form>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
              {view.items.length === 0 ? (
                <tr><td colSpan={7} className="py-4 text-center text-muted">Sin líneas todavía — agrega el primer producto.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {view.editable ? (
        <section className="panel mt-5">
          <b className="text-[15px]">Acciones (RN-B06 / RN-K04)</b>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <form action={requestQuotationFromContainerAction} className="grid gap-2">
              <input type="hidden" name="containerId" value={view.id} />
              <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
              <button className="btn btn-ghost" type="submit" disabled={view.items.length === 0}>🧾 Solicitar cotización</button>
              <p className="text-xs text-muted">Crea una solicitud <b>SENT</b> con snapshot de líneas y marca el borrador.</p>
            </form>
            <form action={submitContainerOrderAction} className="grid gap-2">
              <input type="hidden" name="containerId" value={view.id} />
              <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
              <select name="deliveryAddressId" className="rounded-sm border border-line px-2.5 py-2 text-sm" defaultValue={addresses.find((a) => a.isDefault)?.id ?? ""}>
                <option value="">Sin dirección definida</option>
                {addresses.map((a) => <option key={a.id} value={a.id}>{a.label ?? "Dirección"} — {a.city} ({a.country})</option>)}
              </select>
              <button className="btn btn-primary" type="submit" disabled={view.items.length === 0}>📦 Convertir en pedido</button>
              <p className="text-xs text-muted">Crea un pedido <b>SUBMITTED</b> con origen <code>FROM_CONTAINER</code> y marca el contenedor CONVERTED (idempotente).</p>
            </form>
          </div>
        </section>
      ) : null}

      <section className="panel mt-5">
        <b className="text-[15px]">Datos del borrador</b>
        <form action={renameContainerAction} className="mt-3 grid gap-2 md:grid-cols-[2fr_1fr_auto]">
          <input type="hidden" name="containerId" value={view.id} />
          <input name="name" defaultValue={view.name} required className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <input name="notes" defaultValue={view.notes ?? ""} placeholder="Notas" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <button className="btn btn-ghost" type="submit" disabled={!view.editable}>Guardar</button>
        </form>
      </section>
    </>
  );
}
