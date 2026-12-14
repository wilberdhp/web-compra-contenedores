import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/session";
import { formatDate, formatDateTime } from "@/lib/money";
import { listPhysicalContainers, listShipments, listShipmentStatusTypes } from "@/modules/logistics/service";
import {
  addContainerItemAction, advanceStatusAction, createContainerAction,
  createShipmentAction, saveStatusTypeAction, setContainerStatusAction,
} from "@/modules/logistics/actions";
import { AdminAlerts } from "@/components/admin/alerts";
import type { ShipmentStatus } from "@prisma/client";

export const metadata: Metadata = { title: "Logística" };

const SHIP_BADGE: Record<string, string> = {
  PREPARATION: "badge-neutral", CONSOLIDATION: "badge-neutral", LOADING: "badge-warn",
  DEPARTURE: "badge-warn", IN_TRANSIT: "badge-ok", PORT_ARRIVAL: "badge-warn",
  CUSTOMS: "badge-warn", RELEASED: "badge-ok", LOCAL_DELIVERY: "badge-ok", DELIVERED: "badge-ok",
};
const CONT_STATUSES = ["PLANNED", "LOADING", "LOADED", "DEPARTED", "IN_TRANSIT", "ARRIVED", "CUSTOMS", "RELEASED", "DELIVERING", "DELIVERED"];

