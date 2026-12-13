import type { Prisma } from "@prisma/client";

/**
 * RN-C06 Resolución de precio (orden estricto):
 *  1) lista CUSTOMER asignada a la empresa
 *  2) lista GROUP asignada
 *  3) lista DEFAULT vigente
 *  4) Product.basePrice
 * Dentro de la lista: primer tramo minQty ≤ cantidad (el mayor tramo que aplique);
 * se aplica discountPct si existe. SIEMPRE se ejecuta en servidor.
 *
 * Las funciones de esta capa son PURAS (testeables sin BD); la consulta de
 * candidatos vive en price.service.ts.
 */

export interface PriceTier {
  minQty: Prisma.Decimal | number;
  price: Prisma.Decimal | number;
  discountPct: Prisma.Decimal | number;
}

export type PriceListType = "DEFAULT" | "CUSTOMER" | "GROUP";

export interface CandidatePriceList {
  id: string;
  name: string;
  type: PriceListType;
  currencyCode: string;
  prices: PriceTier[];
}

export interface ResolvedPrice {
  amount: number;
  currencyCode: string;
  source: "CUSTOMER_LIST" | "GROUP_LIST" | "DEFAULT_LIST" | "BASE_PRICE";
  listName: string | null;
  /** tramo aplicado (minQty); null si cayó a precio base */
  tierMinQty: number | null;
}

const toNum = (v: Prisma.Decimal | number | string): number => Number(v);

/** ¿La lista está vigente según validFrom/validTo? */
export function isListValid(
  list: { validFrom?: Date | null; validTo?: Date | null },
  now = new Date(),
): boolean {
  if (list.validFrom && list.validFrom > now) return false;
  if (list.validTo && list.validTo < now) return false;
  return true;
}

/** Prioridad RN-C06: CUSTOMER > GROUP > DEFAULT. */
const typePriority: Record<PriceListType, number> = { CUSTOMER: 0, GROUP: 1, DEFAULT: 2 };

export function pickPriceList(
  candidates: Array<CandidatePriceList & { validFrom?: Date | null; validTo?: Date | null }>,
  now = new Date(),
): (CandidatePriceList & { validFrom?: Date | null; validTo?: Date | null }) | null {
  const valid = candidates.filter((l) => isListValid(l, now) && l.prices.length > 0);
  if (valid.length === 0) return null;
  return valid.sort((a, b) => typePriority[a.type] - typePriority[b.type])[0] ?? null;
}

/** Mayor tramo con minQty ≤ cantidad; aplica discountPct sobre el precio del tramo. */
export function resolveFromTiers(tiers: PriceTier[], qty: number): { amount: number; tierMinQty: number } | null {
  const applicable = tiers
    .map((t) => ({ minQty: toNum(t.minQty), price: toNum(t.price), discountPct: toNum(t.discountPct) }))
    .filter((t) => t.minQty <= qty)
    .sort((a, b) => b.minQty - a.minQty)[0];
  if (!applicable) return null;
  const amount = applicable.price * (1 - applicable.discountPct / 100);
  return { amount: Math.round(amount * 10000) / 10000, tierMinQty: applicable.minQty };
}

/**
 * Resolución completa RN-C06 para un producto+cantidad dado el contexto.
 * `candidates` son las listas ya filtradas por empresa/asignación/actividad.
 */
export function resolvePrice(
  candidates: Array<CandidatePriceList & { validFrom?: Date | null; validTo?: Date | null }>,
  basePrice: Prisma.Decimal | number,
  productCurrency: string,
  qty = 1,
  now = new Date(),
): ResolvedPrice {
  const list = pickPriceList(candidates, now);
  if (list) {
    const tier = resolveFromTiers(list.prices, qty);
    if (tier) {
      return {
        amount: tier.amount,
        currencyCode: list.currencyCode,
        source: `${list.type}_LIST` as ResolvedPrice["source"],
        listName: list.name,
        tierMinQty: tier.tierMinQty,
      };
    }
  }
  return {
    amount: toNum(basePrice),
    currencyCode: productCurrency,
    source: "BASE_PRICE",
    listName: null,
    tierMinQty: null,
  };
}

/** Precio unitario equivalente cuando el tramo aplica a una cantidad (para mostrar "desde"). */
export function unitEquivalent(amount: number, qty: number): number {
  if (qty <= 0) return amount;
  return Math.round((amount / qty) * 10000) / 10000;
}
