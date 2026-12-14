import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { writeAudit } from "@/modules/audit/service";
import type { SessionContext } from "@/lib/session";
import type { MovementReferenceType, Prisma, StockMovementType } from "@prisma/client";

/**
 * Servicio de inventario (RN-I01…I04): la ÚNICA ruta para modificar `Stock`.
 * Todo cambio de saldo se materializa como `StockMovement` en la misma
 * transacción, con bloqueo de fila para evitar carreras (RN-I02) y saldos
 * nunca negativos salvo ajuste con motivo explícito.
 */

type Tx = Prisma.TransactionClient;

export interface StockMovementInput {
  type: StockMovementType;
  productId: string;
  warehouseId: string; // almacén origen (o único si no es transferencia)
  toWarehouseId?: string | null; // solo TRANSFER
  fromLocationId?: string | null;
  toLocationId?: string | null;
  quantity: number; // siempre positiva; el signo lo determina el tipo
  unitCost?: number | null;
  reason?: string | null; // motivo (obligatorio para ajustes que dejan saldo negativo)
  referenceType: MovementReferenceType;
  referenceId?: string | null;
}

/** Matemática pura de saldos (testeada unitariamente, sin BD). */
export function applyMovementToBalance(
  balance: { onHand: number; reserved: number; damaged: number },
  input: { type: StockMovementType; quantity: number; referenceType: MovementReferenceType; hasReason: boolean },
): { onHand: number; reserved: number; damaged: number } {
  const q = input.quantity;
  const motivatedAdjustment = input.referenceType === "ADJUSTMENT" && input.hasReason;
  switch (input.type) {
    case "IN":
    case "ADJUSTMENT":
      return { ...balance, onHand: balance.onHand + q };
    case "DAMAGE": {
      if (balance.onHand < q) throwNegative();
      return { ...balance, onHand: balance.onHand - q, damaged: balance.damaged + q };
    }
    case "OUT": {
      if (!motivatedAdjustment && balance.onHand - balance.reserved < q) throwNegative();
      return { ...balance, onHand: balance.onHand - q };
    }
    case "TRANSFER": {
      if (!motivatedAdjustment && balance.onHand - balance.reserved < q) throwNegative();
      return { ...balance, onHand: balance.onHand - q };
    }
  }
}

function throwNegative(): never {
  throw new AppError("BUSINESS_RULE", "El saldo resultante sería negativo: solo un ajuste con motivo puede dejar saldos negativos (RN-I02).");
}

async function lockStock(tx: Tx, productId: string, warehouseId: string, locationId: string | null): Promise<{ onHand: number; reserved: number; damaged: number } | null> {
  const rows = await tx.$queryRaw<Array<{ quantityOnHand: string; quantityReserved: string; quantityDamaged: string }>>`
    SELECT "quantityOnHand", "quantityReserved", "quantityDamaged" FROM "Stock"
    WHERE "productId" = ${productId} AND "warehouseId" = ${warehouseId} AND "locationId" IS NOT DISTINCT FROM ${locationId}::text
    FOR UPDATE`;
  if (rows.length === 0) return null;
  return { onHand: Number(rows[0]!.quantityOnHand), reserved: Number(rows[0]!.quantityReserved), damaged: Number(rows[0]!.quantityDamaged) };
}

/**
 * Registra un movimiento y actualiza el Stock correspondiente en la misma
 * transacción (RN-I01/I02). Si se pasa `tx` (recepciones), participa de la
 * transacción del llamador; si no, abre una propia.
 */
export async function recordStockMovement(ctx: SessionContext, input: StockMovementInput, tx?: Tx): Promise<void> {
  const client = tx ?? prisma;
  if (input.quantity <= 0) throw new AppError("BUSINESS_RULE", "La cantidad del movimiento debe ser positiva.");
  if (input.type === "TRANSFER" && !input.toWarehouseId) {
    throw new AppError("BUSINESS_RULE", "Una transferencia exige almacén destino.");
  }
  // Si el llamador aporta transacción (recepción de OC), participa de ella;
  // si no, abre una propia. Nunca se anidan transacciones interactivas.
  if (tx) {
    await applyMovement(tx, ctx, input);
    return;
  }
  await prisma.$transaction(async (t) => {
    await applyMovement(t, ctx, input);
  });
}

