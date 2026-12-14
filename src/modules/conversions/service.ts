import { prisma } from "@/lib/prisma";
import type { SessionContext } from "@/lib/session";
import { assertCompanyAccess, ForbiddenError } from "@/lib/company-access";
import { Prisma } from "@prisma/client";
import { validateCartForConversion } from "@/modules/cart/service";
import { revalidateSnapshotLine } from "@/modules/catalog/commercial-line";

/**
 * RN-K04 — conversiones idempotentes por Idempotency-Key:
 *   carrito → solicitud de cotización (Quotation SENT)
 *   carrito → pedido (Order SUBMITTED)
 *   contenedor comercial → cotización / pedido (RN-B06)
 * Todo en transacción con snapshot de ítems; el origen queda CONVERTED y la
 * clave (scope + key) es única: reintentos con la misma clave devuelven el
 * resultado original sin duplicar.
 */

export class ConversionError extends Error {}

const pad = (n: number) => String(n).padStart(5, "0");
const year = new Date().getFullYear();

async function nextQuotationCode(tx: Prisma.TransactionClient): Promise<string> {
  const prefix = `COT-${year}-`;
  const count = await tx.quotation.count({ where: { code: { startsWith: prefix } } });
  return `${prefix}${pad(count + 1)}`;
}
async function nextOrderCode(tx: Prisma.TransactionClient): Promise<string> {
  const prefix = `ORD-${year}-`;
  const count = await tx.order.count({ where: { code: { startsWith: prefix } } });
  return `${prefix}${pad(count + 1)}`;
}

/** RN-C08: solo empresas APPROVED compran/piden cotización. */
async function requireApprovedCompany(ctx: SessionContext): Promise<string> {
  if (!ctx.companyId) throw new ConversionError("Tu cuenta no está vinculada a una empresa.");
  const company = await prisma.company.findUnique({ where: { id: ctx.companyId } });
  if (!company) throw new ConversionError("No se encontró la empresa vinculada.");
  if (company.status !== "APPROVED") {
    throw new ConversionError("Tu empresa aún no está aprobada (RN-C08): no puede pedir ni solicitar cotizaciones.");
  }
  return company.id;
}

/** Reintento con la misma clave → resultado original sin duplicar. */
export async function findIdempotent(scope: string, key: string): Promise<{ resultId: string; resultCode: string } | null> {
  if (!key) return null;
  const rec = await prisma.idempotencyRecord.findUnique({ where: { scope_key: { scope, key } } });
  return rec ? { resultId: rec.resultId, resultCode: rec.resultCode } : null;
}

function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

/** Marca el carrito ACTIVE del usuario como CONVERTED (RN-K01/K04).
 * El @@unique([userId, status]) admite un único CONVERTED por usuario: si hay
 * uno anterior se elimina — sus ítems ya viven como snapshot en el pedido o
 * cotización generado, no se pierde información. */
async function convertCart(tx: Prisma.TransactionClient, userId: string): Promise<string> {
  const cart = await tx.cart.findUnique({ where: { userId_status: { userId, status: "ACTIVE" } } });
  if (!cart) throw new ConversionError("No hay carrito activo.");
  const previous = await tx.cart.findFirst({ where: { userId, status: "CONVERTED" }, orderBy: { updatedAt: "desc" } });
  if (previous) await tx.cart.delete({ where: { id: previous.id } });
  await tx.cart.update({ where: { id: cart.id }, data: { status: "CONVERTED" } });
  return cart.id;
}

async function claimIdempotency(tx: Prisma.TransactionClient, scope: string, key: string, resultId: string, resultCode: string): Promise<void> {
  await tx.idempotencyRecord.create({ data: { scope, key, resultId, resultCode } });
}

// ─────────────── Carrito → cotización ───────────────

