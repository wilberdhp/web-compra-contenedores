import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/session";
import { formatDate, formatMoney } from "@/lib/money";
import { listInvoices } from "@/modules/finance/invoices";
import { listPayments } from "@/modules/finance/payments.service";
import { listExpenses } from "@/modules/finance/expenses";
import {
  cancelInvoiceAction, confirmPaymentAction, createExpenseAction,
  issueInvoiceAction, rejectPaymentAction,
} from "@/modules/finance/actions";
import { AdminAlerts } from "@/components/admin/alerts";
import type { ExpenseCategory } from "@prisma/client";

export const metadata: Metadata = { title: "Finanzas" };

const INVOICE_BADGE: Record<string, string> = {
  ISSUED: "badge-warn", PARTIALLY_PAID: "badge-warn", PAID: "badge-ok", OVERDUE: "badge-danger", CANCELLED: "badge-neutral",
};
const PAYMENT_BADGE: Record<string, string> = { PENDING: "badge-warn", CONFIRMED: "badge-ok", REJECTED: "badge-danger" };
const CATEGORIES: ExpenseCategory[] = ["OPERATIONAL", "TRANSPORT", "WAREHOUSING", "CUSTOMS", "OTHER"];

/** Finanzas (F9): facturación con saldo transaccional (RN-F01), pagos manuales parciales (RN-F02) aislados tras payments.service.ts (RN-F03) y gastos (RN-F04). */
export default async function AdminFinancePage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requirePermission("invoices.read");
  const [invoices, payments, expenses, facturableOrders, suppliers, shipments] = await Promise.all([
    listInvoices(ctx),
    listPayments(ctx, { status: "PENDING" }),
    listExpenses(ctx),
    prisma.order.findMany({ where: { status: { in: ["CONFIRMED", "PROCESSING", "IN_LOGISTICS", "IN_TRANSIT", "DELIVERED"] }, deletedAt: null }, orderBy: { createdAt: "desc" }, take: 20, include: { company: { select: { legalName: true, tradeName: true } } } }),
    prisma.supplier.findMany({ where: { status: "ACTIVE" }, select: { id: true, legalName: true }, orderBy: { legalName: "asc" } }),
    prisma.shipment.findMany({ select: { id: true, code: true }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  const totalInvoiced = invoices.filter((i) => i.status !== "CANCELLED").reduce((s, i) => s + i.total, 0);
  const totalPaid = invoices.reduce((s, i) => s + i.paidTotal, 0);
  const totalPending = invoices.filter((i) => !["PAID", "CANCELLED"].includes(i.status)).reduce((s, i) => s + i.balance, 0);
  const totalExpenses = expenses.reduce((s, e) => s + e.amount + e.taxAmount, 0);
  const expenseByCategory = CATEGORIES.map((c) => ({ c, total: expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amount, 0) }));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Finanzas</h1>
          <div className="breadcrumb">Numeración anual RN-F01 · saldos transaccionales con pagos parciales RN-F02 · sin pasarela v1, módulo aislado tras payments.service.ts (RN-F03)</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        <div className="kpi"><div className="lbl">🧾 Facturado (no anulado)</div><b className="num">{formatMoney(totalInvoiced, "USD")}</b></div>
        <div className="kpi"><div className="lbl">✅ Cobrado</div><b className="num">{formatMoney(totalPaid, "USD")}</b></div>
        <div className="kpi"><div className="lbl">⏳ Por cobrar</div><b className="num">{formatMoney(totalPending, "USD")}</b></div>
        <div className="kpi"><div className="lbl">💸 Gastos (+IVA)</div><b className="num">{formatMoney(totalExpenses, "USD")}</b></div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 max-lg:grid-cols-1 mt-5">
        <div className="panel">
          <b className="text-[15px]">Emitir factura desde pedido</b>
          <form action={issueInvoiceAction} className="mt-3 grid gap-2">
            <label className="grid gap-1 text-xs text-muted">Pedido
              <select name="orderId" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                {facturableOrders.length === 0 ? <option value="">— sin pedidos facturables —</option> : null}
                {facturableOrders.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.company.tradeName ?? o.company.legalName} · {formatMoney(Number(o.total), o.currencyCode)}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted">Vencimiento
              <input type="date" name="dueDate" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
            </label>
            <button className="btn btn-primary w-fit" type="submit" disabled={facturableOrders.length === 0}>Emitir factura</button>
          </form>
        </div>

        <div className="panel">
          <b className="text-[15px]">Registrar gasto (RN-F04)</b>
          <form action={createExpenseAction} className="mt-3 grid gap-2">
            <div className="grid gap-2 md:grid-cols-2 max-md:grid-cols-1">
              <label className="grid gap-1 text-xs text-muted">Categoría
                <select name="category" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">Fecha
                <input type="date" name="date" required className="rounded-sm border border-line px-2.5 py-2 text-sm" />
              </label>
              <label className="grid gap-1 text-xs text-muted">Descripción
                <input name="description" required placeholder="Flete marítimo BK-2026-0912" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
              </label>
              <label className="grid gap-1 text-xs text-muted">Monto / impuesto
                <span className="grid grid-cols-2 gap-1.5">
                  <input name="amount" type="number" step="0.01" min="0" required className="num rounded-sm border border-line px-2.5 py-2 text-sm" aria-label="monto" />
                  <input name="taxAmount" type="number" step="0.01" min="0" placeholder="impuesto" className="num rounded-sm border border-line px-2.5 py-2 text-sm" aria-label="impuesto" />
                </span>
              </label>
              <label className="grid gap-1 text-xs text-muted">Proveedor
                <select name="supplierId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  <option value="">—</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.legalName}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">Envío asociado
                <select name="shipmentId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                  <option value="">—</option>
                  {shipments.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-muted">Comprobante (opcional)
                <input type="file" name="receipt" accept="application/pdf,image/*" className="text-xs" />
              </label>
            </div>
            <button className="btn btn-ghost w-fit" type="submit">Registrar gasto</button>
          </form>
        </div>
      </div>

      <div className="panel mt-5">
        <b className="text-[15px]">Pagos pendientes de confirmación ({payments.length})</b>
        <div className="mt-3 grid gap-2">
          {payments.length === 0 ? <p className="text-sm text-muted">Sin pagos pendientes.</p> : null}
          {payments.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-line p-2.5">
              <b className="num text-sm">{p.code}</b>
              <span className={`badge ${PAYMENT_BADGE[p.status] ?? "badge-neutral"}`}>{p.status}</span>
              <span className="text-sm">{p.companyName} · factura <b className="num">{p.invoiceCode}</b></span>
              <span className="text-xs text-muted">{formatDate(p.paidAt)} · {p.method}{p.reference ? ` · ref ${p.reference}` : ""}{p.receiptDocumentId ? " · con comprobante" : ""}</span>
              <b className="num">{formatMoney(p.amount, p.currencyCode)}</b>
              <div className="flex gap-1.5">
                <form action={confirmPaymentAction}><input type="hidden" name="id" value={p.id} /><button className="btn btn-primary btn-sm" type="submit">Confirmar</button></form>
                <form action={rejectPaymentAction} className="flex gap-1"><input type="hidden" name="id" value={p.id} /><input name="reason" placeholder="motivo" className="rounded-sm border border-line px-2 py-1.5 text-sm" /><button className="btn btn-danger btn-sm" type="submit">Rechazar</button></form>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="panel mt-5">
        <b className="text-[15px]">Facturas ({invoices.length})</b>
        <div className="mt-3 grid gap-4">
          {invoices.length === 0 ? <p className="text-sm text-muted">Sin facturas emitidas.</p> : null}
          {invoices.map((inv) => (
            <div key={inv.id} className="rounded-sm border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="num">{inv.code}</b>
                <span className={`badge ${INVOICE_BADGE[inv.status] ?? "badge-neutral"}`}>{inv.status}</span>
                <span className="text-sm">{inv.companyName}{inv.orderCode ? ` · pedido ${inv.orderCode}` : ""}</span>
                <span className="text-xs num text-muted">emitida {formatDate(inv.issueDate)}{inv.dueDate ? ` · vence ${formatDate(inv.dueDate)}` : ""}</span>
                <span className="text-sm num">Total {formatMoney(inv.total, inv.currencyCode)} · Pagado <b className="text-ok">{formatMoney(inv.paidTotal, inv.currencyCode)}</b> · Saldo <b>{formatMoney(inv.balance, inv.currencyCode)}</b></span>
                {inv.status !== "CANCELLED" && Number(inv.paidTotal) === 0 ? (
                  <form action={cancelInvoiceAction} className="flex gap-1">
                    <input type="hidden" name="id" value={inv.id} />
                    <input name="reason" placeholder="motivo de anulación" className="rounded-sm border border-line px-2 py-1.5 text-sm" />
                    <button className="btn btn-danger btn-sm" type="submit">Anular</button>
                  </form>
                ) : null}
              </div>
              <div className="mt-1 text-xs text-muted num">{inv.items.map((i) => `${i.skuSnapshot ?? "—"} × ${i.quantity}`).join(" · ")}</div>
              {inv.payments.length > 0 ? (
                <div className="mt-1 text-xs text-muted">Pagos: {inv.payments.map((p) => `${p.code} ${p.status} ${p.amount}`).join(" · ")}</div>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <div className="panel mt-5">
        <b className="text-[15px]">Gastos ({expenses.length})</b>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {expenseByCategory.map(({ c, total }) => <span key={c} className="badge badge-neutral num">{c}: {formatMoney(total, "USD")}</span>)}
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm min-w-[680px]">
            <thead><tr className="text-left text-xs text-muted"><th className="pb-2">Código</th><th className="pb-2">Categoría</th><th className="pb-2">Descripción</th><th className="pb-2">Proveedor / Envío</th><th className="pb-2">Fecha</th><th className="pb-2">Monto</th><th className="pb-2">Impuesto</th></tr></thead>
            <tbody>
              {expenses.map((e) => (
                <tr key={e.id} className="border-t border-line">
                  <td className="py-1.5 num">{e.code}</td>
                  <td><span className="badge badge-neutral">{e.category}</span></td>
                  <td>{e.description}</td>
                  <td className="text-xs text-muted">{e.supplierName ?? "—"}{e.shipmentCode ? ` · ${e.shipmentCode}` : ""}</td>
                  <td className="text-xs num">{formatDate(e.date)}</td>
                  <td className="num">{formatMoney(e.amount, e.currencyCode)}</td>
                  <td className="num text-xs">{formatMoney(e.taxAmount, e.currencyCode)}</td>
                </tr>
              ))}
              {expenses.length === 0 ? <tr><td colSpan={7} className="py-3 text-sm text-muted">Sin gastos registrados.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