async function applyMovement(t: Tx, ctx: SessionContext, input: StockMovementInput): Promise<void> {
  const hasReason = Boolean(input.reason && input.reason.trim().length > 0);
  const source = await lockStock(t, input.productId, input.warehouseId, input.fromLocationId ?? null);
  // Guarda RN-I01: una salida/daño/transferencia sin ubicación no puede
  // inventar una fila "sin ubicar" cuando el stock vive en ubicaciones concretas.
  if (!source && ["OUT", "DAMAGE", "TRANSFER"].includes(input.type)) {
    const located = await t.stock.count({ where: { productId: input.productId, warehouseId: input.warehouseId, locationId: { not: null } } });
    if (located > 0) {
      throw new AppError("BUSINESS_RULE", "El producto solo tiene stock en ubicaciones específicas: indica la ubicación de origen del movimiento.");
    }
  }
  const sourceBalance = source ?? { onHand: 0, reserved: 0, damaged: 0 };

  if (input.type === "TRANSFER" && input.toWarehouseId) {
    const target = await lockStock(t, input.productId, input.toWarehouseId, input.toLocationId ?? null);
    const targetBalance = target ?? { onHand: 0, reserved: 0, damaged: 0 };
    const next = applyMovementToBalance(sourceBalance, { type: input.type, quantity: input.quantity, referenceType: input.referenceType, hasReason });
    await upsertStock(t, input.productId, input.warehouseId, input.fromLocationId ?? null, next);
    await upsertStock(t, input.productId, input.toWarehouseId, input.toLocationId ?? null, { ...targetBalance, onHand: targetBalance.onHand + input.quantity });
  } else {
    const next = applyMovementToBalance(sourceBalance, { type: input.type, quantity: input.quantity, referenceType: input.referenceType, hasReason });
    await upsertStock(t, input.productId, input.warehouseId, input.fromLocationId ?? null, next);
  }

  await t.stockMovement.create({
    data: {
      productId: input.productId,
      warehouseId: input.warehouseId,
      toWarehouseId: input.type === "TRANSFER" ? input.toWarehouseId : null,
      fromLocationId: input.fromLocationId ?? null,
      toLocationId: input.toLocationId ?? null,
      type: input.type,
      referenceType: input.referenceType,
      referenceId: input.referenceId ?? null,
      quantity: input.quantity,
      unitCost: input.unitCost ?? null,
      reason: input.reason ?? null,
      userId: ctx.user.id,
    },
  });
}

/** Upsert compatible con locationId NULL (la clave compuesta no admite null en where). */
async function upsertStock(t: Tx, productId: string, warehouseId: string, locationId: string | null, balance: { onHand: number; reserved: number; damaged: number }): Promise<void> {
  const existing = await t.stock.findFirst({ where: { productId, warehouseId, locationId } });
  if (existing) {
    await t.stock.update({
      where: { id: existing.id },
      data: { quantityOnHand: balance.onHand, quantityReserved: balance.reserved, quantityDamaged: balance.damaged },
    });
  } else {
    await t.stock.create({
      data: { productId, warehouseId, locationId, quantityOnHand: balance.onHand, quantityReserved: balance.reserved, quantityDamaged: balance.damaged },
    });
  }
}

// ── Consultas (RN-I03: trazabilidad por producto, almacén, ubicación y fechas) ──

export interface StockView {
  productId: string; sku: string; productName: string; warehouseCode: string; warehouseName: string;
  locationCode: string | null; onHand: number; reserved: number; damaged: number; available: number;
}

export async function listStock(ctx: SessionContext, filters?: { warehouseId?: string; productId?: string }): Promise<StockView[]> {
  assertRead(ctx);
  const rows = await prisma.stock.findMany({
    where: { ...(filters?.warehouseId ? { warehouseId: filters.warehouseId } : {}), ...(filters?.productId ? { productId: filters.productId } : {}) },
    take: 300,
    include: { product: { select: { sku: true, name: true } }, warehouse: { select: { code: true, name: true } }, location: { select: { code: true } } },
    orderBy: [{ warehouseId: "asc" }, { productId: "asc" }],
  });
  return rows.map((r) => ({
    productId: r.productId, sku: r.product.sku, productName: r.product.name,
    warehouseCode: r.warehouse.code, warehouseName: r.warehouse.name,
    locationCode: r.location?.code ?? null,
    onHand: Number(r.quantityOnHand), reserved: Number(r.quantityReserved), damaged: Number(r.quantityDamaged),
    available: Number(r.quantityOnHand) - Number(r.quantityReserved),
  }));
}

export interface MovementView {
  id: string; type: StockMovementType; referenceType: MovementReferenceType; referenceId: string | null;
  productId: string; sku: string; productName: string; warehouseCode: string; toWarehouseCode: string | null;
  fromLocation: string | null; toLocation: string | null;
  quantity: number; unitCost: number | null; reason: string | null; userName: string | null; createdAt: Date;
}

