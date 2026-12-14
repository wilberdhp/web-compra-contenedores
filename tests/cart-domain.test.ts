import { describe, expect, it } from "vitest";
import { computeCartTotals, meetsMinimum, requiredQuantityInUnit, unitLogistics } from "@/modules/cart/totals";

/** RN-K02 (cálculos servidor) y RN-C04 (mínimos por unidad comercial). */
describe("RN-K02 — totales del carrito calculados en servidor", () => {
  it("subtotal, impuestos por taxRatePct del producto, volumen y peso", () => {
    const totals = computeCartTotals([
      { quantity: 10, unitPrice: 9.8, lineTotal: 98, volumeM3: 0.36, weightKg: 96, taxRatePct: 21 },
      { quantity: 2, unitPrice: 26.4, lineTotal: 52.8, volumeM3: 0.124, weightKg: 24.4, taxRatePct: 0 },
    ]);
    expect(totals.subtotal).toBe(150.8);
    expect(totals.taxes).toBe(20.58); // solo la línea con 21 %
    expect(totals.total).toBe(171.38);
    expect(totals.volumeM3).toBe(0.484);
    expect(totals.weightKg).toBe(120.4);
  });

  it("carrito vacío → ceros", () => {
    expect(computeCartTotals([])).toEqual({ subtotal: 0, taxes: 0, total: 0, volumeM3: 0, weightKg: 0 });
  });
});

describe("RN-C04 — mínimos de compra entre unidades comerciales", () => {
  it("mínimo 1 bulto de 24: 1 bulto cumple, 23 unidades no", () => {
    // minOrderQty=1 en BULK (×24 uds base); línea de 1 BULK (×24) y de 23 UNIT
    expect(meetsMinimum(1, 24, 1, 24)).toBe(true);
    expect(meetsMinimum(1, 24, 23, 1)).toBe(false);
  });

  it("mínimo expresado en la unidad elegida para mensajes de UI", () => {
    // mínimo 2 bultos (×24): en BULK requiere 2; en UNIT requiere 48
    expect(requiredQuantityInUnit(2, 24, 24)).toBe(2);
    expect(requiredQuantityInUnit(2, 24, 1)).toBe(48);
  });

  it("tolerancia numérica en cantidades decimales (granel)", () => {
    expect(meetsMinimum(0.3, 1, 0.3, 1)).toBe(true);
  });
});

describe("logística por unidad comercial", () => {
  it("usa la fila de ProductUnit cuando tiene volumen/peso", () => {
    const r = unitLogistics(0.036, 9.6, 12, 0.5, 40, 24);
    expect(r).toEqual({ volumeM3: 0.036, weightKg: 9.6 });
  });

  it("deriva proporcionalmente del bulto si la unidad no lo registra", () => {
    const r = unitLogistics(0, 0, 1, 0.48, 24, 24);
    expect(r.volumeM3).toBeCloseTo(0.02, 6);
    expect(r.weightKg).toBeCloseTo(1, 3);
  });
});
