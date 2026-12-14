import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { writeAudit } from "@/modules/audit/service";
import { recalcInvoiceAfterPayment } from "@/modules/finance/invoices";
import type { PaymentStatus, Prisma } from "@prisma/client";
import type { SessionContext } from "@/lib/session";

/**
 * Pagos manuales (RN-F02) aislados tras payments.service.ts (RN-F03): sin
 * pasarela en v1; transferencia/otros con comprobante, fecha, referencia y
 * usuario registrador. Pagos parciales permitidos; un pago PENDING puede
 * confirmarse o rechazarse; al confirmar se recalcula el saldo (transaccional
 * con bloqueo de fila para pagos concurrentes) y se notifica.
 */

export interface PaymentView {
  id: string; code: string; companyId: string; companyName: string; invoiceCode: string | null;
  amount: number; currencyCode: string; method: string; status: string;
  paidAt: Date; reference: string | null; notes: string | null; receiptDocumentId: string | null;
}

export interface PaymentRegisterInput {
  invoiceId: string;
  amount: number;
  method?: "BANK_TRANSFER" | "CASH" | "CHECK" | "OTHER";
  reference?: string | null;
  notes?: string | null;
  receiptDocumentId?: string | null;
}

async function nextPaymentCode(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `PAG-${year}-`;
  const count = await prisma.payment.count({ where: { code: { startsWith: prefix } } });
  return `${prefix}${String(count + 1).padStart(4, "0")}`;
}

export async function listPayments(ctx: SessionContext, filters?: { status?: string; invoiceId?: string }): Promise<PaymentView[]> {
  const isCustomer = ctx.companyId !== null;
  if (!isCustomer && !can(ctx.roles, "payments.read")) throw new AppError("FORBIDDEN", "Tu rol no permite ver pagos.");
  const where: Prisma.PaymentWhereInput = {};
  if (isCustomer && ctx.companyId) where.companyId = ctx.companyId;
  if (filters?.status) where.status = filters.status as PaymentStatus;
  if (filters?.invoiceId) where.invoiceId = filters.invoiceId;
  const rows = await prisma.payment.findMany({
    where,
    orderBy: { paidAt: "desc" },
    take: 80,
    include: { company: { select: { legalName: true, tradeName: true } }, invoice: { select: { code: true } } },
  });
  return rows.map((r) => ({
    id: r.id, code: r.code, companyId: r.companyId,
    companyName: r.company.tradeName ?? r.company.legalName,
    invoiceCode: r.invoice?.code ?? null,
    amount: Number(r.amount), currencyCode: r.currencyCode, method: r.method, status: r.status,
    paidAt: r.paidAt, reference: r.reference, notes: r.notes, receiptDocumentId: r.receiptDocumentId,
  }));
}

/** Registro de pago manual (RN-F02). Cliente: solo facturas de su empresa; interno: payments.register. */
export async function registerPayment(ctx: SessionContext, input: PaymentRegisterInput): Promise<{ code: string; id: string }> {
  const isCustomer = ctx.companyId !== null;
  if (!isCustomer && !can(ctx.roles, "payments.register")) {
    throw new AppError("FORBIDDEN", "Tu rol no permite registrar pagos.");
  }
  if (input.amount <= 0) throw new AppError("BUSINESS_RULE", "El importe del pago debe ser positivo.");
  const invoice = await prisma.invoice.findUnique({ where: { id: input.invoiceId } });
  if (!invoice) throw new AppError("NOT_FOUND", "La factura no existe.");
  if (isCustomer && invoice.companyId !== ctx.companyId) throw new AppError("NOT_FOUND", "La factura no existe.");
  if (["CANCELLED", "PAID"].includes(invoice.status)) {
    throw new AppError("BUSINESS_RULE", `La factura está ${invoice.status}: no admite pagos.`);
  }
  if (Number(invoice.balance) <= 0) throw new AppError("BUSINESS_RULE", "La factura no tiene saldo pendiente.");
  if (!input.reference || input.reference.trim().length < 3) {
    throw new AppError("BUSINESS_RULE", "El pago manual exige referencia de la transferencia/depósito (≥ 3 caracteres).");
  }
  const code = await nextPaymentCode();
  const payment = await prisma.payment.create({
    data: {
      code, companyId: invoice.companyId, invoiceId: invoice.id,
      amount: Math.round(input.amount * 100) / 100, currencyCode: invoice.currencyCode,
      method: input.method ?? "BANK_TRANSFER", status: "PENDING", paidAt: new Date(),
      reference: input.reference.trim(), notes: input.notes ?? null,
      receiptDocumentId: input.receiptDocumentId ?? null, registeredById: ctx.user.id,
    },
  });
  await writeAudit(ctx, {
    action: "finance.payment_registered", entityType: "payment", entityId: payment.id, companyId: invoice.companyId,
    after: { code, invoiceCode: invoice.code, amount: input.amount, method: input.method ?? "BANK_TRANSFER", reference: input.reference.trim(), status: "PENDING" },
  });
  return { code, id: payment.id };
}