export async function convertCartToQuotation(ctx: SessionContext, idempotencyKey: string): Promise<{ id: string; code: string }> {
  const replay = await findIdempotent("CART_TO_QUOTATION", idempotencyKey);
  if (replay) return { id: replay.resultId, code: replay.resultCode };

  const companyId = await requireApprovedCompany(ctx);
  const check = await validateCartForConversion(ctx);
  if (check.errors.length > 0) throw new ConversionError(check.errors.join(" · "));

  try {
    return await prisma.$transaction(async (tx) => {
      const cart = await tx.cart.findUniqueOrThrow({
        where: { userId_status: { userId: ctx.user.id, status: "ACTIVE" } },
        include: { items: { include: { product: { select: { taxRatePct: true } } } } },
      });
      if (cart.items.length === 0) throw new ConversionError("El carrito está vacío.");

      const lines = cart.items.map((it) => ({
        productId: it.productId, variantId: it.variantId, skuSnapshot: it.skuSnapshot, nameSnapshot: it.nameSnapshot,
        unitType: it.unitType, unitsPerPack: it.unitsPerPack, quantity: it.quantity,
        quantityBaseUnits: new Prisma.Decimal(Number(it.quantity) * it.unitsPerPack),
        unitPrice: it.unitPrice, discountPct: new Prisma.Decimal(0),
        taxRatePct: it.product?.taxRatePct ?? 0, lineTotal: it.lineTotal,
        volumeM3: it.volumeM3, weightKg: it.weightKg,
      }));
      const subtotal = lines.reduce((s, l) => s + Number(l.lineTotal), 0);
      const taxTotal = lines.reduce((s, l) => s + Number(l.lineTotal) * (Number(l.taxRatePct) / 100), 0);
      const volumeM3 = lines.reduce((s, l) => s + Number(l.volumeM3), 0);
      const weightKg = lines.reduce((s, l) => s + Number(l.weightKg), 0);

      const quotation = await tx.quotation.create({
        data: {
          code: await nextQuotationCode(tx), companyId, createdById: ctx.user.id,
          status: "SENT", sentAt: new Date(), currencyCode: cart.currencyCode,
          subtotal: subtotal.toFixed(2), taxTotal: taxTotal.toFixed(2),
          total: (subtotal + taxTotal).toFixed(2),
          volumeM3: volumeM3.toFixed(6), weightKg: weightKg.toFixed(3),
          conditions: "Solicitud generada por el cliente desde el carrito mayorista. Precios por confirmar por el equipo comercial (Fase 6).",
        },
      });
      await tx.quotationItem.createMany({
        data: lines.map((l) => ({ quotationId: quotation.id, ...l })),
      });

      await convertCart(tx, ctx.user.id);
      await claimIdempotency(tx, "CART_TO_QUOTATION", idempotencyKey, quotation.id, quotation.code);
      return { id: quotation.id, code: quotation.code };
    });
  } catch (e) {
    if (e instanceof ConversionError) throw e;
    if (isUniqueViolation(e)) {
      const rec = await prisma.idempotencyRecord.findUnique({ where: { scope_key: { scope: "CART_TO_QUOTATION", key: idempotencyKey } } });
      if (rec) return { id: rec.resultId, code: rec.resultCode };
    }
    throw e;
  }
}

// ─────────────── Carrito → pedido ───────────────

export async function convertCartToOrder(
  ctx: SessionContext,
  idempotencyKey: string,
  deliveryAddressId?: string | null,
  customerNotes?: string | null,
): Promise<{ id: string; code: string }> {
  const replay = await findIdempotent("CART_TO_ORDER", idempotencyKey);
  if (replay) return { id: replay.resultId, code: replay.resultCode };

  const companyId = await requireApprovedCompany(ctx);
  const check = await validateCartForConversion(ctx);
  if (check.errors.length > 0) throw new ConversionError(check.errors.join(" · "));

  if (deliveryAddressId) {
    const address = await prisma.address.findUnique({ where: { id: deliveryAddressId } });
    if (!address) throw new ConversionError("La dirección de entrega no existe.");
    assertCompanyAccess(ctx, address.companyId); // anti-IDOR
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const cart = await tx.cart.findUniqueOrThrow({
        where: { userId_status: { userId: ctx.user.id, status: "ACTIVE" } },
        include: { items: { include: { product: { select: { taxRatePct: true } } } } },
      });
      if (cart.items.length === 0) throw new ConversionError("El carrito está vacío.");

      const lines = cart.items.map((it) => ({
        productId: it.productId, variantId: it.variantId, skuSnapshot: it.skuSnapshot, nameSnapshot: it.nameSnapshot,
        unitType: it.unitType, unitsPerPack: it.unitsPerPack, quantity: it.quantity,
        quantityBaseUnits: new Prisma.Decimal(Number(it.quantity) * it.unitsPerPack),
        unitPrice: it.unitPrice, taxRatePct: it.product?.taxRatePct ?? 0,
        lineTotal: it.lineTotal, volumeM3: it.volumeM3, weightKg: it.weightKg,
      }));
      const subtotal = lines.reduce((s, l) => s + Number(l.lineTotal), 0);
      const taxTotal = lines.reduce((s, l) => s + Number(l.lineTotal) * (Number(l.taxRatePct) / 100), 0);
      const volumeM3 = lines.reduce((s, l) => s + Number(l.volumeM3), 0);
      const weightKg = lines.reduce((s, l) => s + Number(l.weightKg), 0);

      const order = await tx.order.create({
        data: {
          code: await nextOrderCode(tx), companyId, createdById: ctx.user.id,
          status: "SUBMITTED", origin: "DIRECT", currencyCode: cart.currencyCode,
          subtotal: subtotal.toFixed(2), taxTotal: taxTotal.toFixed(2),
          total: (subtotal + taxTotal).toFixed(2),
          volumeM3: volumeM3.toFixed(6), weightKg: weightKg.toFixed(3),
          deliveryAddressId: deliveryAddressId ?? null, customerNotes: customerNotes?.slice(0, 500) ?? null,
        },
      });
      await tx.orderItem.createMany({ data: lines.map((l) => ({ orderId: order.id, ...l })) });
      await tx.orderStatusHistory.create({
        data: { orderId: order.id, toStatus: "SUBMITTED", changedById: ctx.user.id, note: "Solicitud enviada por el cliente desde el carrito." },
      });

      await convertCart(tx, ctx.user.id);
      await claimIdempotency(tx, "CART_TO_ORDER", idempotencyKey, order.id, order.code);
      return { id: order.id, code: order.code };
    });
  } catch (e) {
    if (e instanceof ConversionError) throw e;
    if (isUniqueViolation(e)) {
      const rec = await prisma.idempotencyRecord.findUnique({ where: { scope_key: { scope: "CART_TO_ORDER", key: idempotencyKey } } });
      if (rec) return { id: rec.resultId, code: rec.resultCode };
    }
    throw e;
  }
}

