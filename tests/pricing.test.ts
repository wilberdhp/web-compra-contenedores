import { describe, expect, it } from "vitest";
import {
  isListValid, pickPriceList, resolveFromTiers, resolvePrice, unitEquivalent,
  type CandidatePriceList,
} from "@/lib/pricing";

/**
 * RN-C06 Resolución de precio (orden estricto):
 * CUSTOMER → GROUP → DEFAULT → basePrice; tramos por minQty; discountPct.
 */
const now = new Date("2026-06-01");

function list(id: string, type: CandidatePriceList["type"], tiers: Array<[number, number, number]>, currency = "USD"): CandidatePriceList {
  return {
    id, type, currencyCode: currency, name: `Lista ${id}`,
    prices: tiers.map(([minQty, price, discountPct]) => ({ minQty, price, discountPct })),
  };
}

describe("RN-C06 — resolución de precio", () => {
  it("prioriza CUSTOMER > GROUP > DEFAULT", () => {
    const picked = pickPriceList([
      list("L-default", "DEFAULT", [[1, 10, 0]]),
      list("L-group", "GROUP", [[1, 9, 0]]),
      list("L-customer", "CUSTOMER", [[1, 8, 0]]),
    ], now);
    expect(picked?.type).toBe("CUSTOMER");
  });

  it("ignora listas fuera de vigencia", () => {
    const expired = { ...list("L-expired", "DEFAULT", [[1, 5, 0]]), validFrom: new Date("2026-07-01") };
    expect(pickPriceList([expired], now)).toBeNull();
    expect(isListValid({ validFrom: new Date("2026-05-01"), validTo: new Date("2026-07-01") }, now)).toBe(true);
    expect(isListValid({ validFrom: new Date("2026-05-01"), validTo: new Date("2026-05-15") }, now)).toBe(false);
  });

  it("elige el mayor tramo aplicable (minQty ≤ cantidad)", () => {
    const tier = resolveFromTiers(
      [ { minQty: 1, price: 10, discountPct: 0 }, { minQty: 10, price: 10, discountPct: 2 }, { minQty: 50, price: 10, discountPct: 5 } ],
      12,
    );
    expect(tier).toEqual({ amount: 9.8, tierMinQty: 10 }); // 10 con 2% de descuento
  });

  it("sin tramo aplicable no devuelve precio", () => {
    const tier = resolveFromTiers([{ minQty: 10, price: 10, discountPct: 0 }], 5);
    expect(tier).toBeNull();
  });

  it("aplica discountPct sobre el precio del tramo", () => {
    const tier = resolveFromTiers([{ minQty: 1, price: 26.4, discountPct: 3 }], 1);
    expect(tier?.amount).toBeCloseTo(25.608, 4);
  });

  it("resuelve cadena completa: lista CUSTOMER con tramo, si no DEFAULT, si no base", () => {
    const customer = list("L1", "CUSTOMER", [[1, 9.8, 3]]);
    const fallback = resolvePrice([customer], 10, "USD", 1, now);
    expect(fallback.source).toBe("CUSTOMER_LIST");
    expect(fallback.amount).toBeCloseTo(9.506, 4);

    const base = resolvePrice([], 10, "USD", 1, now);
    expect(base).toMatchObject({ amount: 10, source: "BASE_PRICE", currencyCode: "USD", listName: null });
  });

  it("cuando la lista no tiene tramo para la cantidad, cae al precio base", () => {
    const groupOnlyHighQty = list("L2", "GROUP", [[100, 8, 0]]);
    const resolved = resolvePrice([groupOnlyHighQty], 10, "USD", 10, now);
    expect(resolved.source).toBe("BASE_PRICE");
    expect(resolved.amount).toBe(10);
  });

  it("equivalente unitario para mostrar 'desde'", () => {
    expect(unitEquivalent(118.8, 24)).toBeCloseTo(4.95, 4);
    expect(unitEquivalent(10, 0)).toBe(10);
  });
});
