import type { Metadata } from "next";
import { requireSession } from "@/lib/session";
import { formatDate, formatMoney } from "@/lib/money";
import { listInvoices } from "@/modules/finance/invoices";
import { registerPaymentAction } from "@/modules/finance/actions";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Facturas y pagos" };

const STATUS_BADGE: Record<string, string> = {
  ISSUED: "badge-warn", PARTIALLY_PAID: "badge-warn", PAID: "badge-ok", OVERDUE: "badge-danger", CANCELLED: "badge-neutral",
};

/** Portal cliente (RN-F01/F02): solo sus facturas; saldo exacto; registra pagos manuales parciales con comprobante que quedan PENDING hasta confirmación interna. */
export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/portal/facturas");
  const invoices = await listInvoices(ctx);
  const payable = invoices.filter((i) => !["PAID", "CANCELLED"].includes(i.status) && i.balance > 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Facturas y pagos</h1>
          <div className="breadcrumb">Saldo = total − pagos confirmados, recalculado transaccionalmente (RN-F01). Tus pagos quedan PENDING hasta que el equipo los confirme (RN-F02).</div>
        </div>
      </div>
      {sp.ok ? <div className="banner banner-ok mb-4">{sp.ok}</div> : null}
      {sp.err ? <div className="banner banner-danger mb-4">{sp.err}</div> : null}
      {invoices.length === 0 ? (
        <EmptyState icon="💳" title="Sin facturas" text="Las facturas aparecerán cuando se emitan para tus pedidos." />
      ) : null}
      <div className="grid gap-4">
        {invoices.map((inv) => (
          <div key={inv.id} className="panel">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b className="num">{inv.code}</b>
              <span className={`badge ${STATUS_BADGE[inv.status] ?? "badge-neutral"}`}>{inv.status}</span>
              {inv.orderCode ? <span className="text-sm text-muted">pedido <b className="num">{inv.orderCode}</b></span> : null}
              <span className="text-xs num text-muted">emitida {formatDate(inv.issueDate)}{inv.dueDate ? ` · vence ${formatDate(inv.dueDate)}` : ""}</span>
              <span className="text-sm num">Total <b>{formatMoney(inv.total, inv.currencyCode)}</b> · Pagado {formatMoney(inv.paidTotal, inv.currencyCode)} · <b>Saldo {formatMoney(inv.balance, inv.currencyCode)}</b></span>
            </div>
            <div className="mt-1 text-xs text-muted num">{inv.items.map((i) => `${i.skuSnapshot ?? "—"} × ${i.quantity}`).join(" · ")}</div>
            {inv.payments.length > 0 ? (
              <div className="mt-1 text-xs text-muted">Tus pagos: {inv.payments.map((p) => `${p.code} · ${p.status} · ${formatMoney(p.amount, inv.currencyCode)}${p.reference ? ` (ref ${p.reference})` : ""}`).join(" · ")}</div>
            ) : null}
            {inv.balance > 0 && inv.status !== "CANCELLED" ? (
              <form action={registerPaymentAction} className="mt-3 grid gap-1.5 rounded-sm border border-dashed border-line p-2.5 md:grid-cols-[1fr_110px_1fr_1fr_auto] max-md:grid-cols-1">
                <input type="hidden" name="invoiceId" value={inv.id} />
                <input type="hidden" name="back" value="/portal/facturas" />
                <label className="grid gap-0.5 text-xs text-muted">Método
                  <select name="method" className="rounded-sm border border-line px-2 py-1.5 text-sm">
                    <option value="BANK_TRANSFER">Transferencia bancaria</option>
                    <option value="CHECK">Cheque</option>
                    <option value="CASH">Efectivo</option>
                    <option value="OTHER">Otro</option>
                  </select>
                </label>
                <label className="grid gap-0.5 text-xs text-muted">Importe (≤ saldo)
                  <input name="amount" type="number" step="0.01" min="0.01" max={inv.balance} required defaultValue={inv.balance} className="num rounded-sm border border-line px-2 py-1.5 text-sm" />
                </label>
                <label className="grid gap-0.5 text-xs text-muted">Referencia de la transferencia
                  <input name="reference" required placeholder="Nº de operación" className="rounded-sm border border-line px-2 py-1.5 text-sm" />
                </label>
                <label className="grid gap-0.5 text-xs text-muted">Comprobante (opcional)
                  <input type="file" name="receipt" accept="application/pdf,image/*" className="text-xs" />
                </label>
                <button className="btn btn-primary btn-sm self-end" type="submit">Registrar pago</button>
              </form>
            ) : null}
          </div>
        ))}
        {payable.length === 0 && invoices.length > 0 ? <p className="text-sm text-muted">Todas tus facturas están al día. ✅</p> : null}
      </div>
    </>
  );
}
