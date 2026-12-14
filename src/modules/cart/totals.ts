import type { Prisma, UnitType } from "@prisma/client";

/**
 * RN-K02 Cálculos en servidor: subtotal = Σ líneas; impuestos por taxRatePct del
 * producto; volumen/peso normalizados a m³/kg. El cliente nunca envía importes.
 * Funciones puras → verificadas con pruebas unitarias.
 */

export interface CartLineInput {
  quantity: Prisma.Decimal | number;
  unitPrice: Prisma.Decimal | number;
  lineTotal: Prisma.Decimal | number;
  volumeM3: Prisma.Decimal | number;
  weightKg: Prisma.Decimal | number;
  taxRatePct?: Prisma.Decimal | number;
}

export interface CartTotals {
  subtotal: number;
  taxes: number;
  total: number;
  volumeM3: number;
  weightKg: number;
}

const num = (v: Prisma.Decimal | number | string | null | undefined): number => Number(v ?? 0);
const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export function computeCartTotals(lines: CartLineInput[]): CartTotals {
  let subtotal = 0;
  let taxes = 0;
  let volumeM3 = 0;
  let weightKg = 0;
  for (const l of lines) {
    const lineTotal = num(l.lineTotal);
    subtotal += lineTotal;
    taxes += lineTotal * (num(l.taxRatePct) / 100);
    volumeM3 += num(l.volumeM3);
    weightKg += num(l.weightKg);
  }
  return {
    subtotal: round(subtotal, 2),
    taxes: round(taxes, 2),
    total: round(subtotal + taxes, 2),
    volumeM3: round(volumeM3, 4),
    weightKg: round(weightKg, 3),
  };
}

/**
 * RN-C04 / RN-K03: mínimo de compra en unidades base.
 * La línea en una unidad comercial se normaliza a unidades base
 * (qty × unitsPerPack) y se compara contra el mínimo del producto
 * expresado en su minOrderUnit (minQty × unitsPerPack del mínimo).
 */
export function meetsMinimum(
  minOrderQty: Prisma.Decimal | number,
  minOrderUnitUnitsPerPack: number,
  lineQuantity: Prisma.Decimal | number,
  lineUnitsPerPack: number,
): boolean {
  const lineBaseUnits = num(lineQuantity) * lineUnitsPerPack;
  const minBaseUnits = num(minOrderQty) * Math.max(1, minOrderUnitUnitsPerPack);
  return lineBaseUnits + 1e-9 >= minBaseUnits;
}

/** Mínimo requerido expresado en la unidad comercial elegida (para mensajes de UI). */
export function requiredQuantityInUnit(
  minOrderQty: Prisma.Decimal | number,
  minOrderUnitUnitsPerPack: number,
  lineUnitsPerPack: number,
): number {
  const base = num(minOrderQty) * Math.max(1, minOrderUnitUnitsPerPack);
  return Math.max(1, Math.ceil(base / Math.max(1, lineUnitsPerPack)));
}

/** Volumen/peso por unidad comercial: usa la fila de ProductUnit; si no tiene,
 * deriva proporcionalmente del bulto del producto. */
export function unitLogistics(
  unitVolumeM3: number,
  unitWeightKg: number,
  unitsPerPack: number,
  productVolumePerBulkM3: number,
  productWeightPerBulkKg: number,
  productUnitsPerBulk: number,
): { volumeM3: number; weightKg: number } {
  if (unitVolumeM3 > 0 || unitWeightKg > 0) {
    return { volumeM3: unitVolumeM3, weightKg: unitWeightKg };
  }
  const ratio = productUnitsPerBulk > 0 ? unitsPerPack / productUnitsPerBulk : 0;
  return { volumeM3: round(productVolumePerBulkM3 * ratio, 6), weightKg: round(productWeightPerBulkKg * ratio, 3) };
}

/** Mapa de unidad comercial → equivalencia en unidades base. */
export function unitsPerPackMap(units: Array<{ unitType: UnitType; unitsPerUnit: number }>): Record<string, number> {
  const map: Record<string, number> = { UNIT: 1, BOX: 1, PACKAGE: 1, BULK: 1 };
  for (const u of units) map[u.unitType] = Math.max(1, u.unitsPerUnit);
  return map;
}
