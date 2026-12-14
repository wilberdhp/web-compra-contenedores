import { prisma } from "@/lib/prisma";
import type { SessionContext } from "@/lib/session";
import { assertCompanyAccess, ForbiddenError } from "@/lib/company-access";
import type { UnitType } from "@prisma/client";
import { resolveLine, CommercialLineError } from "@/modules/catalog/commercial-line";
import { computeContainerMetrics, round, type ContainerMetrics } from "./metrics";

/**
 * Constructor de contenedores COMERCIALES (RN-B01…B06): borradores de compra
 * por volumen del cliente. Pertenencia por companyId (anti-IDOR) y mínimos
 * RN-C04 validados en servidor. Duplicado crea copia en DRAFT; enviar solicitud
 * y convertir a pedido se hacen desde el módulo de conversiones (RN-K04).
 */

export class ContainerError extends Error {}

/** Código CC-2026-014 con secuencia por año. */
async function nextContainerCode(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `CC-${year}-`;
  const count = await prisma.customerContainer.count({ where: { code: { startsWith: prefix } } });
  return `${prefix}${String(count + 1).padStart(5, "0")}`;
}

/** Guardia: el contenedor debe pertenecer a la empresa del ctx (o rol interno con permiso). */
export async function assertContainerAccess(ctx: SessionContext, containerId: string) {
  const container = await prisma.customerContainer.findUnique({ where: { id: containerId } });
  if (!container) throw new ContainerError("El contenedor comercial no existe.");
  assertCompanyAccess(ctx, container.companyId);
  return container;
}

export interface ContainerListView {
  id: string;
  code: string;
  name: string;
  status: string;
  typeName: string;
  currencyCode: string;
  metrics: ContainerMetrics;
  lineCount: number;
  updatedAt: Date;
}

export interface ContainerDetailView extends ContainerListView {
  items: Array<{
    id: string; productId: string; name: string; sku: string;
    unitType: UnitType; unitsPerPack: number; quantity: number;
    unitPrice: number; lineTotal: number; volumeM3: number; weightKg: number;
  }>;
  notes: string | null;
  editable: boolean; // DRAFT o SENT → editable; CONVERTED/ARCHIVED no
}

async function metricsFor(container: { id: string; containerTypeId: string; currencyCode: string; volumeM3: unknown; weightKg: unknown; totalValue: unknown; occupancyPct: unknown }) {
  const type = await prisma.containerType.findUniqueOrThrow({ where: { id: container.containerTypeId } });
  const items = await prisma.customerContainerItem.findMany({ where: { containerId: container.id }, orderBy: { createdAt: "asc" } });
  const metrics = computeContainerMetrics(
    items.map((i) => ({ lineTotal: Number(i.lineTotal), volumeM3: Number(i.volumeM3), weightKg: Number(i.weightKg) })),
    Number(type.planningCapacityM3), Number(type.maxPayloadKg), Number(type.nominalCapacityM3),
  );
  return { type, items, metrics };
}

export async function listContainers(ctx: SessionContext): Promise<ContainerListView[]> {
  const containers = await prisma.customerContainer.findMany({
    where: { companyId: ctx.companyId ?? "—" },
    orderBy: { updatedAt: "desc" },
    include: { containerType: true, _count: { select: { items: true } } },
  });
  return containers.map((c) => {
    const base = computeContainerMetrics(
      [], Number(c.containerType.planningCapacityM3), Number(c.containerType.maxPayloadKg), Number(c.containerType.nominalCapacityM3),
    );
    // métricas reales desde los valores persistidos (se recalculan al editar)
    const m: ContainerMetrics = {
      ...base,
      volumeM3: Number(c.volumeM3), weightKg: Number(c.weightKg), totalValue: Number(c.totalValue),
      occupancyPct: Number(c.occupancyPct),
      remainingM3: round(Math.max(0, Number(c.containerType.planningCapacityM3) - Number(c.volumeM3)), 6),
      occupancyLevel: Number(c.occupancyPct) > 100 ? "over" : Number(c.occupancyPct) >= 90 ? "near" : "ok",
    };
    return {
      id: c.id, code: c.code, name: c.name, status: c.status, typeName: c.containerType.name,
      currencyCode: c.currencyCode, metrics: m, lineCount: c._count.items, updatedAt: c.updatedAt,
    };
  });
}

