"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission, requireSession, type SessionContext } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { cancelInvoice, issueInvoiceFromOrder } from "@/modules/finance/invoices";
import { confirmPayment, registerPayment, rejectPayment } from "@/modules/finance/payments.service";
import { createExpense } from "@/modules/finance/expenses";
import { saveUploadedDocument } from "@/modules/documents/service";
import type { DocumentAccess, DocumentType, ExpenseCategory } from "@prisma/client";

/** Server Actions de finanzas y centro documental (F9): permisos verificados en servidor + auditoría en el servicio. */

const FIN = "/admin/finanzas";
const DOC = "/admin/documentos";

function errBack(message: string, back = FIN): never {
  redirect(`${back}?err=${encodeURIComponent(message)}`);
}
function okBack(message: string, back = FIN): never {
  redirect(`${back}?ok=${encodeURIComponent(message)}`);
}

async function guard(permission: "invoices.manage" | "payments.register" | "payments.manage" | "expenses.manage" | "documents.manage", back = FIN): Promise<SessionContext> {
  try {
    return await requirePermission(permission);
  } catch {
    errBack("403 — No tienes permiso para esta acción.", back);
  }
}

function handle(e: unknown, back = FIN): void {
  if (e instanceof AppError) errBack(`${e.code} — ${e.message}`, back);
  throw e;
}

export async function issueInvoiceAction(formData: FormData): Promise<void> {
  const ctx = await guard("invoices.manage");
  const orderId = String(formData.get("orderId") ?? "");
  const dueDate = String(formData.get("dueDate") ?? "");
  if (!orderId) errBack("Elegí el pedido a facturar.");
  try {
    const code = await issueInvoiceFromOrder(ctx, orderId, { dueDate: dueDate ? new Date(dueDate) : null });
    revalidatePath(FIN);
    okBack(`Factura ${code} emitida (numeración anual RN-F01, saldo = total).`);
  } catch (e) {
    handle(e);
  }
}

export async function cancelInvoiceAction(formData: FormData): Promise<void> {
  const ctx = await guard("invoices.manage");
  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "");
  try {
    await cancelInvoice(ctx, id, reason);
    revalidatePath(FIN);
    okBack("Factura anulada (auditada).");
  } catch (e) {
    handle(e);
  }
}

const paymentSchema = z.object({
  invoiceId: z.string().min(1, "Elegí la factura."),
  amount: z.coerce.number().positive("Importe positivo."),
  method: z.enum(["BANK_TRANSFER", "CASH", "CHECK", "OTHER"]),
  reference: z.string().trim().min(3, "Referencia de la transferencia requerida (RN-F02)."),
  notes: z.string().optional().or(z.literal("")),
  receipt: z.instanceof(File).optional(),
});

/** Registro de pago manual con comprobante opcional (RN-F02). Cliente (portal): solo sus facturas. */
export async function registerPaymentAction(formData: FormData): Promise<void> {
  const back = String(formData.get("back") ?? FIN);
  try {
    const ctx = await requireSession(back === FIN ? FIN : back);
    const parsed = paymentSchema.safeParse(Object.fromEntries(formData.entries()));
    if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.", back);
    const d = parsed.data;
    let receiptDocumentId: string | null = null;
    if (d.receipt && d.receipt.size > 0) {
      const stored = await saveUploadedDocument(ctx, {
        file: d.receipt, type: "PAYMENT_RECEIPT",
        name: `Comprobante pago ${d.reference}`,
        accessLevel: ctx.companyId ? "CUSTOMER" : "INTERNAL",
        companyId: ctx.companyId,
      });
      receiptDocumentId = stored.documentId;
    }
    const r = await registerPayment(ctx, {
      invoiceId: d.invoiceId, amount: d.amount, method: d.method,
      reference: d.reference, notes: d.notes || null, receiptDocumentId,
    });
    revalidatePath(FIN);
    revalidatePath("/portal/facturas");
    okBack(`Pago ${r.code} registrado en PENDING — queda pendiente de confirmación (RN-F02).`, back);
  } catch (e) {
    handle(e, back);
  }
}

export async function confirmPaymentAction(formData: FormData): Promise<void> {
  const ctx = await guard("payments.manage");
  const id = String(formData.get("id") ?? "");
  try {
    const r = await confirmPayment(ctx, id);
    revalidatePath(FIN);
    revalidatePath("/portal/facturas");
    okBack(`Pago ${r.code} confirmado — saldo de factura: ${r.balance} (${r.invoiceStatus}).`);
  } catch (e) {
    handle(e);
  }
}

