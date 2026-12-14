import { prisma } from "@/lib/prisma";
import type { SessionContext } from "@/lib/session";
import { assertCompanyAccess } from "@/lib/company-access";
import { can } from "@/lib/permissions";
import { AppError } from "@/lib/errors";
import { Prisma, type OrderStatus, type UnitType } from "@prisma/client";
import { resolveLine, CommercialLineError, revalidateSnapshotLine } from "@/modules/catalog/commercial-line";
import { notifyCompany, notifyAdmins } from "@/modules/notifications/service";
import { queueQuotationPdf } from "@/modules/documents/service";
import { writeAudit } from "@/modules/audit/service";

/**
 * Cotizaciones completas (RN-Q01…Q05):
 *  Q01 DRAFT → SENT → ACCEPTED | REJECTED | EXPIRED | CANCELLED (+ barrido EXPIRED).
 *  Q02 origen: solicitud del cliente (F5) o manual del vendedor con ajuste de
 *      precios, descuentos, gastos, condiciones y vigencia.
 *  Q03 PDF por worker (cola pdf) y registro como Document.
 *  Q04 al aceptar se CONGELA (acceptedVersion + acceptedSnapshot) y el pedido
 *      se crea desde la copia: cambios de catálogo posteriores no la alteran.
 *  Q05 aceptación/rechazo por la empresa cliente desde el portal, auditado.
 */

export class QuotationError extends AppError {}

const year = new Date().getFullYear();
async function nextQuotationCode(tx: Prisma.TransactionClient): Promise<string> {
  const prefix = `COT-${year}-`;
  const count = await tx.quotation.count({ where: { code: { startsWith: prefix } } });
  return `${prefix}${String(count + 1).padStart(5, "0")}`;
}

function assertInternal(ctx: SessionContext, permission: Parameters<typeof can>[1]): void {
  if (ctx.companyId !== null || !can(ctx.roles, permission)) {
    throw new QuotationError("FORBIDDEN", "Solo el equipo comercial puede realizar esta acción.");
  }
}

// ─────────────────── Lectura ───────────────────

export interface QuotationItemView {
  id: string; sku: string; name: string; unitType: string; unitsPerPack: number;
  quantity: number; quantityBaseUnits: number; unitPrice: number; discountPct: number;
  taxRatePct: number; lineTotal: number; volumeM3: number; weightKg: number;
}

export interface QuotationView {
  id: string; code: string; status: string; companyName: string; taxId: string | null;
  currencyCode: string; subtotal: number; discountTotal: number; extraCharges: number;
  taxTotal: number; total: number; volumeM3: number; weightKg: number;
  conditions: string | null; validUntil: Date | null; sentAt: Date | null; acceptedAt: Date | null;
  acceptedVersion: number | null;
  acceptedSnapshot: {
    items: QuotationItemView[];
    totals: { subtotal: number; taxTotal: number; total: number };
    currencyCode: string;
    conditions: string | null;
    acceptedAt: string;
  } | null;
  items: QuotationItemView[];
  linkedOrderCode: string | null;
  linkedOrderId: string | null;
  documentId: string | null;
  canAccept: boolean; // cliente con propuesta vigente
  canEdit: boolean; // interno con DRAFT/SENT
}

function toItemViews(items: Array<{
  id: string; skuSnapshot: string; nameSnapshot: string; unitType: UnitType; unitsPerPack: number;
  quantity: Prisma.Decimal; quantityBaseUnits: Prisma.Decimal; unitPrice: Prisma.Decimal;
  discountPct: Prisma.Decimal; taxRatePct: Prisma.Decimal; lineTotal: Prisma.Decimal;
  volumeM3: Prisma.Decimal; weightKg: Prisma.Decimal;
}>): QuotationItemView[] {
  return items.map((i) => ({
    id: i.id, sku: i.skuSnapshot, name: i.nameSnapshot, unitType: i.unitType,
    unitsPerPack: i.unitsPerPack, quantity: Number(i.quantity),
    quantityBaseUnits: Number(i.quantityBaseUnits), unitPrice: Number(i.unitPrice),
    discountPct: Number(i.discountPct), taxRatePct: Number(i.taxRatePct),
    lineTotal: Number(i.lineTotal), volumeM3: Number(i.volumeM3), weightKg: Number(i.weightKg),
  }));
}

