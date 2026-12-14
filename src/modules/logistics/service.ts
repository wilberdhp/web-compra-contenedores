import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { writeAudit } from "@/modules/audit/service";
import type { SessionContext } from "@/lib/session";
import type { Prisma, ShipmentStatus } from "@prisma/client";

/**
 * Logística (RN-L01…L05): contenedores físicos (marítimo real, sello/booking)
 * ≠ envíos (operación con seguimiento). Consolidación admite mercancía de
 * varios clientes (PhysicalContainerItem.companyId). Estados configurables con
 * validación de saltos (RN-L02), eventos por cambio (RN-L03) y métricas de
 * volumen/peso recalculadas de los ítems (RN-L05).
 */

type Tx = Prisma.TransactionClient;

export interface LoadPlanWarning {
  level: "INFO" | "WARNING" | "EXCESS";
  message: string;
}

/** Matemática pura del plan de carga (RN-L04, umbrales de RN-B04) — testeada sin BD. */
export function evaluateLoadPlan(input: { plannedVolumeM3: number; plannedWeightKg: number; planningCapacityM3: number; maxPayloadKg: number }): { occupancyPct: number; weightPct: number; warnings: LoadPlanWarning[] } {
  const occupancyPct = input.planningCapacityM3 > 0 ? Math.round((input.plannedVolumeM3 / input.planningCapacityM3) * 1000) / 10 : 0;
  const weightPct = input.maxPayloadKg > 0 ? Math.round((input.plannedWeightKg / input.maxPayloadKg) * 1000) / 10 : 0;
  const warnings: LoadPlanWarning[] = [];
  if (occupancyPct >= 100) warnings.push({ level: "EXCESS", message: `Exceso de capacidad: ${occupancyPct}% de la capacidad útil (${input.plannedVolumeM3} m³ de ${input.planningCapacityM3} m³). Se permite guardar pero queda marcado.` });
  else if (occupancyPct >= 90) warnings.push({ level: "WARNING", message: `Casi completo: ${occupancyPct}% de ocupación (≥ 90%).` });
  if (weightPct > 100) warnings.push({ level: "EXCESS", message: `Peso planificado supera el payload máximo (${weightPct}% de ${input.maxPayloadKg} kg).` });
  warnings.push({ level: "INFO", message: "La capacidad nominal no es garantía: distribución, dimensiones y restricciones logísticas se evalúan en logística." });
  return { occupancyPct, weightPct, warnings };
}

async function nextCode(tx: Tx, prefix: string, pad: number): Promise<string> {
  const year = new Date().getFullYear();
  const fullPrefix = `${prefix}-${year}-`;
  const count = await tx.shipment.count({ where: { code: { startsWith: fullPrefix } } });
  return `${fullPrefix}${String(count + 1).padStart(pad, "0")}`;
}

// ── Tipos de estado configurables (RN-L02) ──

export async function listShipmentStatusTypes() {
  return prisma.shipmentStatusType.findMany({ orderBy: { sortOrder: "asc" } });
}