// ─────────────── Contenedor comercial → cotización / pedido ───────────────

async function assertSendableContainer(ctx: SessionContext, containerId: string) {
  const container = await prisma.customerContainer.findUnique({ where: { id: containerId } });
  if (!container) throw new ConversionError("El contenedor comercial no existe.");
  assertCompanyAccess(ctx, container.companyId);
  if (container.status === "CONVERTED") throw new ConversionError("El contenedor ya fue convertido en pedido.");
  if (container.status === "ARCHIVED") throw new ConversionError("El contenedor está archivado.");
  const items = await prisma.customerContainerItem.findMany({ where: { containerId } });
  if (items.length === 0) throw new ConversionError("El contenedor no tiene líneas.");
  const errors: string[] = [];
  for (const it of items) {
    const err = await revalidateSnapshotLine(it.productId, Number(it.quantity), it.unitsPerPack, container.currencyCode);
    if (err) errors.push(`${it.nameSnapshot}: ${err}`);
  }
  if (errors.length > 0) throw new ConversionError(errors.join(" · "));
  return container;
}

async function convertContainer(tx: Prisma.TransactionClient, containerId: string, to: "SENT" | "CONVERTED"): Promise<void> {
  await tx.customerContainer.update({ where: { id: containerId }, data: { status: to } });
}

export async function convertContainerToQuotation(ctx: SessionContext, containerId: string, idempotencyKey: string): Promise<{ id: string; code: string }> {
  const replay = await findIdempotent("CONTAINER_TO_QUOTATION", idempotencyKey);
  if (replay) return { id: replay.resultId, code: replay.resultCode };

  const companyId = await requireApprovedCompany(ctx);
  const container = await assertSendableContainer(ctx, containerId);

  try {
    return await prisma.$transaction(async (tx) => {
      const items = await tx.customerContainerItem.findMany({
        where: { containerId },
        include: { product: { select: { taxRatePct: true } } },
      });

      const lines = items.map((it) => ({
        productId: it.productId, variantId: null, skuSnapshot: it.skuSnapshot, nameSnapshot: it.nameSnapshot,
        unitType: it.unitType, unitsPerPack: it.unitsPerPack, quantity: it.quantity,
        quantityBaseUnits: new Prisma.Decimal(Number(it.quantity) * it.unitsPerPack),
        unitPrice: it.unitPrice, discountPct: new Prisma.Decimal(0),
        taxRatePct: it.product?.taxRatePct ?? 0, lineTotal: it.lineTotal,
        volumeM3: it.volumeM3, weightKg: it.weightKg,
      }));
      const subtotal = lines.reduce((s, l) => s + Number(l.lineTotal), 0);
      const taxTotal = lines.reduce((s, l) => s + Number(l.lineTotal) * (Number(l.taxRatePct) / 100), 0);
      const volumeM3 = lines.reduce((s, l) => s + Number(l.volumeM3), 0);
      const weightKg = lines.reduce((s, l) => s + Number(l.weightKg), 0);

      const quotation = await tx.quotation.create({
        data: {
          code: await nextQuotationCode(tx), companyId, createdById: ctx.user.id,
          status: "SENT", sentAt: new Date(), currencyCode: container.currencyCode,
          subtotal: subtotal.toFixed(2), taxTotal: taxTotal.toFixed(2),
          total: (subtotal + taxTotal).toFixed(2),
          volumeM3: volumeM3.toFixed(6), weightKg: weightKg.toFixed(3),
          conditions: `Solicitud generada desde el contenedor comercial ${container.code} (${container.name}). Precios por confirmar por el equipo comercial (Fase 6).`,
        },
      });
      await tx.quotationItem.createMany({ data: lines.map((l) => ({ quotationId: quotation.id, ...l })) });
      await convertContainer(tx, container.id, "SENT");
      await claimIdempotency(tx, "CONTAINER_TO_QUOTATION", idempotencyKey, quotation.id, quotation.code);
      return { id: quotation.id, code: quotation.code };
    });
  } catch (e) {
    if (e instanceof ConversionError) throw e;
    if (isUniqueViolation(e)) {
      const rec = await prisma.idempotencyRecord.findUnique({ where: { scope_key: { scope: "CONTAINER_TO_QUOTATION", key: idempotencyKey } } });
      if (rec) return { id: rec.resultId, code: rec.resultCode };
    }
    throw e;
  }
}

