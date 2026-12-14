import { describe, expect, test } from "vitest";
import { applyMovementToBalance } from "../src/modules/inventory/service";

/**
 * RN-I01/I02: matemática pura de saldos del libro mayor.
 * La única ruta para modificar Stock pasa por recordStockMovement, que usa
 * esta función con bloqueo de fila dentro de una transacción.
 */

const base = { type: "OUT" as const, quantity: 5, referenceType: "MANUAL" as const, hasReason: false };
const stock = (onHand: number, reserved = 0, damaged = 0) => ({ onHand, reserved, damaged });

describe("inventario — applyMovementToBalance (RN-I01/I02)", () => {
  test("IN aumenta el saldo en mano", () => {
    const r = applyMovementToBalance(stock(10), { ...base, type: "IN", quantity: 8 });
    expect(r.onHand).toBe(18);
    expect(r.damaged).toBe(0);
  });

  test("ADJUSTMENT también aumenta el saldo (corrección positiva)", () => {
    const r = applyMovementToBalance(stock(10), { ...base, type: "ADJUSTMENT", referenceType: "ADJUSTMENT", hasReason: true });
    expect(r.onHand).toBe(15);
  });

  test("OUT descuenta y respeta lo reservado (disponible = onHand - reserved)", () => {
    expect(applyMovementToBalance(stock(10, 3), base).onHand).toBe(5);
  });

  test("OUT que agotaría el disponible lanza error (saldo nunca negativo)", () => {
    expect(() => applyMovementToBalance(stock(10, 3), { ...base, quantity: 8 })).toThrow();
  });

  test("OUT por ajuste con motivo puede dejar saldo negativo (RN-I02: salvo ajuste motivado)", () => {
    const r = applyMovementToBalance(stock(5), { ...base, quantity: 10, referenceType: "ADJUSTMENT", hasReason: true });
    expect(r.onHand).toBe(-5);
  });

  test("OUT por ajuste SIN motivo no puede dejar saldo negativo", () => {
    expect(() => applyMovementToBalance(stock(5), { ...base, quantity: 10, referenceType: "ADJUSTMENT", hasReason: false })).toThrow();
  });

  test("DAMAGE mueve unidades de onHand a dañado y exige saldo", () => {
    const r = applyMovementToBalance(stock(10, 0, 2), { ...base, type: "DAMAGE", quantity: 4 });
    expect(r.onHand).toBe(6);
    expect(r.damaged).toBe(6);
    expect(() => applyMovementToBalance(stock(3), { ...base, type: "DAMAGE", quantity: 4 })).toThrow();
  });

  test("TRANSFER descuenta del almacén origen (el destino se suma aparte)", () => {
    const r = applyMovementToBalance(stock(12), { ...base, type: "TRANSFER", quantity: 5 });
    expect(r.onHand).toBe(7);
    expect(() => applyMovementToBalance(stock(4, 2), { ...base, type: "TRANSFER", quantity: 3 })).toThrow();
  });
});