export async function rejectPaymentAction(formData: FormData): Promise<void> {
  const ctx = await guard("payments.manage");
  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "");
  try {
    await rejectPayment(ctx, id, reason);
    revalidatePath(FIN);
    okBack("Pago rechazado (auditado, saldo intacto).");
  } catch (e) {
    handle(e);
  }
}

const expenseSchema = z.object({
  category: z.enum(["OPERATIONAL", "TRANSPORT", "WAREHOUSING", "CUSTOMS", "OTHER"]),
  description: z.string().trim().min(3, "Descripción requerida."),
  date: z.string().min(1, "Fecha requerida."),
  amount: z.coerce.number().positive("Monto positivo."),
  taxAmount: z.coerce.number().nonnegative().optional().or(z.literal("")),
  currencyCode: z.string().optional().or(z.literal("")),
  supplierId: z.string().optional().or(z.literal("")),
  shipmentId: z.string().optional().or(z.literal("")),
  receipt: z.instanceof(File).optional(),
});

export async function createExpenseAction(formData: FormData): Promise<void> {
  const ctx = await guard("expenses.manage");
  const parsed = expenseSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  const d = parsed.data;
  try {
    let documentId: string | null = null;
    if (d.receipt && d.receipt.size > 0) {
      const stored = await saveUploadedDocument(ctx, {
        file: d.receipt, type: "OTHER", name: `Comprobante gasto: ${d.description}`,
        accessLevel: "INTERNAL", shipmentId: d.shipmentId || null,
      });
      documentId = stored.documentId;
    }
    const code = await createExpense(ctx, {
      category: d.category as ExpenseCategory, description: d.description,
      date: new Date(d.date), amount: d.amount,
      taxAmount: d.taxAmount ? Number(d.taxAmount) : 0,
      currencyCode: d.currencyCode || "USD",
      supplierId: d.supplierId || null, shipmentId: d.shipmentId || null, documentId,
    });
    revalidatePath(FIN);
    okBack(`Gasto ${code} registrado.`);
  } catch (e) {
    handle(e);
  }
}

const documentSchema = z.object({
  type: z.enum(["QUOTATION", "INVOICE", "PAYMENT_RECEIPT", "PURCHASE_ORDER", "PACKING_LIST", "BILL_OF_LADING", "CERTIFICATE", "CUSTOMS_DOC", "OTHER"]),
  name: z.string().optional().or(z.literal("")),
  accessLevel: z.enum(["CUSTOMER", "INTERNAL"]),
  companyId: z.string().optional().or(z.literal("")),
  orderId: z.string().optional().or(z.literal("")),
  shipmentId: z.string().optional().or(z.literal("")),
  invoiceId: z.string().optional().or(z.literal("")),
  purchaseOrderId: z.string().optional().or(z.literal("")),
  file: z.instanceof(File),
});

/** Subida al centro documental (RN-D01/D03): metadatos en BD, binario en storage, acceso controlado. */
export async function uploadDocumentAction(formData: FormData): Promise<void> {
  const ctx = await guard("documents.manage", DOC);
  const parsed = documentSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.", DOC);
  const d = parsed.data;
  try {
    const stored = await saveUploadedDocument(ctx, {
      file: d.file, type: d.type as DocumentType, name: d.name || undefined,
      accessLevel: d.accessLevel as DocumentAccess,
      companyId: d.companyId || null, orderId: d.orderId || null,
      shipmentId: d.shipmentId || null, invoiceId: d.invoiceId || null,
      purchaseOrderId: d.purchaseOrderId || null,
    });
    revalidatePath(DOC);
    okBack(`Documento cargado (${stored.storageKey.slice(0, 18)}…) con acceso ${d.accessLevel}.`, DOC);
  } catch (e) {
    handle(e, DOC);
  }
}

/** Anulación lógica de documento (RN-D01: nunca se borra el binario de la historia). */
export async function softDeleteDocumentAction(formData: FormData): Promise<void> {
  await guard("documents.manage", DOC);
  const id = String(formData.get("id") ?? "");
  try {
    const doc = await prisma.document.findUnique({ where: { id } });
    if (!doc || doc.deletedAt) errBack("Documento inexistente.", DOC);
    await prisma.document.update({ where: { id }, data: { deletedAt: new Date() } });
    await prisma.$queryRawUnsafe(`UPDATE "DocumentVersion" SET "note" = COALESCE("note", '') WHERE "documentId" = $1`, id).catch(() => {});
    revalidatePath(DOC);
    okBack("Documento archivado (soft delete).", DOC);
  } catch (e) {
    handle(e, DOC);
  }
}