export async function listMovements(
  ctx: SessionContext,
  filters?: { productId?: string; warehouseId?: string; locationId?: string; type?: StockMovementType; dateFrom?: Date; dateTo?: Date; take?: number },
): Promise<MovementView[]> {
  assertRead(ctx);
  const rows = await prisma.stockMovement.findMany({
    where: {
      ...(filters?.productId ? { productId: filters.productId } : {}),
      ...(filters?.warehouseId ? { warehouseId: filters.warehouseId } : {}),
      ...(filters?.locationId ? { OR: [{ fromLocationId: filters.locationId }, { toLocationId: filters.locationId }] } : {}),
      ...(filters?.type ? { type: filters.type } : {}),
      ...(filters?.dateFrom || filters?.dateTo ? { createdAt: { ...(filters.dateFrom ? { gte: filters.dateFrom } : {}), ...(filters.dateTo ? { lte: filters.dateTo } : {}) } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: filters?.take ?? 120,
    include: {
      product: { select: { sku: true, name: true } },
      warehouse: { select: { code: true } },
      toWarehouse: { select: { code: true } },
      fromLocation: { select: { code: true } },
      toLocation: { select: { code: true } },
      user: { select: { name: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id, type: r.type, referenceType: r.referenceType, referenceId: r.referenceId,
    productId: r.productId, sku: r.product.sku, productName: r.product.name,
    warehouseCode: r.warehouse.code, toWarehouseCode: r.toWarehouse?.code ?? null,
    fromLocation: r.fromLocation?.code ?? null, toLocation: r.toLocation?.code ?? null,
    quantity: Number(r.quantity), unitCost: r.unitCost === null ? null : Number(r.unitCost),
    reason: r.reason, userName: r.user?.name ?? null, createdAt: r.createdAt,
  }));
}

function assertRead(ctx: SessionContext): void {
  if (!can(ctx.roles, "inventory.read")) throw new AppError("FORBIDDEN", "Tu rol no permite ver inventario.");
}

// ── Reservas (RN-I04): quantityReserved al confirmar pedidos con stock propio ──

/** Reserva las cantidades de las líneas del pedido (permitiendo backorder: la compra cubre el faltante). */
export async function reserveOrderStock(orderId: string, tx?: Tx): Promise<void> {
  const client = tx ?? prisma;
  const items = await client.orderItem.findMany({ where: { orderId, productId: { not: null } }, select: { productId: true, quantity: true } });
  await prisma.$transaction(async (t) => {
    for (const item of items) {
      const productId = item.productId!;
      const rows = await t.stock.findMany({ where: { productId } });
      let pending = Number(item.quantity);
      for (const row of rows) {
        if (pending <= 0) break;
        const locked = await lockStock(t, productId, row.warehouseId, row.locationId);
        const take = Math.min(pending, Math.max(0, (locked?.onHand ?? 0) - (locked?.reserved ?? 0)));
        if (take <= 0) continue;
        await t.stock.update({ where: { id: row.id }, data: { quantityReserved: { increment: take } } });
        pending -= take;
      }
    }
  });
}

/** Libera las reservas del pedido al cancelarse (misma cantidad que se reservó). */
export async function releaseOrderReservations(orderId: string): Promise<void> {
  const items = await prisma.orderItem.findMany({ where: { orderId, productId: { not: null } }, select: { productId: true, quantity: true } });
  await prisma.$transaction(async (t) => {
    for (const item of items) {
      const productId = item.productId!;
      let pending = Number(item.quantity);
      const rows = await t.stock.findMany({ where: { productId, quantityReserved: { gt: 0 } }, orderBy: { quantityReserved: "desc" } });
      for (const row of rows) {
        if (pending <= 0) break;
        const release = Math.min(pending, Number(row.quantityReserved));
        if (release <= 0) continue;
        await t.stock.update({ where: { id: row.id }, data: { quantityReserved: { decrement: release } } });
        pending -= release;
      }
    }
  });
}

/** Ajuste administrativo auditado (RN-U03 + RN-I02): exige motivo. */
export async function adjustStock(ctx: SessionContext, input: StockMovementInput): Promise<void> {
  if (!can(ctx.roles, "inventory.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite registrar movimientos de inventario.");
  if (!input.reason?.trim()) throw new AppError("BUSINESS_RULE", "Todo ajuste de inventario exige motivo (RN-I02).");
  await recordStockMovement(ctx, input);
  await writeAudit(ctx, {
    action: "inventory.movement", entityType: "stockMovement", entityId: input.productId,
    before: null, after: { type: input.type, quantity: input.quantity, reason: input.reason, referenceType: input.referenceType, referenceId: input.referenceId ?? null },
  });
}