export async function upsertShipmentStatusType(ctx: SessionContext, input: { code: ShipmentStatus; label: string; sortOrder: number; isActive: boolean }): Promise<void> {
  if (!can(ctx.roles, "logistics.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite administrar logística.");
  const existing = await prisma.shipmentStatusType.findUnique({ where: { code: input.code } });
  if (existing) {
    await prisma.shipmentStatusType.update({
      where: { code: input.code },
      data: { label: input.label, sortOrder: input.sortOrder, isActive: input.isActive },
    });
  } else {
    await prisma.shipmentStatusType.create({ data: input });
  }
  await writeAudit(ctx, {
    action: "logistics.status_type_change", entityType: "shipmentStatusType", entityId: input.code,
    before: existing ? { label: existing.label, sortOrder: existing.sortOrder, isActive: existing.isActive } : null,
    after: { label: input.label, sortOrder: input.sortOrder, isActive: input.isActive },
  });
}

/** El siguiente estado válido es el que sigue por `sortOrder` entre los activos (saltos inválidos → CONFLICT). */
export async function validateShipmentTransition(from: ShipmentStatus, to: ShipmentStatus): Promise<void> {
  const types = await prisma.shipmentStatusType.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
  const fromIdx = types.findIndex((t) => t.code === from);
  const toIdx = types.findIndex((t) => t.code === to);
  if (fromIdx === -1 || toIdx === -1) {
    throw new AppError("BUSINESS_RULE", "Estado de envío no configurado o inactivo en la administración (RN-L02).");
  }
  if (toIdx !== fromIdx + 1) {
    const expected = types[fromIdx + 1]?.label ?? "—";
    throw new AppError("CONFLICT", `Salto inválido: de "${types[fromIdx]!.label}" el siguiente estado es "${expected}" (RN-L02).`);
  }
}

// ── Envíos ──

export interface ShipmentView {
  id: string; code: string; companyId: string | null; companyName: string | null;
  status: ShipmentStatus; statusLabel: string; carrierName: string | null;
  origin: string; destination: string; etd: Date | null; eta: Date | null;
  totalVolumeM3: number; totalWeightKg: number; trackingUrl: string | null;
  items: Array<{ id: string; companyName: string; description: string; skuSnapshot: string | null; quantity: number; volumeM3: number; weightKg: number }>;
  events: Array<{ id: string; status: ShipmentStatus; description: string | null; location: string | null; eventAt: Date }>;
}

function statusLabelMap(types: Array<{ code: ShipmentStatus; label: string }>): Record<string, string> {
  return Object.fromEntries(types.map((t) => [t.code, t.label]));
}

export async function listShipments(ctx: SessionContext, filters?: { status?: ShipmentStatus; companyId?: string }): Promise<ShipmentView[]> {
  if (!can(ctx.roles, "logistics.read")) throw new AppError("FORBIDDEN", "Tu rol no permite ver envíos.");
  const rows = await prisma.shipment.findMany({
    where: {
      ...(filters?.status ? { status: filters.status } : {}),
      ...(filters?.companyId ? { companyId: filters.companyId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 60,
    include: {
      company: { select: { legalName: true, tradeName: true } },
      carrier: { select: { name: true } },
      items: { include: { company: { select: { legalName: true, tradeName: true } } }, orderBy: { createdAt: "asc" } },
      events: { orderBy: { eventAt: "asc" } },
    },
  });
  const types = await prisma.shipmentStatusType.findMany();
  const labels = statusLabelMap(types);
  return rows.map((r) => ({
    id: r.id, code: r.code, companyId: r.companyId,
    companyName: r.company?.tradeName ?? r.company?.legalName ?? null,
    status: r.status, statusLabel: labels[r.status] ?? r.status,
    carrierName: r.carrier?.name ?? null,
    origin: [r.originCity, r.originCountry].filter(Boolean).join(", "),
    destination: [r.destinationCity, r.destinationCountry].filter(Boolean).join(", "),
    etd: r.etd, eta: r.eta,
    totalVolumeM3: Number(r.totalVolumeM3), totalWeightKg: Number(r.totalWeightKg),
    trackingUrl: r.trackingUrl,
    items: r.items.map((i) => ({
      id: i.id, companyName: i.company.tradeName ?? i.company.legalName,
      description: i.description, skuSnapshot: i.skuSnapshot,
      quantity: Number(i.quantity), volumeM3: Number(i.volumeM3), weightKg: Number(i.weightKg),
    })),
    events: r.events.map((e) => ({ id: e.id, status: e.status, description: e.description, location: e.location, eventAt: e.eventAt })),
  }));
}

/** RN-L05: métricas del envío calculadas de sus ítems. */
function itemsMetrics(items: Array<{ volumeM3: Prisma.Decimal | number; weightKg: Prisma.Decimal | number }>): { volume: number; weight: number } {
  const volume = items.reduce((s, i) => s + Number(i.volumeM3), 0);
  const weight = items.reduce((s, i) => s + Number(i.weightKg), 0);
  return { volume: Math.round(volume * 1e6) / 1e6, weight: Math.round(weight * 1e3) / 1e3 };
}

export async function createShipment(
  ctx: SessionContext,
  input: {
    companyId?: string | null; carrierId?: string | null;
    originCountry: string; originCity?: string | null; destinationCountry: string; destinationCity?: string | null;
    etd?: Date | null; eta?: Date | null; notes?: string | null;
    items?: Array<{ companyId: string; orderId?: string | null; description: string; skuSnapshot?: string | null; quantity: number; volumeM3: number; weightKg: number }>;
  },
): Promise<string> {
  if (!can(ctx.roles, "logistics.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite administrar logística.");
  return prisma.$transaction(async (tx) => {
    const code = await nextCode(tx, "SHT", 3);
    const metrics = itemsMetrics(input.items ?? []);
    const shipment = await tx.shipment.create({
      data: {
        code, companyId: input.companyId ?? null, carrierId: input.carrierId ?? null,
        status: "PREPARATION",
        originCountry: input.originCountry, originCity: input.originCity ?? null,
        destinationCountry: input.destinationCountry, destinationCity: input.destinationCity ?? null,
        etd: input.etd ?? null, eta: input.eta ?? null, notes: input.notes ?? null,
        totalVolumeM3: metrics.volume, totalWeightKg: metrics.weight,
      },
    });
    if (input.items?.length) {
      await tx.shipmentItem.createMany({ data: input.items.map((i) => ({ shipmentId: shipment.id, ...i })) });
    }
    await tx.shipmentEvent.create({
      data: { shipmentId: shipment.id, status: "PREPARATION", description: "Envío creado en preparación", location: input.originCity ?? input.originCountry, eventAt: new Date(), createdById: ctx.user.id },
    });
    await writeAudit(ctx, {
      action: "logistics.shipment_created", entityType: "shipment", entityId: shipment.id,
      after: { code, companyId: input.companyId ?? null, items: input.items?.length ?? 0, volumeM3: metrics.volume, weightKg: metrics.weight },
    });
    return code;
  });
}

export async function createShipmentFromOrder(ctx: SessionContext, orderId: string, opts?: { carrierId?: string | null; etd?: Date | null; eta?: Date | null }): Promise<string> {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true, company: { select: { id: true, country: true, city: true } } } });
  if (!order) throw new AppError("NOT_FOUND", "El pedido no existe.");
  if (!["CONFIRMED", "PROCESSING", "IN_LOGISTICS"].includes(order.status)) {
    throw new AppError("BUSINESS_RULE", "Solo pedidos confirmados (o en proceso) generan envíos.");
  }
  const items = order.items.filter((i) => Number(i.quantity) > 0);
  if (items.length === 0) throw new AppError("BUSINESS_RULE", "El pedido no tiene líneas para enviar.");
  return createShipment(ctx, {
    companyId: order.companyId, carrierId: opts?.carrierId ?? null,
    originCountry: "China", originCity: "Shenzhen",
    destinationCountry: order.company.country ?? "Panamá", destinationCity: order.company.city ?? null,
    etd: opts?.etd ?? null, eta: opts?.eta ?? null,
    notes: `Envío generado desde el pedido ${order.code}.`,
    items: items.map((i) => ({
      companyId: order.companyId, orderId, description: i.nameSnapshot, skuSnapshot: i.skuSnapshot,
      quantity: Number(i.quantity), volumeM3: Number(i.volumeM3), weightKg: Number(i.weightKg),
    })),
  });
}

/** Cambio de estado con validación configurable (RN-L02), evento (RN-L03) y métricas (RN-L05). */
export async function advanceShipmentStatus(ctx: SessionContext, shipmentId: string, to: ShipmentStatus, opts?: { description?: string; location?: string }): Promise<{ code: string; status: ShipmentStatus }> {
  if (!can(ctx.roles, "logistics.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite administrar logística.");
  const shipment = await prisma.shipment.findUnique({ where: { id: shipmentId }, include: { items: true } });
  if (!shipment) throw new AppError("NOT_FOUND", "El envío no existe.");
  await validateShipmentTransition(shipment.status, to);

  const now = new Date();
  const patch: Partial<Prisma.ShipmentUpdateInput> = { status: to };
  if (to === "DEPARTURE") patch.actualDepartureAt = now;
  if (to === "DELIVERED") patch.actualArrivalAt = now;
  await prisma.shipment.update({ where: { id: shipmentId }, data: patch });
  await prisma.shipmentEvent.create({
    data: {
      shipmentId, status: to,
      description: opts?.description?.trim() || null, location: opts?.location?.trim() || null,
      eventAt: now, createdById: ctx.user.id,
    },
  });
  await writeAudit(ctx, {
    action: "logistics.shipment_status_change", entityType: "shipment", entityId: shipmentId,
    before: { status: shipment.status }, after: { status: to, code: shipment.code, location: opts?.location ?? null },
  });
  return { code: shipment.code, status: to };
}

// ── Contenedores físicos y plan de carga (RN-L01/L04) ──

export interface ContainerView {
  id: string; code: string; containerNumber: string | null; sealNumber: string | null;
  typeName: string; bookingNumber: string | null; status: string; carrierName: string | null;
  shipmentCode: string | null; loadingWarehouseCode: string | null;
  plannedVolumeM3: number; plannedWeightKg: number; occupancyPct: number; weightPct: number; warnings: LoadPlanWarning[];
  items: Array<{ id: string; companyName: string | null; description: string; quantity: number; volumeM3: number; weightKg: number }>;
}

export async function listPhysicalContainers(ctx: SessionContext): Promise<ContainerView[]> {
  if (!can(ctx.roles, "logistics.read")) throw new AppError("FORBIDDEN", "Tu rol no permite ver contenedores.");
  const rows = await prisma.physicalContainer.findMany({
    orderBy: { createdAt: "desc" },
    take: 60,
    include: {
      containerType: true, carrier: { select: { name: true } }, shipment: { select: { code: true } },
      loadingWarehouse: { select: { code: true } },
      items: { include: { company: { select: { legalName: true, tradeName: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  return rows.map((r) => {
    const planned = itemsMetrics(r.items);
    const evalp = evaluateLoadPlan({
      plannedVolumeM3: planned.volume, plannedWeightKg: planned.weight,
      planningCapacityM3: Number(r.containerType.planningCapacityM3), maxPayloadKg: Number(r.containerType.maxPayloadKg),
    });
    return {
      id: r.id, code: r.code, containerNumber: r.containerNumber, sealNumber: r.sealNumber,
      typeName: r.containerType.name, bookingNumber: r.bookingNumber, status: r.status,
      carrierName: r.carrier?.name ?? null, shipmentCode: r.shipment?.code ?? null,
      loadingWarehouseCode: r.loadingWarehouse?.code ?? null,
      plannedVolumeM3: planned.volume, plannedWeightKg: planned.weight,
      occupancyPct: evalp.occupancyPct, weightPct: evalp.weightPct, warnings: evalp.warnings,
      items: r.items.map((i) => ({
        id: i.id, companyName: i.company?.tradeName ?? i.company?.legalName ?? null,
        description: i.description, quantity: Number(i.quantity), volumeM3: Number(i.volumeM3), weightKg: Number(i.weightKg),
      })),
    };
  });
}

export async function createPhysicalContainer(
  ctx: SessionContext,
  input: { containerTypeId: string; containerNumber?: string | null; sealNumber?: string | null; bookingNumber?: string | null; carrierId?: string | null; loadingWarehouseId?: string | null; shipmentId?: string | null; notes?: string | null },
): Promise<string> {
  if (!can(ctx.roles, "logistics.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite administrar logística.");
  const type = await prisma.containerType.findUnique({ where: { id: input.containerTypeId } });
  if (!type) throw new AppError("NOT_FOUND", "El tipo de contenedor no existe.");
  const count = await prisma.physicalContainer.count({ where: { code: { startsWith: "CNF-" } } });
  const code = `CNF-${type.code}-${String(count + 1).padStart(4, "0")}`;
  const container = await prisma.physicalContainer.create({
    data: {
      code, containerNumber: input.containerNumber ?? null, sealNumber: input.sealNumber ?? null,
      bookingNumber: input.bookingNumber ?? null, carrierId: input.carrierId ?? null,
      loadingWarehouseId: input.loadingWarehouseId ?? null, shipmentId: input.shipmentId ?? null,
      notes: input.notes ?? null, status: "PLANNED", containerTypeId: input.containerTypeId,
    },
  });
  await writeAudit(ctx, {
    action: "logistics.container_created", entityType: "physicalContainer", entityId: container.id,
    after: { code, typeName: type.name, bookingNumber: input.bookingNumber ?? null },
  });
  return code;
}

/** Consolidación: ítems de varios clientes en el mismo contenedor físico (RN-L01). */
export async function addContainerItem(
  ctx: SessionContext,
  containerId: string,
  input: { companyId?: string | null; orderId?: string | null; description: string; quantity: number; volumeM3: number; weightKg: number },
): Promise<LoadPlanWarning[]> {
  if (!can(ctx.roles, "logistics.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite administrar logística.");
  if (input.quantity <= 0 || input.volumeM3 < 0 || input.weightKg < 0) {
    throw new AppError("BUSINESS_RULE", "Cantidad positiva; volumen y peso no negativos.");
  }
  const container = await prisma.physicalContainer.findUnique({ where: { id: containerId }, include: { containerType: true, items: true } });
  if (!container) throw new AppError("NOT_FOUND", "El contenedor no existe.");
  if (["DEPARTED", "IN_TRANSIT", "ARRIVED", "CUSTOMS", "RELEASED", "DELIVERING", "DELIVERED"].includes(container.status)) {
    throw new AppError("BUSINESS_RULE", `El contenedor está ${container.status}: no admite más carga.`);
  }
  await prisma.physicalContainerItem.create({
    data: { physicalContainerId: containerId, ...input },
  });
  await writeAudit(ctx, {
    action: "logistics.container_item_added", entityType: "physicalContainer", entityId: containerId,
    after: { description: input.description, quantity: input.quantity, volumeM3: input.volumeM3, weightKg: input.weightKg },
  });
  const items = await prisma.physicalContainerItem.findMany({ where: { physicalContainerId: containerId } });
  const planned = itemsMetrics(items);
  return evaluateLoadPlan({
    plannedVolumeM3: planned.volume, plannedWeightKg: planned.weight,
    planningCapacityM3: Number(container.containerType.planningCapacityM3), maxPayloadKg: Number(container.containerType.maxPayloadKg),
  }).warnings;
}

export async function setContainerStatus(ctx: SessionContext, containerId: string, status: string): Promise<void> {
  if (!can(ctx.roles, "logistics.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite administrar logística.");
  const container = await prisma.physicalContainer.findUnique({ where: { id: containerId } });
  if (!container) throw new AppError("NOT_FOUND", "El contenedor no existe.");
  await prisma.physicalContainer.update({ where: { id: containerId }, data: { status: status as never } });
  await writeAudit(ctx, {
    action: "logistics.container_status_change", entityType: "physicalContainer", entityId: containerId,
    before: { status: container.status }, after: { status, code: container.code },
  });
}

// ── Vista cliente (RN-L03: aislamiento por empresa) ──

export interface CustomerShipmentView {
  id: string; code: string; statusLabel: string; origin: string; destination: string;
  etd: Date | null; eta: Date | null; trackingUrl: string | null;
  ownItems: Array<{ description: string; quantity: number; volumeM3: number; weightKg: number }>;
  timeline: Array<{ status: string; statusLabel: string; description: string | null; location: string | null; eventAt: Date }>;
}

/** El cliente ve envíos propios Y consolidados donde tiene ítems; la línea de tiempo es común (operación física), los ítems son solo suyos. */
export async function listCustomerShipments(companyId: string): Promise<CustomerShipmentView[]> {
  const shipments = await prisma.shipment.findMany({
    where: { OR: [{ companyId }, { items: { some: { companyId } } }] },
    orderBy: { createdAt: "desc" },
    take: 40,
    include: {
      carrier: { select: { name: true } },
      items: { where: { companyId } },
      events: { orderBy: { eventAt: "asc" } },
    },
  });
  const types = await prisma.shipmentStatusType.findMany();
  const labels = statusLabelMap(types);
  return shipments.map((r) => ({
    id: r.id, code: r.code,
    statusLabel: labels[r.status] ?? r.status,
    origin: [r.originCity, r.originCountry].filter(Boolean).join(", "),
    destination: [r.destinationCity, r.destinationCountry].filter(Boolean).join(", "),
    etd: r.etd, eta: r.eta, trackingUrl: r.trackingUrl,
    ownItems: r.items.map((i) => ({ description: i.description, quantity: Number(i.quantity), volumeM3: Number(i.volumeM3), weightKg: Number(i.weightKg) })),
    timeline: r.events.map((e) => ({ status: e.status, statusLabel: labels[e.status] ?? e.status, description: e.description, location: e.location, eventAt: e.eventAt })),
  }));
}