/** RN-Q01: barrido de vencidas (job diario; también se invoca en las lecturas). */
export async function expireDueQuotations(): Promise<number> {
  const due = await prisma.quotation.updateMany({
    where: { status: "SENT", validUntil: { lt: new Date() } },
    data: { status: "EXPIRED" },
  });
  return due.count;
}

export async function getQuotationView(ctx: SessionContext, quotationId: string): Promise<QuotationView> {
  await expireDueQuotations(); // barrido perezoso del job diario (RN-Q01)
  const q = await prisma.quotation.findUnique({
    where: { id: quotationId },
    include: {
      items: { orderBy: { createdAt: "asc" } },
      company: { select: { tradeName: true, legalName: true, taxId: true } },
      documents: { where: { type: "QUOTATION", deletedAt: null }, orderBy: { version: "desc" }, take: 1 },
      orders: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!q) throw new QuotationError("NOT_FOUND", "La cotización no existe.");
  const internal = ctx.companyId === null;
  if (!internal) assertCompanyAccess(ctx, q.companyId);

  const acceptedSnapshot = (q.acceptedSnapshot as QuotationView["acceptedSnapshot"] | null) ?? null;
  return {
    id: q.id, code: q.code, status: q.status,
    companyName: q.company.tradeName ?? q.company.legalName, taxId: q.company.taxId,
    currencyCode: q.currencyCode,
    subtotal: Number(q.subtotal), discountTotal: Number(q.discountTotal), extraCharges: Number(q.extraCharges),
    taxTotal: Number(q.taxTotal), total: Number(q.total),
    volumeM3: Number(q.volumeM3), weightKg: Number(q.weightKg),
    conditions: q.conditions, validUntil: q.validUntil, sentAt: q.sentAt, acceptedAt: q.acceptedAt,
    acceptedVersion: q.acceptedVersion, acceptedSnapshot,
    items: toItemViews(q.items),
    linkedOrderId: q.orders[0]?.id ?? null,
    linkedOrderCode: q.orders[0]?.code ?? null,
    documentId: q.documents[0]?.id ?? null,
    canAccept: !internal && q.status === "SENT" && (!q.validUntil || q.validUntil > new Date()),
    canEdit: internal && can(ctx.roles, "quotations.manage") && (q.status === "DRAFT" || q.status === "SENT"),
  };
}

export async function listQuotationsAdmin(ctx: SessionContext, filters?: { status?: string; companyId?: string }) {
  assertInternal(ctx, "quotations.read");
  await expireDueQuotations();
  const rows = await prisma.quotation.findMany({
    where: {
      ...(filters?.status ? { status: filters.status as never } : {}),
      ...(filters?.companyId ? { companyId: filters.companyId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { company: { select: { tradeName: true, legalName: true } } },
  });
  return rows.map((q) => ({
    id: q.id, code: q.code, status: q.status,
    companyName: q.company.tradeName ?? q.company.legalName,
    total: Number(q.total), currencyCode: q.currencyCode,
    validUntil: q.validUntil, createdAt: q.createdAt, sentAt: q.sentAt,
    volumeM3: Number(q.volumeM3), weightKg: Number(q.weightKg),
  }));
}

// ─────────────────── Creación manual del vendedor (RN-Q02) ───────────────────

export interface QuotationDraftInput {
  companyId: string;
  orderId?: string | null;
  conditions?: string | null;
  validUntilDays?: number | null;
  items: Array<{ productId: string; unitType: UnitType; quantity: number }>;
}

export async function createQuotationDraft(ctx: SessionContext, input: QuotationDraftInput): Promise<string> {
  assertInternal(ctx, "quotations.manage");
  const company = await prisma.company.findUnique({ where: { id: input.companyId } });
  if (!company) throw new QuotationError("NOT_FOUND", "La empresa no existe.");
  if (input.items.length === 0) throw new QuotationError("BUSINESS_RULE", "La cotización necesita al menos una línea.");

  // Precios resueltos con la LISTA de la empresa destino (RN-C06), no la del ctx.
  const ctxForCompany: SessionContext = { ...ctx, companyId: input.companyId };
  const resolved: Array<Awaited<ReturnType<typeof resolveLine>>> = [];
  for (const line of input.items) {
    try {
      resolved.push(await resolveLine(ctxForCompany, line.productId, line.unitType, line.quantity, company.preferredCurrency));
    } catch (e) {
      if (e instanceof CommercialLineError) throw new QuotationError("BUSINESS_RULE", e.message);
      throw e;
    }
  }
  // IVA por producto según catálogo
  const taxProducts = await prisma.product.findMany({
    where: { id: { in: resolved.map((l) => l.productId) } },
    select: { id: true, taxRatePct: true },
  });
  const taxMap = new Map(taxProducts.map((p) => [p.id, Number(p.taxRatePct)]));
  const taxOf = (productId: string): number => taxMap.get(productId) ?? 0;

  const validUntil = input.validUntilDays && input.validUntilDays > 0
    ? new Date(Date.now() + input.validUntilDays * 86400_000) : null;

  const quotation = await prisma.$transaction(async (tx) => {
    const q = await tx.quotation.create({
      data: {
        code: await nextQuotationCode(tx), companyId: input.companyId, createdById: ctx.user.id,
        status: "DRAFT", currencyCode: company.preferredCurrency,
        subtotal: resolved.reduce((s, l) => s + l.lineTotal, 0).toFixed(2),
        taxTotal: resolved.reduce((s, l) => s + l.lineTotal * (taxOf(l.productId) / 100), 0).toFixed(2),
        total: 0, conditions: input.conditions ?? null, validUntil,
      },
    });
    const subtotal = resolved.reduce((s, l) => s + l.lineTotal, 0);
    const taxTotal = resolved.reduce((s, l) => s + l.lineTotal * (taxOf(l.productId) / 100), 0);
    await tx.quotation.update({
      where: { id: q.id },
      data: { subtotal: subtotal.toFixed(2), taxTotal: taxTotal.toFixed(2), total: (subtotal + taxTotal).toFixed(2) },
    });
    await tx.quotationItem.createMany({
      data: resolved.map((l) => ({
        quotationId: q.id, productId: l.productId, variantId: null,
        skuSnapshot: l.sku, nameSnapshot: l.name, unitType: l.unitType, unitsPerPack: l.unitsPerPack,
        quantity: l.quantity, quantityBaseUnits: l.quantity * l.unitsPerPack,
        unitPrice: l.unitPrice, discountPct: 0, taxRatePct: taxOf(l.productId),
        lineTotal: l.lineTotal, volumeM3: l.volumeM3, weightKg: l.weightKg,
      })),
    });
    return q;
  });

  if (input.orderId) {
    const order = await prisma.order.findUnique({ where: { id: input.orderId } });
    if (order && order.companyId === input.companyId) {
      await prisma.order.update({ where: { id: input.orderId }, data: { quotationId: quotation.id } });
    }
  }
  return quotation.id;
}

/** Ajuste del vendedor (RN-Q02): precios/cantidades/descuentos/gastos/condiciones/vigencia. */
export interface QuotationAdjustInput {
  conditions?: string;
  validUntilDays?: number;
  extraCharges?: number;
  items?: Array<{ productId: string; unitType: UnitType; quantity: number; discountPct?: number }>;
}

export async function updateQuotationDraft(ctx: SessionContext, quotationId: string, input: QuotationAdjustInput): Promise<void> {
  assertInternal(ctx, "quotations.manage");
  const q = await prisma.quotation.findUnique({ where: { id: quotationId }, include: { company: true } });
  if (!q) throw new QuotationError("NOT_FOUND", "La cotización no existe.");
  if (q.status !== "DRAFT" && q.status !== "SENT") {
    throw new QuotationError("CONFLICT", `No se puede editar una cotización en estado ${q.status}.`);
  }

  const ctxForCompany: SessionContext = { ...ctx, companyId: q.companyId };
  type ResolvedLine = Awaited<ReturnType<typeof resolveLine>> & { discountPct: number };
  let subtotal = Number(q.subtotal);
  let taxTotal = Number(q.taxTotal);
  let volumeM3 = Number(q.volumeM3);
  let weightKg = Number(q.weightKg);

  if (input.items) {
    if (input.items.length === 0) throw new QuotationError("BUSINESS_RULE", "La cotización necesita al menos una línea.");
    const resolved: ResolvedLine[] = [];
    for (const line of input.items) {
      try {
        const l = await resolveLine(ctxForCompany, line.productId, line.unitType, line.quantity, q.currencyCode);
        resolved.push({ ...l, discountPct: Math.min(100, Math.max(0, line.discountPct ?? 0)) });
      } catch (e) {
        if (e instanceof CommercialLineError) throw new QuotationError("BUSINESS_RULE", e.message);
        throw e;
      }
    }
    const itemsData = resolved.map((l) => {
      const gross = l.unitPrice * l.quantity;
      const lineTotal = Math.round(gross * (1 - l.discountPct / 100) * 100) / 100;
      return {
        productId: l.productId, skuSnapshot: l.sku, nameSnapshot: l.name,
        unitType: l.unitType, unitsPerPack: l.unitsPerPack, quantity: l.quantity,
        quantityBaseUnits: l.quantity * l.unitsPerPack, unitPrice: l.unitPrice,
        discountPct: l.discountPct, lineTotal, taxRatePct: 0,
        volumeM3: l.volumeM3, weightKg: l.weightKg,
      };
    });
    subtotal = itemsData.reduce((s, l) => s + l.lineTotal, 0);
    volumeM3 = itemsData.reduce((s, l) => s + l.volumeM3, 0);
    weightKg = itemsData.reduce((s, l) => s + l.weightKg, 0);
    // IVA por producto según catálogo
    const products = await prisma.product.findMany({
      where: { id: { in: itemsData.map((l) => l.productId) } },
      select: { id: true, taxRatePct: true },
    });
    const taxMap = new Map(products.map((p) => [p.id, Number(p.taxRatePct)]));
    for (const l of itemsData) l.taxRatePct = taxMap.get(l.productId) ?? 0;
    taxTotal = itemsData.reduce((s, l) => s + l.lineTotal * (l.taxRatePct / 100), 0);

    await prisma.$transaction(async (tx) => {
      await tx.quotationItem.deleteMany({ where: { quotationId } });
      await tx.quotationItem.createMany({ data: itemsData.map((l) => ({ quotationId, ...l })) });
    });
  }

  const extraCharges = input.extraCharges !== undefined ? Math.max(0, input.extraCharges) : Number(q.extraCharges);
  const validUntil = input.validUntilDays !== undefined
    ? (input.validUntilDays > 0 ? new Date(Date.now() + input.validUntilDays * 86400_000) : null)
    : q.validUntil;

  await prisma.quotation.update({
    where: { id: quotationId },
    data: {
      subtotal: subtotal.toFixed(2), taxTotal: taxTotal.toFixed(2),
      total: (subtotal + taxTotal + extraCharges).toFixed(2),
      extraCharges: extraCharges.toFixed(2),
      volumeM3: volumeM3.toFixed(6), weightKg: weightKg.toFixed(3),
      conditions: input.conditions ?? q.conditions,
      validUntil,
    },
  });
}

// ─────────────────── Operaciones de línea (edición granular RN-Q02) ───────────────────

async function recalcQuotation(quotationId: string, extraCharges?: number): Promise<void> {
  const items = await prisma.quotationItem.findMany({ where: { quotationId } });
  const subtotal = items.reduce((s, i) => s + Number(i.lineTotal), 0);
  const taxTotal = items.reduce((s, i) => s + Number(i.lineTotal) * (Number(i.taxRatePct) / 100), 0);
  const volumeM3 = items.reduce((s, i) => s + Number(i.volumeM3), 0);
  const weightKg = items.reduce((s, i) => s + Number(i.weightKg), 0);
  const q = await prisma.quotation.findUniqueOrThrow({ where: { id: quotationId } });
  const extra = extraCharges ?? Number(q.extraCharges);
  await prisma.quotation.update({
    where: { id: quotationId },
    data: {
      subtotal: subtotal.toFixed(2), taxTotal: taxTotal.toFixed(2),
      total: (subtotal + taxTotal + extra).toFixed(2), extraCharges: extra.toFixed(2),
      volumeM3: volumeM3.toFixed(6), weightKg: weightKg.toFixed(3),
    },
  });
}

function assertEditableStatus(status: string): void {
  if (status !== "DRAFT" && status !== "SENT") {
    throw new QuotationError("CONFLICT", `No se puede editar una cotización en estado ${status}.`);
  }
}

export async function updateQuotationLine(
  ctx: SessionContext, quotationId: string, itemId: string, quantity: number, discountPct?: number,
): Promise<void> {
  assertInternal(ctx, "quotations.manage");
  const q = await prisma.quotation.findUnique({ where: { id: quotationId } });
  if (!q) throw new QuotationError("NOT_FOUND", "La cotización no existe.");
  assertEditableStatus(q.status);
  const item = await prisma.quotationItem.findUnique({ where: { id: itemId } });
  if (!item || item.quotationId !== quotationId) throw new QuotationError("NOT_FOUND", "La línea no existe.");

  const ctxForCompany: SessionContext = { ...ctx, companyId: q.companyId };
  const line = await resolveLine(ctxForCompany, item.productId!, item.unitType, quantity, q.currencyCode).catch((e) => {
    throw new QuotationError("BUSINESS_RULE", e instanceof CommercialLineError ? e.message : "Línea inválida.");
  });
  const discount = Math.min(100, Math.max(0, discountPct ?? Number(item.discountPct)));
  const lineTotal = Math.round(line.unitPrice * quantity * (1 - discount / 100) * 100) / 100;
  await prisma.quotationItem.update({
    where: { id: itemId },
    data: {
      quantity, unitPrice: line.unitPrice, discountPct: discount, lineTotal,
      unitsPerPack: line.unitsPerPack, quantityBaseUnits: quantity * line.unitsPerPack,
      volumeM3: line.volumeM3, weightKg: line.weightKg,
    },
  });
  await recalcQuotation(quotationId);
}

export async function removeQuotationLine(ctx: SessionContext, quotationId: string, itemId: string): Promise<void> {
  assertInternal(ctx, "quotations.manage");
  const q = await prisma.quotation.findUnique({ where: { id: quotationId } });
  if (!q) throw new QuotationError("NOT_FOUND", "La cotización no existe.");
  assertEditableStatus(q.status);
  const item = await prisma.quotationItem.findUnique({ where: { id: itemId } });
  if (!item || item.quotationId !== quotationId) throw new QuotationError("NOT_FOUND", "La línea no existe.");
  await prisma.quotationItem.delete({ where: { id: itemId } });
  await recalcQuotation(quotationId);
}

export async function addQuotationLine(
  ctx: SessionContext, quotationId: string, productId: string, unitType: UnitType, quantity: number, discountPct = 0,
): Promise<void> {
  assertInternal(ctx, "quotations.manage");
  const q = await prisma.quotation.findUnique({ where: { id: quotationId } });
  if (!q) throw new QuotationError("NOT_FOUND", "La cotización no existe.");
  assertEditableStatus(q.status);
  const ctxForCompany: SessionContext = { ...ctx, companyId: q.companyId };
  const line = await resolveLine(ctxForCompany, productId, unitType, quantity, q.currencyCode).catch((e) => {
    throw new QuotationError("BUSINESS_RULE", e instanceof CommercialLineError ? e.message : "Línea inválida.");
  });
  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId }, select: { taxRatePct: true } });
  const discount = Math.min(100, Math.max(0, discountPct));
  const lineTotal = Math.round(line.unitPrice * quantity * (1 - discount / 100) * 100) / 100;
  await prisma.quotationItem.create({
    data: {
      quotationId, productId, skuSnapshot: line.sku, nameSnapshot: line.name,
      unitType: line.unitType, unitsPerPack: line.unitsPerPack, quantity,
      quantityBaseUnits: quantity * line.unitsPerPack, unitPrice: line.unitPrice,
      discountPct: discount, taxRatePct: Number(product.taxRatePct),
      lineTotal, volumeM3: line.volumeM3, weightKg: line.weightKg,
    },
  });
  await recalcQuotation(quotationId);
}

// ─────────────────── Emisión (RN-Q01/Q03) ───────────────────

export async function issueProposal(ctx: SessionContext, quotationId: string, opts?: { validUntilDays?: number; conditions?: string }): Promise<{ code: string; pdfQueued: string }> {
  assertInternal(ctx, "quotations.manage");
  const q = await prisma.quotation.findUnique({ where: { id: quotationId } });
  if (!q) throw new QuotationError("NOT_FOUND", "La cotización no existe.");
  if (q.status !== "DRAFT" && q.status !== "SENT") {
    throw new QuotationError("CONFLICT", `Solo se emiten propuestas DRAFT o SENT (actual: ${q.status}).`);
  }
  const items = await prisma.quotationItem.count({ where: { quotationId } });
  if (items === 0) throw new QuotationError("BUSINESS_RULE", "La cotización no tiene líneas: agregá productos antes de emitir.");

  const patch: Prisma.QuotationUpdateInput = { status: "SENT", sentAt: new Date() };
  if (opts?.validUntilDays !== undefined && opts.validUntilDays > 0) {
    patch.validUntil = new Date(Date.now() + opts.validUntilDays * 86400_000);
  } else if (!q.validUntil) {
    patch.validUntil = new Date(Date.now() + 15 * 86400_000); // vigencia por defecto 15 días
  }
  if (opts?.conditions) patch.conditions = opts.conditions;

  await prisma.quotation.update({ where: { id: quotationId }, data: patch });
  await writeAudit(ctx, { action: "quotations.issued", entityType: "quotation", entityId: quotationId, companyId: q.companyId, before: { status: q.status }, after: { status: "SENT", validUntil: patch.validUntil ?? q.validUntil } });
  const pdfQueued = await queueQuotationPdf(quotationId); // RN-Q03: worker genera y registra Document

  await notifyCompany(q.companyId, {
    type: "QUOTATION_ISSUED", title: "Nueva propuesta comercial",
    body: `El equipo comercial emitió la propuesta ${q.code}. Revisala en tu portal para aceptarla o rechazarla.`,
    entityType: "quotation", entityId: quotationId,
  });
  return { code: q.code, pdfQueued };
}

// ─────────────────── Aceptación / rechazo (RN-Q04/Q05) ───────────────────

/** Aceptación con CONGELADO de snapshot y pedido creado desde la copia (RN-Q04). */
export async function acceptQuotation(ctx: SessionContext, quotationId: string): Promise<{ orderCode: string; orderId: string }> {
  const q = await prisma.quotation.findUnique({ where: { id: quotationId }, include: { items: true } });
  if (!q) throw new QuotationError("NOT_FOUND", "La cotización no existe.");
  assertCompanyAccess(ctx, q.companyId); // RN-Q05: la empresa cliente acepta
  if (q.status === "ACCEPTED") throw new QuotationError("CONFLICT", "La cotización ya fue aceptada.");
  if (q.status === "EXPIRED" || (q.validUntil && q.validUntil < new Date())) {
    throw new QuotationError("CONFLICT", "La propuesta está vencida: solicitá una actualización al equipo comercial.");
  }
  if (q.status !== "SENT") throw new QuotationError("CONFLICT", `Solo se aceptan propuestas enviadas (actual: ${q.status}).`);
  if (q.items.length === 0) throw new QuotationError("BUSINESS_RULE", "La propuesta no tiene líneas.");

  const yearNow = new Date().getFullYear();
  const result = await prisma.$transaction(async (tx) => {
    // RN-Q04: congelar la cotización completa (versión + copia ítems/totales/condiciones)
    const snapshot = {
      acceptedAt: new Date().toISOString(),
      currencyCode: q.currencyCode,
      conditions: q.conditions,
      validUntil: q.validUntil?.toISOString() ?? null,
      totals: {
        subtotal: Number(q.subtotal), discountTotal: Number(q.discountTotal),
        extraCharges: Number(q.extraCharges), taxTotal: Number(q.taxTotal), total: Number(q.total),
      },
      items: q.items.map((i) => ({
        productId: i.productId, sku: i.skuSnapshot, name: i.nameSnapshot,
        unitType: i.unitType, unitsPerPack: i.unitsPerPack, quantity: Number(i.quantity),
        quantityBaseUnits: Number(i.quantityBaseUnits), unitPrice: Number(i.unitPrice),
        discountPct: Number(i.discountPct), taxRatePct: Number(i.taxRatePct), lineTotal: Number(i.lineTotal),
      })),
    };

    const prefix = `ORD-${yearNow}-`;
    const count = await tx.order.count({ where: { code: { startsWith: prefix } } });
    const orderCode = `${prefix}${String(count + 1).padStart(5, "0")}`;

    // El pedido se crea DESDE LA COPIA (snapshot), no desde el catálogo vivo.
    const order = await tx.order.create({
      data: {
        code: orderCode, companyId: q.companyId, createdById: ctx.user.id,
        status: "PENDING_ACCEPTANCE" as OrderStatus, origin: "FROM_QUOTATION", quotationId: q.id,
        currencyCode: q.currencyCode,
        subtotal: q.subtotal, taxTotal: q.taxTotal, discountTotal: q.discountTotal,
        extraChargesTotal: q.extraCharges, total: q.total,
        volumeM3: q.volumeM3, weightKg: q.weightKg,
        customerNotes: `Generado desde la cotización aceptada ${q.code} (versión congelada).`,
      },
    });
    await tx.orderItem.createMany({
      data: q.items.map((i) => ({
        orderId: order.id, productId: i.productId, variantId: i.variantId,
        skuSnapshot: i.skuSnapshot, nameSnapshot: i.nameSnapshot,
        unitType: i.unitType, unitsPerPack: i.unitsPerPack,
        quantity: i.quantity, quantityBaseUnits: i.quantityBaseUnits,
        unitPrice: i.unitPrice, taxRatePct: i.taxRatePct,
        lineDiscount: new Prisma.Decimal(Number(i.quantity) * Number(i.unitPrice) * Number(i.discountPct) / 100).toFixed(2),
        lineTotal: i.lineTotal, volumeM3: i.volumeM3, weightKg: i.weightKg,
      })),
    });
    await tx.orderStatusHistory.create({
      data: { orderId: order.id, toStatus: "PENDING_ACCEPTANCE", changedById: ctx.user.id, note: `Pedido creado desde la cotización aceptada ${q.code}.` },
    });

    await tx.quotation.update({
      where: { id: q.id },
      data: {
        status: "ACCEPTED", acceptedAt: new Date(),
        acceptedVersion: 1, acceptedSnapshot: snapshot as unknown as Prisma.InputJsonValue,
      },
    });
    return { orderCode, orderId: order.id, orderDbId: order.id };
  });

  await writeAudit(ctx, { action: "quotations.accepted", entityType: "quotation", entityId: quotationId, companyId: q.companyId, before: { status: q.status }, after: { status: "ACCEPTED", acceptedVersion: 1, orderId: result.orderId, orderCode: result.orderCode, snapshotItems: q.items.length } });
  await notifyCompany(q.companyId, {
    type: "QUOTATION_ACCEPTED", title: "Propuesta aceptada",
    body: `Aceptaste la propuesta ${q.code}; se generó el pedido ${result.orderCode} pendiente de tu confirmación final.`,
    entityType: "order", entityId: result.orderDbId,
  });
  await notifyAdmins({
    type: "QUOTATION_ACCEPTED", title: "Cotización aceptada",
    body: `La empresa aceptó la propuesta ${q.code} → pedido ${result.orderCode} (PENDING_ACCEPTANCE).`,
    entityType: "order", entityId: result.orderDbId,
  });
  return { orderCode: result.orderCode, orderId: result.orderId };
}

export async function rejectQuotation(ctx: SessionContext, quotationId: string, reason: string): Promise<void> {
  const q = await prisma.quotation.findUnique({ where: { id: quotationId } });
  if (!q) throw new QuotationError("NOT_FOUND", "La cotización no existe.");
  assertCompanyAccess(ctx, q.companyId);
  if (q.status !== "SENT") throw new QuotationError("CONFLICT", `Solo se rechazan propuestas enviadas (actual: ${q.status}).`);
  if (!reason || reason.trim().length < 5) {
    throw new QuotationError("BUSINESS_RULE", "Indicá el motivo del rechazo (mínimo 5 caracteres): queda auditado.");
  }
  await prisma.quotation.update({
    where: { id: quotationId },
    data: { status: "REJECTED", rejectedAt: new Date(), internalNotes: `Rechazada por el cliente: ${reason.trim().slice(0, 400)}` },
  });
  await writeAudit(ctx, { action: "quotations.rejected", entityType: "quotation", entityId: quotationId, companyId: q.companyId, before: { status: q.status }, after: { status: "REJECTED", reason: reason.trim().slice(0, 200) } });
  await notifyAdmins({
    type: "ORDER_UPDATED", title: "Propuesta rechazada",
    body: `La empresa rechazó la propuesta ${q.code}. Motivo: ${reason.trim().slice(0, 200)}`,
    entityType: "quotation", entityId: quotationId,
  });
}

export async function cancelQuotation(ctx: SessionContext, quotationId: string, reason: string): Promise<void> {
  assertInternal(ctx, "quotations.manage");
  const q = await prisma.quotation.findUnique({ where: { id: quotationId } });
  if (!q) throw new QuotationError("NOT_FOUND", "La cotización no existe.");
  if (q.status === "ACCEPTED") throw new QuotationError("CONFLICT", "Una cotización aceptada no se cancela: gestioná el pedido asociado.");
  if (!reason || reason.trim().length < 5) {
    throw new QuotationError("BUSINESS_RULE", "La cancelación requiere motivo (auditoría).");
  }
  await prisma.quotation.update({
    where: { id: quotationId },
    data: { status: "CANCELLED", internalNotes: `Cancelada por el equipo: ${reason.trim().slice(0, 400)}` },
  });
  await writeAudit(ctx, { action: "quotations.cancelled", entityType: "quotation", entityId: quotationId, companyId: q.companyId, before: { status: q.status }, after: { status: "CANCELLED", reason: reason.trim().slice(0, 200) } });
}

/** Revalida líneas snapshot antes de permitir aceptación (RN-K03 coherencia). */
export async function assertQuotationLinesValid(quotationId: string): Promise<string[]> {
  const q = await prisma.quotation.findUnique({ where: { id: quotationId }, include: { items: true } });
  if (!q) return ["La cotización no existe."];
  const errors: string[] = [];
  for (const it of q.items) {
    const err = await revalidateSnapshotLine(it.productId, Number(it.quantity), it.unitsPerPack, q.currencyCode);
    if (err) errors.push(`${it.nameSnapshot}: ${err}`);
  }
  return errors;
}