export async function getContainerView(ctx: SessionContext, containerId: string): Promise<ContainerDetailView> {
  const container = await assertContainerAccess(ctx, containerId);
  const { type, items, metrics } = await metricsFor(container);
  return {
    id: container.id, code: container.code, name: container.name, status: container.status,
    typeName: type.name, currencyCode: container.currencyCode, metrics,
    lineCount: items.length,
    updatedAt: container.updatedAt,
    items: items.map((i) => ({
      id: i.id, productId: i.productId, name: i.nameSnapshot, sku: i.skuSnapshot,
      unitType: i.unitType, unitsPerPack: i.unitsPerPack, quantity: Number(i.quantity),
      unitPrice: Number(i.unitPrice), lineTotal: Number(i.lineTotal),
      volumeM3: Number(i.volumeM3), weightKg: Number(i.weightKg),
    })),
    notes: container.notes,
    editable: container.status === "DRAFT" || container.status === "SENT",
  };
}

export async function createContainer(ctx: SessionContext, name: string, containerTypeId: string, notes?: string): Promise<string> {
  if (!ctx.companyId) throw new ContainerError("Tu cuenta no está vinculada a una empresa.");
  const type = await prisma.containerType.findFirst({ where: { id: containerTypeId, isActive: true } });
  if (!type) throw new ContainerError("El tipo de contenedor no existe o está inactivo.");
  const container = await prisma.customerContainer.create({
    data: {
      code: await nextContainerCode(), companyId: ctx.companyId, createdById: ctx.user.id,
      name: name.slice(0, 120), containerTypeId, currencyCode: "USD", notes: notes?.slice(0, 500) ?? null,
    },
  });
  return container.id;
}

/** Recalcula y persiste métricas (RN-B03/B05) tras cada cambio de líneas. */
async function recomputeMetrics(containerId: string): Promise<void> {
  const container = await prisma.customerContainer.findUniqueOrThrow({ where: { id: containerId } });
  const { metrics } = await metricsFor(container);
  await prisma.customerContainer.update({
    where: { id: containerId },
    data: {
      volumeM3: metrics.volumeM3, weightKg: metrics.weightKg, totalValue: metrics.totalValue,
      occupancyPct: metrics.occupancyPct,
    },
  });
}

async function assertEditable(containerId: string): Promise<void> {
  const container = await prisma.customerContainer.findUnique({ where: { id: containerId } });
  if (!container) throw new ContainerError("El contenedor no existe.");
  if (container.status === "CONVERTED" || container.status === "ARCHIVED") {
    throw new ContainerError("El contenedor ya fue convertido o archivado: no es editable.");
  }
}

export async function renameContainer(ctx: SessionContext, containerId: string, name: string, notes?: string): Promise<void> {
  const container = await assertContainerAccess(ctx, containerId);
  await assertEditable(container.id);
  await prisma.customerContainer.update({
    where: { id: containerId },
    data: { name: name.slice(0, 120), notes: notes?.slice(0, 500) ?? null },
  });
}

