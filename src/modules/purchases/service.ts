import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { writeAudit } from "@/modules/audit/service";
import { recordStockMovement } from "@/modules/inventory/service";
import type { SessionContext } from "@/lib/session";
import type { MovementReferenceType, Prisma, PurchaseOrderStatus } from "@prisma/client";

/**
 * Compras (criterio Fase 8): órdenes de compra desde pedidos confirmados o
 * manuales, ciclo DRAFT→SENT→CONFIRMED→(PARTIAL|RECEIVED) y recepción por
 * línea con diferencias/dañados (RN-P03) que genera StockMovement IN/DAMAGE
 * en la misma transacción. Una `SupplierProduct` nunca modifica Stock (RN-P04).
 */

type Tx = Prisma.TransactionClient;

export interface PurchaseLineInput {
  itemId: string;
  received: number;
  damaged: number;
}

export interface PurchaseOrderView {
  id: string; code: string; status: PurchaseOrderStatus; supplierName: string;
  orderCode: string | null; warehouseCode: string | null; currencyCode: string;
  subtotal: number; taxTotal: number; total: number;
  orderDate: Date | null; expectedDate: Date | null; receivedAt: Date | null;
  internalNotes: string | null;
  lines: Array<{
    id: string; productId: string; sku: string; productName: string; supplierSku: string | null;
    ordered: number; received: number; damaged: number; unitCost: number; lineTotal: number;
  }>;
}

function assertRead(ctx: SessionContext): void {
  if (!can(ctx.roles, "purchases.read")) throw new AppError("FORBIDDEN", "Tu rol no permite ver órdenes de compra.");
}
function assertManage(ctx: SessionContext): void {
  if (!can(ctx.roles, "purchases.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite administrar órdenes de compra.");
}

async function nextPurchaseCode(tx: Tx): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `OC-${year}-`;
  const count = await tx.purchaseOrder.count({ where: { code: { startsWith: prefix } } });
  return `${prefix}${String(count + 1).padStart(5, "0")}`;
}

