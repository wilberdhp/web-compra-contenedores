import { describe, expect, it } from "vitest";
import { recalcInvoiceAfterPayment } from "@/modules/finance/invoices";

/**
 * F10 — matemática del saldo de factura (RN-F01/F02) con transacción falsa:
 * PARTIALLY_PAID / PAID / OVERDUE y redondeo a centavos, sin BD real.
 */

type Rec = Record<string, unknown>;

function fakeTx(invoice: Rec, confirmedSum: number) {
  const updates: Array<Rec> = [];
  const tx = {
    invoice: {
      findUnique: async ({ where: { id } }: { where: { id: string } }) =>
        id === invoice.id ? { ...invoice, dueDate: invoice.dueDate ? new Date(invoice.dueDate as string) : null } : null,
      update: async ({ data }: { data: Rec }) => {
        updates.push(data);
        return data;
      },
    },
    payment: {
      aggregate: async () => ({ _sum: { amount: confirmedSum } }),
    },
  };
  return { tx: tx as unknown as Parameters<typeof recalcInvoiceAfterPayment>[0], updates };
}

describe("recalcInvoiceAfterPayment (RN-F01: saldo transaccional)", () => {
  const base = { id: "inv-1", total: 100, dueDate: "2099-01-01" };

  it("pago parcial → PARTIALLY_PAID con saldo exacto", async () => {
    const { tx, updates } = fakeTx({ ...base }, 40);
    const r = await recalcInvoiceAfterPayment(tx, "inv-1");
    expect(r).toEqual({ total: 100, paidTotal: 40, balance: 60, status: "PARTIALLY_PAID" });
    expect(updates[0]).toMatchObject({ paidTotal: 40, balance: 60, status: "PARTIALLY_PAID" });
  });

  it("pago total (con redondeo de centavos) → PAID y saldo 0", async () => {
    const { tx, updates } = fakeTx({ ...base }, 100.004); // 100.004 → 100 por redondeo a centavos
    const r = await recalcInvoiceAfterPayment(tx, "inv-1");
    expect(r.balance).toBe(0);
    expect(r.status).toBe("PAID");
    expect(updates[0]).toMatchObject({ paidTotal: 100, balance: 0, status: "PAID" });
  });

  it("sin pagos y vencida → OVERDUE", async () => {
    const { tx } = fakeTx({ id: "inv-2", total: 50, dueDate: "2020-01-01" }, 0);
    const r = await recalcInvoiceAfterPayment(tx, "inv-2");
    expect(r.status).toBe("OVERDUE");
    expect(r.balance).toBe(50);
  });

  it("sin pagos y vigente → ISSUED", async () => {
    const { tx } = fakeTx({ ...base }, 0);
    const r = await recalcInvoiceAfterPayment(tx, "inv-1");
    expect(r.status).toBe("ISSUED");
  });

  it("saldo nunca negativo por debajo de cero registra PAID (la validación anti-exceso vive en el confirm)", async () => {
    const { tx } = fakeTx({ ...base }, 110);
    const r = await recalcInvoiceAfterPayment(tx, "inv-1");
    expect(r.status).toBe("PAID");
    expect(r.balance).toBe(-10);
  });

  it("factura inexistente → NOT_FOUND", async () => {
    const { tx } = fakeTx({ ...base }, 0);
    await expect(recalcInvoiceAfterPayment(tx, "otra")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
