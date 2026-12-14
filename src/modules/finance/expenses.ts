import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { writeAudit } from "@/modules/audit/service";
import type { SessionContext } from "@/lib/session";
import type { ExpenseCategory } from "@prisma/client";

/**
 * Gastos (RN-F04): categorías OPERATIONAL/TRANSPORT/WAREHOUSING/CUSTOMS/OTHER,
 * asociables a proveedor y envío, con comprobante (Document). Impuestos
 * parametrizables por país vía TaxRate; en v1 el impuesto se registra como
 * taxAmount explícito sin inventar normativa.
 */

export interface ExpenseView {
  id: string; code: string; category: ExpenseCategory; description: string;
  supplierName: string | null; shipmentCode: string | null; date: Date;
  amount: number; taxAmount: number; currencyCode: string; createdBy: string | null;
}

async function nextExpenseCode(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `GAST-${year}-`;
  const count = await prisma.expense.count({ where: { code: { startsWith: prefix } } });
  return `${prefix}${String(count + 1).padStart(3, "0")}`;
}

export async function listExpenses(ctx: SessionContext, filters?: { category?: ExpenseCategory; shipmentId?: string }): Promise<ExpenseView[]> {
  if (!can(ctx.roles, "expenses.read")) throw new AppError("FORBIDDEN", "Tu rol no permite ver gastos.");
  const rows = await prisma.expense.findMany({
    where: {
      ...(filters?.category ? { category: filters.category } : {}),
      ...(filters?.shipmentId ? { shipmentId: filters.shipmentId } : {}),
    },
    orderBy: { date: "desc" },
    take: 80,
    include: { supplier: { select: { legalName: true } }, shipment: { select: { code: true } }, createdBy: { select: { name: true } } },
  });
  return rows.map((r) => ({
    id: r.id, code: r.code, category: r.category, description: r.description,
    supplierName: r.supplier?.legalName ?? null, shipmentCode: r.shipment?.code ?? null,
    date: r.date, amount: Number(r.amount), taxAmount: Number(r.taxAmount), currencyCode: r.currencyCode,
    createdBy: r.createdBy?.name ?? null,
  }));
}

export async function createExpense(
  ctx: SessionContext,
  input: {
    category: ExpenseCategory; description: string; date: Date;
    amount: number; taxAmount?: number; currencyCode?: string;
    supplierId?: string | null; shipmentId?: string | null; documentId?: string | null;
  },
): Promise<string> {
  if (!can(ctx.roles, "expenses.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite registrar gastos.");
  if (input.amount <= 0) throw new AppError("BUSINESS_RULE", "El monto del gasto debe ser positivo.");
  if (!input.description || input.description.trim().length < 3) throw new AppError("BUSINESS_RULE", "Descripción del gasto requerida.");
  const code = await nextExpenseCode();
  const expense = await prisma.expense.create({
    data: {
      code, category: input.category, description: input.description.trim(), date: input.date,
      amount: Math.round(input.amount * 100) / 100, taxAmount: Math.round((input.taxAmount ?? 0) * 100) / 100,
      currencyCode: input.currencyCode ?? "USD",
      supplierId: input.supplierId ?? null, shipmentId: input.shipmentId ?? null, documentId: input.documentId ?? null,
      createdById: ctx.user.id,
    },
  });
  await writeAudit(ctx, {
    action: "finance.expense_created", entityType: "expense", entityId: expense.id,
    after: { code, category: input.category, amount: input.amount, taxAmount: input.taxAmount ?? 0, shipmentId: input.shipmentId ?? null, supplierId: input.supplierId ?? null },
  });
  return code;
}