async function getPurchaseLines(tx: Tx, purchaseOrderId: string) {
  return tx.purchaseOrderItem.findMany({
    where: { purchaseOrderId },
    include: { product: { select: { sku: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
}

export async function listPurchaseOrders(
  ctx: SessionContext,
  filters?: { status?: PurchaseOrderStatus; supplierId?: string },
): Promise<PurchaseOrderView[]> {
  assertRead(ctx);
  const rows = await prisma.purchaseOrder.findMany({
    where: { ...(filters?.status ? { status: filters.status } : {}), ...(filters?.supplierId ? { supplierId: filters.supplierId } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      supplier: { select: { legalName: true } },
      order: { select: { code: true } },
      warehouse: { select: { code: true } },
      items: { include: { product: { select: { sku: true, name: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  return rows.map((r) => ({
    id: r.id, code: r.code, status: r.status,
    supplierName: r.supplier.legalName,
    orderCode: r.order?.code ?? null, warehouseCode: r.warehouse?.code ?? null,
    currencyCode: r.currencyCode,
    subtotal: Number(r.subtotal), taxTotal: Number(r.taxTotal), total: Number(r.total),
    orderDate: r.orderDate, expectedDate: r.expectedDate, receivedAt: r.receivedAt,
    internalNotes: r.internalNotes,
    lines: r.items.map((i) => ({
      id: i.id, productId: i.productId, sku: i.product.sku, productName: i.product.name, supplierSku: i.supplierSku,
      ordered: Number(i.quantityOrdered), received: Number(i.quantityReceived), damaged: Number(i.quantityDamaged),
      unitCost: Number(i.unitCost), lineTotal: Number(i.lineTotal),
    })),
  }));
}

/** OC desde un pedido confirmado: las líneas salen de las cantidades del pedido (RNP: compras reabastecen). */
export async function createPurchaseOrderFromOrder(
  ctx: SessionContext,
  orderId: string,
  supplierId: string,
  opts?: { warehouseId?: string | null; expectedDate?: Date | null },
): Promise<string> {
  assertManage(ctx);
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) throw new AppError("NOT_FOUND", "El pedido no existe.");
  if (!["CONFIRMED", "PROCESSING", "IN_LOGISTICS"].includes(order.status)) {
    throw new AppError("BUSINESS_RULE", "Solo se pueden crear órdenes de compra desde pedidos confirmados (o ya en proceso).");
  }
  const items = order.items.filter((i) => i.productId !== null);
  if (items.length === 0) throw new AppError("BUSINESS_RULE", "El pedido no tiene líneas con producto de catálogo para comprar.");
  const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier) throw new AppError("NOT_FOUND", "El proveedor no existe.");
  if (supplier.status !== "ACTIVE") throw new AppError("BUSINESS_RULE", "El proveedor no está activo.");

  return prisma.$transaction(async (tx) => {
    const lines: Array<{ productId: string; supplierSku: string | null; quantityOrdered: number; unitCost: number; lineTotal: number }> = [];
    for (const item of items) {
      const sp = await tx.supplierProduct.findUnique({
        where: { supplierId_productId: { supplierId, productId: item.productId! } },
      });
      // RN-P04: SupplierProduct es catálogo de costo, nunca toca Stock.
      const unitCost = sp ? Number(sp.purchasePrice) : Number(item.unitPrice) * 0.6;
      lines.push({
        productId: item.productId!, supplierSku: sp?.supplierSku ?? null,
        quantityOrdered: Number(item.quantity), unitCost,
        lineTotal: Math.round(Number(item.quantity) * unitCost * 100) / 100,
      });
    }
    const subtotal = Math.round(lines.reduce((s, l) => s + l.lineTotal, 0) * 100) / 100;
    const oc = await tx.purchaseOrder.create({
      data: {
        code: await nextPurchaseCode(tx), supplierId, createdById: ctx.user.id,
        orderId, warehouseId: opts?.warehouseId ?? null,
        status: "DRAFT", currencyCode: order.currencyCode,
        subtotal, taxTotal: 0, total: subtotal,
        orderDate: new Date(), expectedDate: opts?.expectedDate ?? null,
        internalNotes: `Generada desde el pedido ${order.code}.`,
      },
    });
    await tx.purchaseOrderItem.createMany({
      data: lines.map((l) => ({ purchaseOrderId: oc.id, ...l })),
    });
    await writeAudit(ctx, {
      action: "purchases.created", entityType: "purchaseOrder", entityId: oc.id, companyId: null,
      after: { code: oc.code, fromOrder: order.code, supplierId, lines: lines.length, total: subtotal },
    });
    return oc.code;
  });
}

/** OC manual (reposición sin pedido): líneas con cantidad y costo unitario. */
export async function createManualPurchaseOrder(
  ctx: SessionContext,
  supplierId: string,
  lines: Array<{ productId: string; quantity: number; unitCost?: number }>,
  opts?: { warehouseId?: string | null; expectedDate?: Date | null; notes?: string },
): Promise<string> {
  assertManage(ctx);
  const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier) throw new AppError("NOT_FOUND", "El proveedor no existe.");
  if (supplier.status !== "ACTIVE") throw new AppError("BUSINESS_RULE", "El proveedor no está activo.");
  if (lines.length === 0 || lines.some((l) => l.quantity <= 0)) {
    throw new AppError("BUSINESS_RULE", "La OC necesita al menos una línea con cantidad positiva.");
  }
  return prisma.$transaction(async (tx) => {
    const resolved: Array<{ productId: string; supplierSku: string | null; quantityOrdered: number; unitCost: number; lineTotal: number }> = [];
    for (const l of lines) {
      const product = await tx.product.findUnique({ where: { id: l.productId } });
      if (!product) throw new AppError("NOT_FOUND", "Producto inexistente en la línea.");
      const sp = await tx.supplierProduct.findUnique({ where: { supplierId_productId: { supplierId, productId: l.productId } } });
      const unitCost = l.unitCost ?? (sp ? Number(sp.purchasePrice) : 0);
      if (unitCost <= 0) throw new AppError("BUSINESS_RULE", `El producto ${product.sku} no tiene costo de compra definido para ese proveedor.`);
      resolved.push({
        productId: l.productId, supplierSku: sp?.supplierSku ?? null,
        quantityOrdered: l.quantity, unitCost,
        lineTotal: Math.round(l.quantity * unitCost * 100) / 100,
      });
    }
    const subtotal = Math.round(resolved.reduce((s, r) => s + r.lineTotal, 0) * 100) / 100;
    const oc = await tx.purchaseOrder.create({
      data: {
        code: await nextPurchaseCode(tx), supplierId, createdById: ctx.user.id,
        warehouseId: opts?.warehouseId ?? null, status: "DRAFT", currencyCode: "USD",
        subtotal, taxTotal: 0, total: subtotal,
        orderDate: new Date(), expectedDate: opts?.expectedDate ?? null,
        internalNotes: opts?.notes ?? "OC manual de reposición.",
      },
    });
    await tx.purchaseOrderItem.createMany({ data: resolved.map((r) => ({ purchaseOrderId: oc.id, ...r })) });
    await writeAudit(ctx, {
      action: "purchases.created", entityType: "purchaseOrder", entityId: oc.id, companyId: null,
      after: { code: oc.code, manual: true, supplierId, lines: resolved.length, total: subtotal },
    });
    return oc.code;
  });
}

const STATUS_FLOW: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
  DRAFT: ["SENT", "CANCELLED"],
  SENT: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["CANCELLED"],
  PARTIAL: [],
  RECEIVED: [],
  CLOSED: [],
  CANCELLED: [],
};

export async function setPurchaseOrderStatus(ctx: SessionContext, purchaseOrderId: string, status: PurchaseOrderStatus): Promise<void> {
  assertManage(ctx);
  const oc = await prisma.purchaseOrder.findUnique({ where: { id: purchaseOrderId } });
  if (!oc) throw new AppError("NOT_FOUND", "La orden de compra no existe.");
  if (!STATUS_FLOW[oc.status].includes(status)) {
    throw new AppError("CONFLICT", `Transición ${oc.status} → ${status} no permitida.`);
  }
  await prisma.purchaseOrder.update({
    where: { id: purchaseOrderId },
    data: { status, orderDate: oc.orderDate ?? new Date() },
  });
  await writeAudit(ctx, {
    action: "purchases.status_change", entityType: "purchaseOrder", entityId: purchaseOrderId,
    before: { status: oc.status }, after: { status, code: oc.code },
  });
}

/**
 * Recepción por línea (RN-P03): received/damaged por línea genera StockMovement
 * IN (+ DAMAGE para dañados) que actualiza Stock en la misma transacción;
 * la OC pasa a PARTIAL si quedan pendientes y RECEIVED si se completa.
 */
export async function receivePurchaseOrder(
  ctx: SessionContext,
  purchaseOrderId: string,
  lines: PurchaseLineInput[],
  opts?: { locationId?: string | null },
): Promise<{ status: PurchaseOrderStatus; receivedUnits: number; damagedUnits: number }> {
  assertManage(ctx);
  const oc = await prisma.purchaseOrder.findUnique({
    where: { id: purchaseOrderId },
    include: { items: { include: { product: { select: { sku: true } } } } },
  });
  if (!oc) throw new AppError("NOT_FOUND", "La orden de compra no existe.");
  if (!["CONFIRMED", "PARTIAL"].includes(oc.status)) {
    throw new AppError("BUSINESS_RULE", `No se puede recepcionar una OC en estado ${oc.status} (debe estar CONFIRMED o PARTIAL).`);
  }
  if (oc.status === "CONFIRMED") {
    await prisma.purchaseOrder.update({ where: { id: oc.id }, data: { status: "PARTIAL" } });
  }
  const warehouseId = oc.warehouseId ?? (await prisma.warehouse.findFirst({ where: { isActive: true }, select: { id: true } }))?.id;
  if (!warehouseId) throw new AppError("BUSINESS_RULE", "Define el almacén de recepción de la OC.");

  let receivedUnits = 0;
  let damagedUnits = 0;
  await prisma.$transaction(async (tx) => {
    for (const line of lines) {
      const item = oc.items.find((i) => i.id === line.itemId);
      if (!item) throw new AppError("NOT_FOUND", "Línea de OC inexistente.");
      const pending = Number(item.quantityOrdered) - Number(item.quantityReceived) - Number(item.quantityDamaged);
      if (line.received < 0 || line.damaged < 0 || line.received + line.damaged > pending) {
        throw new AppError("BUSINESS_RULE", `Cantidad inválida en ${item.product.sku}: recibido ${line.received} + dañado ${line.damaged} supera lo pendiente (${pending}).`);
      }
      if (line.received + line.damaged === 0) continue;
      await tx.purchaseOrderItem.update({
        where: { id: item.id },
        data: { quantityReceived: { increment: line.received }, quantityDamaged: { increment: line.damaged } },
      });
      const ref: { referenceType: MovementReferenceType; referenceId: string } = { referenceType: "PURCHASE_ORDER", referenceId: oc.id };
      // RN-P03: primero IN con TODO lo que llegó (buenos + dañados) y luego
      // DAMAGE retira los dañados del onHand hacia su bucket: el libro mayor
      // refleja la llegada física y el saldo nunca queda negativo.
      if (line.received + line.damaged > 0) {
        await recordStockMovement(ctx, {
          type: "IN", productId: item.productId!, warehouseId,
          fromLocationId: null, toLocationId: opts?.locationId ?? null,
          quantity: line.received + line.damaged, unitCost: Number(item.unitCost),
          reason: `Recepción OC ${oc.code}`, ...ref,
        }, tx);
      }
      if (line.damaged > 0) {
        await recordStockMovement(ctx, {
          type: "DAMAGE", productId: item.productId!, warehouseId,
          fromLocationId: opts?.locationId ?? null, toLocationId: null,
          quantity: line.damaged, unitCost: Number(item.unitCost),
          reason: `Dañados en recepción OC ${oc.code}`, ...ref,
        }, tx);
      }
      receivedUnits += line.received;
      damagedUnits += line.damaged;
    }

    const items = await getPurchaseLines(tx, oc.id);
    const orderedTotal = items.reduce((s, i) => s + Number(i.quantityOrdered), 0);
    const arrivedTotal = items.reduce((s, i) => s + Number(i.quantityReceived) + Number(i.quantityDamaged), 0);
    const finalStatus: PurchaseOrderStatus = arrivedTotal >= orderedTotal ? "RECEIVED" : "PARTIAL";
    await tx.purchaseOrder.update({
      where: { id: oc.id },
      data: { status: finalStatus, ...(arrivedTotal >= orderedTotal ? { receivedAt: new Date() } : {}) },
    });

    await writeAudit(ctx, {
      action: "purchases.received", entityType: "purchaseOrder", entityId: oc.id,
      before: { status: oc.status },
      after: { code: oc.code, status: finalStatus, receivedUnits, damagedUnits, locationId: opts?.locationId ?? null },
    });
  });
  return { status: (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: oc.id }, select: { status: true } })).status, receivedUnits, damagedUnits };
}