/** RN-B06: agregar/editar/eliminar productos con unidad comercial y cantidad. */
export async function addContainerItem(ctx: SessionContext, containerId: string, productId: string, unitType: UnitType, quantity: number): Promise<void> {
  const container = await assertContainerAccess(ctx, containerId);
  await assertEditable(container.id);
  const line = await resolveLine(ctx, productId, unitType, quantity, container.currencyCode).catch((e) => {
    throw new ContainerError((e as CommercialLineError).message);
  });
  const existing = await prisma.customerContainerItem.findUnique({
    where: { containerId_productId_unitType: { containerId, productId: line.productId, unitType: line.unitType } },
  });
  const data = {
    quantity: line.quantity, unitsPerPack: line.unitsPerPack, unitPrice: line.unitPrice,
    lineTotal: line.lineTotal, volumeM3: line.volumeM3, weightKg: line.weightKg,
    nameSnapshot: line.name, skuSnapshot: line.sku,
  };
  if (existing) {
    await prisma.customerContainerItem.update({ where: { id: existing.id }, data });
  } else {
    await prisma.customerContainerItem.create({ data: { containerId, productId: line.productId, unitType: line.unitType, ...data } });
  }
  await recomputeMetrics(containerId);
}

export async function updateContainerItem(ctx: SessionContext, containerId: string, itemId: string, quantity: number): Promise<void> {
  const container = await assertContainerAccess(ctx, containerId);
  await assertEditable(container.id);
  const item = await prisma.customerContainerItem.findUnique({ where: { id: itemId } });
  if (!item || item.containerId !== containerId) throw new ForbiddenError();
  const line = await resolveLine(ctx, item.productId, item.unitType, quantity, container.currencyCode).catch((e) => {
    throw new ContainerError((e as CommercialLineError).message);
  });
  await prisma.customerContainerItem.update({
    where: { id: itemId },
    data: { quantity: line.quantity, unitPrice: line.unitPrice, lineTotal: line.lineTotal, volumeM3: line.volumeM3, weightKg: line.weightKg },
  });
  await recomputeMetrics(containerId);
}

export async function removeContainerItem(ctx: SessionContext, containerId: string, itemId: string): Promise<void> {
  const container = await assertContainerAccess(ctx, containerId);
  await assertEditable(container.id);
  const item = await prisma.customerContainerItem.findUnique({ where: { id: itemId } });
  if (!item || item.containerId !== containerId) throw new ForbiddenError();
  await prisma.customerContainerItem.delete({ where: { id: itemId } });
  await recomputeMetrics(containerId);
}

/** RN-B06: duplicar → copia con estado DRAFT y nuevo código. */
export async function duplicateContainer(ctx: SessionContext, containerId: string): Promise<string> {
  const source = await assertContainerAccess(ctx, containerId);
  const items = await prisma.customerContainerItem.findMany({ where: { containerId } });
  const copy = await prisma.customerContainer.create({
    data: {
      code: await nextContainerCode(), companyId: source.companyId, createdById: ctx.user.id,
      name: `${source.name} (copia)`, containerTypeId: source.containerTypeId,
      status: "DRAFT", currencyCode: source.currencyCode,
      volumeM3: source.volumeM3, weightKg: source.weightKg, totalValue: source.totalValue,
      occupancyPct: source.occupancyPct, notes: source.notes,
    },
  });
  if (items.length > 0) {
    await prisma.customerContainerItem.createMany({
      data: items.map((i) => ({
        containerId: copy.id, productId: i.productId, unitType: i.unitType, unitsPerPack: i.unitsPerPack,
        quantity: i.quantity, nameSnapshot: i.nameSnapshot, skuSnapshot: i.skuSnapshot,
        unitPrice: i.unitPrice, lineTotal: i.lineTotal, volumeM3: i.volumeM3, weightKg: i.weightKg,
      })),
    });
  }
  return copy.id;
}

export async function archiveContainer(ctx: SessionContext, containerId: string): Promise<void> {
  const container = await assertContainerAccess(ctx, containerId);
  await prisma.customerContainer.update({ where: { id: container.id }, data: { status: "ARCHIVED" } });
}

export async function countContainers(companyId: string | null): Promise<number> {
  if (!companyId) return 0;
  return prisma.customerContainer.count({ where: { companyId, status: { in: ["DRAFT", "SENT"] } } });
}