/** Confirmación transaccional: bloqueo de fila en la factura → saldo exacto con pagos parciales concurrentes. */
export async function confirmPayment(ctx: SessionContext, paymentId: string): Promise<{ code: string; balance: number; invoiceStatus: string }> {
  if (!can(ctx.roles, "payments.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite confirmar pagos.");
  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new AppError("NOT_FOUND", "El pago no existe.");
    if (payment.status !== "PENDING") throw new AppError("BUSINESS_RULE", `El pago está ${payment.status}: solo un PENDING se confirma.`);
    if (!payment.invoiceId) throw new AppError("BUSINESS_RULE", "El pago no está asociado a ninguna factura.");
    // Bloqueo de fila de la factura (RN-F01/F02): evita carreras entre pagos parciales
    const locked = await tx.$queryRaw<Array<{ balance: string }>>`
      SELECT "balance" FROM "Invoice" WHERE "id" = ${payment.invoiceId} FOR UPDATE`;
    if (Number(locked[0]!.balance) < Number(payment.amount)) {
      throw new AppError("BUSINESS_RULE", "El saldo de la factura es menor que el importe del pago (¿otro pago se confirmó antes?).");
    }
    await tx.payment.update({ where: { id: paymentId }, data: { status: "CONFIRMED" } });
    const recalc = await recalcInvoiceAfterPayment(tx, payment.invoiceId);
    const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: payment.invoiceId }, select: { code: true, companyId: true } });
    await tx.notification.create({
      data: {
        companyId: invoice.companyId, type: "ORDER_UPDATED",
        title: `Pago ${payment.code} confirmado`,
        body: `Pago de ${Number(payment.amount)} ${payment.currencyCode} aplicado a la factura ${invoice.code}. Saldo restante: ${recalc.balance}.`,
        entityType: "invoice", entityId: payment.invoiceId,
      },
    });
    return { code: payment.code, balance: recalc.balance, invoiceStatus: recalc.status, invoiceId: payment.invoiceId, invoiceCode: invoice.code };
  });
  await writeAudit(ctx, {
    action: "finance.payment_confirmed", entityType: "payment", entityId: paymentId,
    after: { code: result.code, invoiceCode: result.invoiceCode, balanceAfter: result.balance, invoiceStatus: result.invoiceStatus },
  });
  return { code: result.code, balance: result.balance, invoiceStatus: result.invoiceStatus };
}

export async function rejectPayment(ctx: SessionContext, paymentId: string, reason: string): Promise<void> {
  if (!can(ctx.roles, "payments.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite rechazar pagos.");
  if (reason.trim().length < 5) throw new AppError("BUSINESS_RULE", "El rechazo exige motivo (≥ 5 caracteres).");
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw new AppError("NOT_FOUND", "El pago no existe.");
  if (payment.status !== "PENDING") throw new AppError("BUSINESS_RULE", `El pago está ${payment.status}: solo un PENDING se rechaza.`);
  await prisma.payment.update({ where: { id: paymentId }, data: { status: "REJECTED", notes: `${payment.notes ?? ""}\nRechazado: ${reason.trim()}` } });
  await writeAudit(ctx, {
    action: "finance.payment_rejected", entityType: "payment", entityId: paymentId,
    before: { status: "PENDING" }, after: { status: "REJECTED", reason: reason.trim(), code: payment.code },
  });
}