/** Logística (F9): envíos con estados configurables y eventos (RN-L02/L03), contenedores físicos con consolidación (RN-L01) y plan de carga (RN-L04). */
export default async function AdminLogisticsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requirePermission("logistics.read");
  const [shipments, containers, statusTypes, shippableOrders, carriers, containerTypes, warehouses, companies] = await Promise.all([
    listShipments(ctx),
    listPhysicalContainers(ctx),
    listShipmentStatusTypes(),
    prisma.order.findMany({ where: { status: { in: ["CONFIRMED", "PROCESSING", "IN_LOGISTICS"] }, deletedAt: null }, orderBy: { createdAt: "desc" }, take: 20, include: { company: { select: { legalName: true, tradeName: true } } } }),
    prisma.carrier.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.containerType.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    prisma.warehouse.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    prisma.company.findMany({ where: { status: "APPROVED" }, select: { id: true, legalName: true, tradeName: true }, orderBy: { legalName: "asc" } }),
  ]);
  const activeTypes = statusTypes.filter((t) => t.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
  const nextStatusOf = (current: ShipmentStatus): { code: ShipmentStatus; label: string } | null => {
    const idx = activeTypes.findIndex((t) => t.code === current);
    if (idx === -1 || idx + 1 >= activeTypes.length) return null;
    return { code: activeTypes[idx + 1]!.code, label: activeTypes[idx + 1]!.label };
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Logística</h1>
          <div className="breadcrumb">Contenedores físicos ≠ envíos (RN-L01) · estados configurables con validación de saltos (RN-L02) · eventos por cambio (RN-L03)</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <div className="grid gap-4 lg:grid-cols-2 max-lg:grid-cols-1">
        <div className="panel">
          <b className="text-[15px]">Nuevo envío desde pedido confirmado</b>
          <form action={createShipmentAction} className="mt-3 grid gap-2">
            <label className="grid gap-1 text-xs text-muted">Pedido
              <select name="orderId" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                {shippableOrders.length === 0 ? <option value="">— sin pedidos enviables —</option> : null}
                {shippableOrders.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.company.tradeName ?? o.company.legalName}</option>)}
              </select>
            </label>
            <div className="grid gap-2 md:grid-cols-2 max-md:grid-cols-1">
              <label className="grid gap-1 text-xs text-muted">Transportista
                <select name="carrierId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  <option value="">—</option>
                  {carriers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.mode})</option>)}
                </select>
              </label>
              <span className="text-xs text-muted self-end">Origen fijo v1: Shenzhen, China → destino del cliente.</span>
              <label className="grid gap-1 text-xs text-muted">ETD
                <input type="date" name="etd" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
              </label>
              <label className="grid gap-1 text-xs text-muted">ETA
                <input type="date" name="eta" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
              </label>
            </div>
            <button className="btn btn-primary w-fit" type="submit" disabled={shippableOrders.length === 0}>Crear envío</button>
          </form>
        </div>

        <div className="panel">
          <b className="text-[15px]">Nuevo contenedor físico (sello/booking)</b>
          <form action={createContainerAction} className="mt-3 grid gap-2">
            <div className="grid gap-2 md:grid-cols-2 max-md:grid-cols-1">
              <label className="grid gap-1 text-xs text-muted">Tipo
                <select name="containerTypeId" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  {containerTypes.map((t) => <option key={t.id} value={t.id}>{t.code} · útil {Number(t.planningCapacityM3)} m³ / {Number(t.maxPayloadKg)} kg</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">Transportista
                <select name="carrierId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  <option value="">—</option>
                  {carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">Nº contenedor
                <input name="containerNumber" placeholder="MSCU1234567" className="num rounded-sm border border-line px-2.5 py-2 text-sm" />
              </label>
              <label className="grid gap-1 text-xs text-muted">Nº sello
                <input name="sealNumber" placeholder="SEL-000123" className="num rounded-sm border border-line px-2.5 py-2 text-sm" />
              </label>
              <label className="grid gap-1 text-xs text-muted">Booking
                <input name="bookingNumber" placeholder="BK-2026-0912" className="num rounded-sm border border-line px-2.5 py-2 text-sm" />
              </label>
              <label className="grid gap-1 text-xs text-muted">Almacén de carga
                <select name="loadingWarehouseId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  <option value="">—</option>
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
                </select>
              </label>
            </div>
            <button className="btn btn-ghost w-fit" type="submit">Crear contenedor</button>
          </form>
        </div>
      </div>

      <div className="panel mt-5">
        <b className="text-[15px]">Envíos ({shipments.length})</b>
        <div className="mt-3 grid gap-4">
          {shipments.length === 0 ? <p className="text-sm text-muted">Sin envíos aún: crea uno desde un pedido confirmado.</p> : null}
          {shipments.map((s) => {
            const next = nextStatusOf(s.status);
            return (
              <div key={s.id} className="rounded-sm border border-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b className="num">{s.code}</b>
                  <span className={`badge ${SHIP_BADGE[s.status] ?? "badge-neutral"}`}>{s.statusLabel}</span>
                  <span className="text-xs text-muted">{s.companyName ?? "consolidado"} · {s.origin} → {s.destination}{s.carrierName ? ` · ${s.carrierName}` : ""}</span>
                  <span className="text-xs num text-muted">ETD {s.etd ? formatDate(s.etd) : "—"} · ETA {s.eta ? formatDate(s.eta) : "—"}</span>
                  <b className="num text-sm">{s.totalVolumeM3} m³ · {s.totalWeightKg} kg</b>
                </div>
                {next ? (
                  <form action={advanceStatusAction} className="mt-2 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="status" value={next.code} />
                    <label className="grid gap-0.5 text-xs text-muted">Siguiente estado
                      <input readOnly value={next.label} className="rounded-sm border border-line px-2 py-1.5 text-sm bg-surface" />
                    </label>
                    <label className="grid gap-0.5 text-xs text-muted">Ubicación
                      <input name="location" placeholder="p. ej. Puerto de Balboa" className="rounded-sm border border-line px-2 py-1.5 text-sm" />
                    </label>
                    <label className="grid gap-0.5 text-xs text-muted flex-1 min-w-[180px]">Descripción del evento
                      <input name="description" placeholder="Contenedores embarcados" className="rounded-sm border border-line px-2 py-1.5 text-sm" />
                    </label>
                    <button className="btn btn-primary btn-sm" type="submit">Avanzar (evento + auditoría)</button>
                  </form>
                ) : <p className="mt-2 text-xs text-muted">Estado final alcanzado.</p>}
                <div className="mt-2 text-xs text-muted">Línea de tiempo: {s.events.map((e) => `${formatDateTime(e.eventAt)} ${e.status}`).join(" → ") || "sin eventos"}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="panel mt-5">
        <b className="text-[15px]">Contenedores físicos y plan de carga ({containers.length})</b>
        <div className="mt-3 grid gap-4">
          {containers.map((c) => (
            <div key={c.id} className="rounded-sm border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="num">{c.code}</b>
                <span className="badge badge-neutral">{c.status}</span>
                <span className="text-xs text-muted">{c.typeName}{c.containerNumber ? ` · ${c.containerNumber}` : ""}{c.sealNumber ? ` · sello ${c.sealNumber}` : ""}{c.bookingNumber ? ` · booking ${c.bookingNumber}` : ""}{c.shipmentCode ? ` · ${c.shipmentCode}` : ""}</span>
                <form action={setContainerStatusAction} className="flex items-center gap-1.5">
                  <input type="hidden" name="id" value={c.id} />
                  <select name="status" defaultValue={c.status} className="rounded-sm border border-line px-2 py-1.5 text-sm">
                    {CONT_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                  <button className="btn btn-ghost btn-sm" type="submit">Actualizar</button>
                </form>
              </div>
              <div className="mt-2 text-xs">
                <div className="h-2 w-full rounded-full bg-surface border border-line overflow-hidden">
                  <div className={`h-full ${c.occupancyPct >= 100 ? "bg-danger" : c.occupancyPct >= 90 ? "bg-warn" : "bg-ok"}`} style={{ width: `${Math.min(100, c.occupancyPct)}%` }} />
                </div>
                <span className="num text-muted">{c.occupancyPct}% capacidad útil · {c.plannedVolumeM3} m³ · {c.plannedWeightKg} kg ({c.weightPct}% payload)</span>
                {c.warnings.filter((w) => w.level !== "INFO").map((w) => (
                  <div key={w.message} className={`mt-1 text-xs ${w.level === "EXCESS" ? "text-danger" : "text-warn"}`}>⚠️ {w.message}</div>
                ))}
              </div>
              <div className="mt-1 text-xs text-muted">Carga consolidada: {c.items.map((i) => `${i.companyName ?? "—"}: ${i.description} (${i.quantity} u)`).join(" · ") || "vacío"}</div>
              {["PLANNED", "LOADING", "LOADED"].includes(c.status) ? (
                <form action={addContainerItemAction} className="mt-2 grid gap-1.5 rounded-sm border border-dashed border-line p-2.5 md:grid-cols-[180px_1fr_90px_120px_auto] max-md:grid-cols-1">
                  <input type="hidden" name="containerId" value={c.id} />
                  <label className="grid gap-0.5 text-xs text-muted">Cliente (consolidación)
                    <select name="companyId" className="rounded-sm border border-line px-2 py-1.5 text-sm">
                      <option value="">— sin cliente —</option>
                      {companies.map((co) => <option key={co.id} value={co.id}>{co.tradeName ?? co.legalName}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-0.5 text-xs text-muted">Descripción de la carga
                    <input name="description" required placeholder="Mercancía" className="rounded-sm border border-line px-2 py-1.5 text-sm" />
                  </label>
                  <label className="grid gap-0.5 text-xs text-muted">Cant.
                    <input name="quantity" type="number" step="1" min="1" required defaultValue={1} className="num rounded-sm border border-line px-2 py-1.5 text-sm" />
                  </label>
                  <label className="grid gap-0.5 text-xs text-muted">m³ / kg
                    <span className="grid grid-cols-2 gap-1">
                      <input name="volumeM3" type="number" step="0.01" min="0" required defaultValue={1} className="num rounded-sm border border-line px-2 py-1.5 text-sm" aria-label="m3" />
                      <input name="weightKg" type="number" step="0.1" min="0" required defaultValue={100} className="num rounded-sm border border-line px-2 py-1.5 text-sm" aria-label="kg" />
                    </span>
                  </label>
                  <button className="btn btn-ghost btn-sm self-end" type="submit">Añadir carga</button>
                </form>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <div className="panel mt-5">
        <b className="text-[15px]">Estados de envío configurables (RN-L02)</b>
        <p className="mt-1 text-xs text-muted">Orden, etiqueta y actividad editables; el servicio valida saltos inválidos según esta tabla.</p>
        <div className="mt-3 grid gap-2 md:grid-cols-2 max-md:grid-cols-1">
          {statusTypes.map((t) => (
            <form key={t.code} action={saveStatusTypeAction} className="grid items-center gap-1.5 rounded-sm border border-line p-2.5 md:grid-cols-[1fr_70px_90px_80px] max-md:grid-cols-1">
              <input type="hidden" name="code" value={t.code} />
              <label className="grid gap-0.5 text-xs text-muted">{t.code}
                <input name="label" defaultValue={t.label} className="rounded-sm border border-line px-2 py-1.5 text-sm" />
              </label>
              <label className="grid gap-0.5 text-xs text-muted">Orden
                <input name="sortOrder" type="number" min="0" defaultValue={t.sortOrder} className="num rounded-sm border border-line px-2 py-1.5 text-sm" />
              </label>
              <label className="flex items-center gap-1.5 text-xs text-muted">
                <input type="checkbox" name="isActive" defaultChecked={t.isActive} /> activo
              </label>
              <button className="btn btn-ghost btn-sm" type="submit">Guardar</button>
            </form>
          ))}
        </div>
      </div>
    </>
  );
}