export async function convertContainerToOrder(
  ctx: SessionContext,
  containerId: string,
  idempotencyKey: string,
  deliveryAddressId?: string | null,
): Promise<{ id: string; code: string }> {
  const replay = await findIdempotent("CONTAINER_TO_ORDER", idempotencyKey);
  if (replay) return { id: replay.resultId, code: replay.resultCode };

  const companyId = await requireApprovedCompany(ctx);
  const container = await assertSendableContainer(ctx, containerId);

  if (deliveryAddressId) {
    const address = await prisma.address.findUnique({ where: { id: deliveryAddressId } });
    if (!address) throw new ConversionError("La dirección de entrega no existe.");
    assertCompanyAccess(ctx, address.companyId);
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const items = await tx.customerContainerItem.findMany({
        where: { containerId },
        include: { product: { select: { taxRatePct: true } } },
      });

      const lines = items.map((it) => ({
        productId: it.productId, variantId: null, skuSnapshot: it.skuSnapshot, nameSnapshot: it.nameSnapshot,
        unitType: it.unitType, unitsPerPack: it.unitsPerPack, quantity: it.quantity,
        quantityBaseUnits: new Prisma.Decimal(Number(it.quantity) * it.unitsPerPack),
        unitPrice: it.unitPrice, taxRatePct: it.product?.taxRatePct ?? 0,
        lineTotal: it.lineTotal, volumeM3: it.volumeM3, weightKg: it.weightKg,
      }));
      const subtotal = lines.reduce((s, l) => s + Number(l.lineTotal), 0);
      const taxTotal = lines.reduce((s, l) => s + Number(l.lineTotal) * (Number(l.taxRatePct) / 100), 0);
      const volumeM3 = lines.reduce((s, l) => s + Number(l.volumeM3), 0);
      const weightKg = lines.reduce((s, l) => s + Number(l.weightKg), 0);

      const order = await tx.order.create({
        data: {
          code: await nextOrderCode(tx), companyId, createdById: ctx.user.id,
          status: "SUBMITTED", origin: "FROM_CONTAINER", sourceContainerId: container.id,
          currencyCode: container.currencyCode,
          subtotal: subtotal.toFixed(2), taxTotal: taxTotal.toFixed(2),
          total: (subtotal + taxTotal).toFixed(2),
          volumeM3: volumeM3.toFixed(6), weightKg: weightKg.toFixed(3),
          deliveryAddressId: deliveryAddressId ?? null,
          customerNotes: `Generado desde el contenedor comercial ${container.code} — ocupación planificada ${Number(container.occupancyPct).toFixed(1)} %.`,
        },
      });
      await tx.orderItem.createMany({ data: lines.map((l) => ({ orderId: order.id, ...l })) });
      await tx.orderStatusHistory.create({
        data: { orderId: order.id, toStatus: "SUBMITTED", changedById: ctx.user.id, note: `Solicitud enviada desde el contenedor comercial ${container.code}.` },
      });

      await convertContainer(tx, container.id, "CONVERTED");
      await claimIdempotency(tx, "CONTAINER_TO_ORDER", idempotencyKey, order.id, order.code);
      return { id: order.id, code: order.code };
    });
  } catch (e) {
    if (e instanceof ConversionError) throw e;
    if (isUniqueViolation(e)) {
      const rec = await prisma.idempotencyRecord.findUnique({ where: { scope_key: { scope: "CONTAINER_TO_ORDER", key: idempotencyKey } } });
      if (rec) return { id: rec.resultId, code: rec.resultCode };
    }
    throw e;
  }
}

export { ForbiddenError };
