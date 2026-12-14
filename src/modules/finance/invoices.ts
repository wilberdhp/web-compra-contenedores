import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { writeAudit } from "@/modules/audit/service";
import type { SessionContext } from "@/lib/session";
import type { InvoiceStatus, Prisma } from "@prisma/client";

/**
 * Facturas (RN-F01): numeración única por secuencia anual, totales con Decimal,
 * balance = total − paidTotal recalculado transaccionalmente con cada pago.
 * Estados ISSUED → PARTIALLY_PAID → PAID (+ OVERDUE por job diario, CANCELLED).
 */

type Tx = Prisma.TransactionClient;

export interface InvoiceView {
  id: string; code: string; companyId: string; companyName: string; orderCode: string | null;
  status: string; issueDate: Date; dueDate: Date | null; currencyCode: string;
  subtotal: number; taxTotal: number; discountTotal: number; extraCharges: number;
  total: number; paidTotal: number; balance: number;
  items: Array<{ description: string; skuSnapshot: string | null; quantity: number; unitPrice: number; taxRatePct: number; lineTotal: number }>;
  payments: Array<{ code: string; amount: number; status: string; method: string; paidAt: Date; reference: string | null }>;
}

function assertRead(ctx: SessionContext): void {
  if (!can(ctx.roles, "invoices.read")) throw new AppError("FORBIDDEN", "Tu rol no permite ver facturas.");
}

async function nextInvoiceCode(tx: Tx): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `FAC-${year}-`;
  const count = await tx.invoice.count({ where: { code: { startsWith: prefix } } });
  return `${prefix}${String(count + 1).padStart(4, "0")}`;
}

/** Job diario RN-F01: vencidas con saldo → OVERDUE. Se ejecuta perezosamente al listar. */
export async function markOverdueInvoices(): Promise<number> {
  const r = await prisma.invoice.updateMany({
    where: { status: { in: ["ISSUED", "PARTIALLY_PAID"] }, dueDate: { lt: new Date() }, balance: { gt: 0 } },
    data: { status: "OVERDUE" },
  });
  return r.count;
}

export async function listInvoices(ctx: SessionContext, filters?: { status?: InvoiceStatus; companyId?: string }): Promise<InvoiceView[]> {
  // Cliente: solo sus facturas (aislamiento por empresa). Interno: invoices.read.
  const isCustomer = ctx.companyId !== null;
  if (!isCustomer) assertRead(ctx);
  await markOverdueInvoices();
  const where: Prisma.InvoiceWhereInput = {};
  if (isCustomer && ctx.companyId) where.companyId = ctx.companyId;
  else if (!isCustomer && filters?.companyId) where.companyId = filters.companyId;
  if (filters?.status) where.status = filters.status;
  const rows = await prisma.invoice.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 80,
    include: {
      company: { select: { legalName: true, tradeName: true } },
      order: { select: { code: true } },
      items: { orderBy: { createdAt: "asc" } },
      payments: { orderBy: { paidAt: "asc" } },
    },
  });
  return rows.map((r) => ({
    id: r.id, code: r.code, companyId: r.companyId,
    companyName: r.company.tradeName ?? r.company.legalName,
    orderCode: r.order?.code ?? null, status: r.status,
    issueDate: r.issueDate, dueDate: r.dueDate, currencyCode: r.currencyCode,
    subtotal: Number(r.subtotal), taxTotal: Number(r.taxTotal), discountTotal: Number(r.discountTotal),
    extraCharges: Number(r.extraCharges), total: Number(r.total), paidTotal: Number(r.paidTotal), balance: Number(r.balance),
    items: r.items.map((i) => ({ description: i.description, skuSnapshot: i.skuSnapshot, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice), taxRatePct: Number(i.taxRatePct), lineTotal: Number(i.lineTotal) })),
    payments: r.payments.map((p) => ({ code: p.code, amount: Number(p.amount), status: p.status, method: p.method, paidAt: p.paidAt, reference: p.reference })),
  }));
}

export async function getInvoiceForCompany(ctx: SessionContext, invoiceId: string): Promise<InvoiceView> {
  const isCustomer = ctx.companyId !== null;
  if (!isCustomer) assertRead(ctx);
  const r = await prisma.invoice.findUnique({ where: { id: invoiceId }, include: { company: { select: { legalName: true, tradeName: true } }, order: { select: { code: true } }, items: { orderBy: { createdAt: "asc" } }, payments: { orderBy: { paidAt: "asc" } } } });
  if (!r) throw new AppError("NOT_FOUND", "La factura no existe.");
  if (isCustomer && r.companyId !== ctx.companyId) throw new AppError("NOT_FOUND", "La factura no existe.");
  return {
    id: r.id, code: r.code, companyId: r.companyId, companyName: r.company.tradeName ?? r.company.legalName,
    orderCode: r.order?.code ?? null, status: r.status,
    issueDate: r.issueDate, dueDate: r.dueDate, currencyCode: r.currencyCode,
    subtotal: Number(r.subtotal), taxTotal: Number(r.taxTotal), discountTotal: Number(r.discountTotal),
    extraCharges: Number(r.extraCharges), total: Number(r.total), paidTotal: Number(r.paidTotal), balance: Number(r.balance),
    items: r.items.map((i) => ({ description: i.description, skuSnapshot: i.skuSnapshot, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice), taxRatePct: Number(i.taxRatePct), lineTotal: Number(i.lineTotal) })),
    payments: r.payments.map((p) => ({ code: p.code, amount: Number(p.amount), status: p.status, method: p.method, paidAt: p.paidAt, reference: p.reference })),
  };
}

/** Emite la factura desde un pedido (totales del pedido; numeración anual RN-F01). */
export async function issueInvoiceFromOrder(ctx: SessionContext, orderId: string, opts?: { dueDate?: Date | null; notes?: string }): Promise<string> {
  if (!can(ctx.roles, "invoices.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite emitir facturas.");
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) throw new AppError("NOT_FOUND", "El pedido no existe.");
  if (!["CONFIRMED", "PROCESSING", "IN_LOGISTICS", "IN_TRANSIT", "DELIVERED"].includes(order.status)) {
    throw new AppError("BUSINESS_RULE", "Solo se factura un pedido confirmado o posterior.");
  }
  const existing = await prisma.invoice.findFirst({ where: { orderId: order.id } });
  if (existing) throw new AppError("BUSINESS_RULE", `El pedido ya tiene la factura ${existing.code}.`);
  return prisma.$transaction(async (tx) => {
    const code = await nextInvoiceCode(tx);
    const invoice = await tx.invoice.create({
      data: {
        code, companyId: order.companyId, orderId: order.id, status: "ISSUED",
        issueDate: new Date(), dueDate: opts?.dueDate ?? new Date(Date.now() + 30 * 86400e3),
        currencyCode: order.currencyCode,
        subtotal: order.subtotal, taxTotal: order.taxTotal, discountTotal: order.discountTotal,
        extraCharges: order.extraChargesTotal, total: order.total,
        paidTotal: 0, balance: order.total,
        notes: opts?.notes ?? `Factura del pedido ${order.code}.`,
      },
    });
    await tx.invoiceItem.createMany({
      data: order.items.map((i) => ({
        invoiceId: invoice.id, description: i.nameSnapshot, skuSnapshot: i.skuSnapshot,
        quantity: i.quantity, unitPrice: i.unitPrice, taxRatePct: i.taxRatePct, lineTotal: i.lineTotal,
      })),
    });
    await writeAudit(ctx, {
      action: "finance.invoice_issued", entityType: "invoice", entityId: invoice.id, companyId: order.companyId,
      after: { code, orderId: order.id, total: Number(order.total), currency: order.currencyCode },
    });
    return code;
  });
}

export async function cancelInvoice(ctx: SessionContext, invoiceId: string, reason: string): Promise<void> {
  if (!can(ctx.roles, "invoices.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite anular facturas.");
  if (reason.trim().length < 5) throw new AppError("BUSINESS_RULE", "La anulación exige motivo (≥ 5 caracteres).");
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw new AppError("NOT_FOUND", "La factura no existe.");
  if (Number(invoice.paidTotal) > 0) throw new AppError("BUSINESS_RULE", "No se anula una factura con pagos registrados; emite nota de crédito (v1: registral).");
  await prisma.invoice.update({ where: { id: invoiceId }, data: { status: "CANCELLED", balance: 0, notes: `${invoice.notes ?? ""}\nAnulada: ${reason.trim()}` } });
  await writeAudit(ctx, {
    action: "finance.invoice_cancelled", entityType: "invoice", entityId: invoiceId,
    before: { status: invoice.status, balance: Number(invoice.balance) }, after: { status: "CANCELLED", reason: reason.trim() },
  });
}

/** Recalcula saldo/estado tras un pago CONFIRMADO (misma transacción que el pago). */
export async function recalcInvoiceAfterPayment(tx: Tx, invoiceId: string): Promise<{ total: number; paidTotal: number; balance: number; status: string }> {
  const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw new AppError("NOT_FOUND", "La factura no existe.");
  const confirmed = await tx.payment.aggregate({
    where: { invoiceId, status: "CONFIRMED" },
    _sum: { amount: true },
  });
  const total = Number(invoice.total);
  const paidTotal = Math.round(Number(confirmed._sum.amount ?? 0) * 100) / 100;
  const balance = Math.round((total - paidTotal) * 100) / 100;
  let status = "ISSUED";
  if (balance <= 0) status = "PAID";
  else if (paidTotal > 0) status = "PARTIALLY_PAID";
  else if (invoice.dueDate && invoice.dueDate < new Date()) status = "OVERDUE";
  await tx.invoice.update({ where: { id: invoiceId }, data: { paidTotal, balance, status: status as InvoiceStatus } });
  return { total, paidTotal, balance, status };
}
