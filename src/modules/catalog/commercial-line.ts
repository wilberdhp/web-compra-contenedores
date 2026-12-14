import { prisma } from "@/lib/prisma";
import { getSessionContext, type SessionContext } from "@/lib/session";
import { resolveProductPrice } from "@/lib/price-visibility";
import { Prisma, type UnitType } from "@prisma/client";
import { meetsMinimum, requiredQuantityInUnit, unitLogistics, unitsPerPackMap } from "@/modules/cart/totals";

/**
 * Línea comercial compartida (carrito, contenedores comerciales y conversiones).
 * Resuelve precio por tramo RN-C06, equivalencias de unidad comercial,
 * mínimo RN-C04 y logística — SIEMPRE en servidor.
 */

export class CommercialLineError extends Error {}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export interface CommercialLine {
  productId: string;
  name: string;
  sku: string;
  currencyCode: string;
  unitType: UnitType;
  unitsPerPack: number;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  volumeM3: number;
  weightKg: number;
}

interface ProductForLine {
  id: string; name: string; sku: string; currencyCode: string; basePrice: Prisma.Decimal;
  status: string; availableForOrder: boolean; deletedAt: Date | null;
  minOrderQty: Prisma.Decimal; minOrderUnit: UnitType;
  volumePerBulkM3: unknown; weightPerBulkKg: unknown; unitsPerBulk: number;
  units: Array<{ unitType: UnitType; unitsPerUnit: number; volumeM3: unknown; weightKg: unknown }>;
}

const includeForLine = {
  units: { orderBy: { unitsPerUnit: "asc" as const } },
} as const;

/** Carga el producto activo con unidades (o null si no existe/retirado). */
export async function loadProductForLine(productId: string, withDeleted = false): Promise<ProductForLine | null> {
  return prisma.product.findFirst({
    where: { id: productId, ...(withDeleted ? {} : { deletedAt: null }) },
    include: includeForLine,
  });
}

/** RN-K03: existencia, disponibilidad, moneda y mínimo (RN-C04). */
export function validateLineRules(
  product: ProductForLine,
  quantity: number,
  lineUnitsPerPack: number,
  cartCurrency: string,
): string | null {
  if (product.deletedAt || product.status !== "ACTIVE") return "El producto ya no está disponible en el catálogo.";
  if (!product.availableForOrder) return "El producto no está disponible para pedir en este momento.";
  if (product.currencyCode !== cartCurrency) return `Moneda incompatible: el producto se vende en ${product.currencyCode} y la operación está en ${cartCurrency}.`;
  const units = unitsPerPackMap(product.units.map((u) => ({ unitType: u.unitType, unitsPerUnit: u.unitsPerUnit })));
  if (!meetsMinimum(product.minOrderQty, units[product.minOrderUnit] ?? 1, quantity, lineUnitsPerPack)) {
    const req = requiredQuantityInUnit(product.minOrderQty, units[product.minOrderUnit] ?? 1, lineUnitsPerPack);
    return `No alcanza el mínimo de compra: se requieren ${req} unidad(es) de esta presentación (RN-C04).`;
  }
  return null;
}

/** Resuelve y valida una línea comercial completa en servidor. */
export async function resolveLine(
  ctx: SessionContext | null,
  productId: string,
  unitType: UnitType,
  quantity: number,
  currencyCode: string,
): Promise<CommercialLine> {
  const product = await loadProductForLine(productId);
  if (!product) throw new CommercialLineError("El producto no existe o fue retirado del catálogo.");
  const units = unitsPerPackMap(product.units.map((u) => ({ unitType: u.unitType, unitsPerUnit: u.unitsPerUnit })));
  if (!product.units.some((u) => u.unitType === unitType)) unitType = "UNIT";
  const unitsPerPack = units[unitType] ?? 1;

  const error = validateLineRules(product, quantity, unitsPerPack, currencyCode);
  if (error) throw new CommercialLineError(error);

  const unitRow = product.units.find((u) => u.unitType === unitType);
  const baseQty = quantity * unitsPerPack;
  const resolved = await resolveProductPrice(product.id, product.basePrice, product.currencyCode, ctx, baseQty);
  // resolved.amount = precio por unidad BASE del tramo aplicable (RN-C06);
  // la unidad comercial elegida equivale a unitsPerPack unidades base.
  const unitPrice = round(resolved.amount * unitsPerPack, 4);
  const perUnit = unitLogistics(
    Number(unitRow?.volumeM3 ?? 0), Number(unitRow?.weightKg ?? 0), unitsPerPack,
    Number(product.volumePerBulkM3), Number(product.weightPerBulkKg), product.unitsPerBulk,
  );
  return {
    productId: product.id, name: product.name, sku: product.sku, currencyCode: product.currencyCode,
    unitType, unitsPerPack, quantity,
    unitPrice, lineTotal: round(unitPrice * quantity, 2),
    volumeM3: round(perUnit.volumeM3 * quantity, 6),
    weightKg: round(perUnit.weightKg * quantity, 3),
  };
}

/** Revalida una línea YA guardada (snapshot) antes de convertir: existencia, disponibilidad y mínimo. */
export async function revalidateSnapshotLine(
  productId: string | null,
  quantity: number,
  unitsPerPack: number,
  currencyCode: string,
): Promise<string | null> {
  if (!productId) return "Producto eliminado del catálogo: quita la línea para continuar.";
  const product = await prisma.product.findFirst({
    where: { id: productId },
    select: { deletedAt: true, status: true, availableForOrder: true, currencyCode: true, minOrderQty: true, minOrderUnit: true, units: { select: { unitType: true, unitsPerUnit: true } } },
  });
  if (!product) return "El producto ya no existe: elimina la línea para continuar.";
  return validateLineRules(product as unknown as ProductForLine, quantity, unitsPerPack, currencyCode);
}

/** Contexto de sesión desde un Server Action (helper para módulos sin "use server"). */
export async function currentCtx(): Promise<SessionContext | null> {
  return getSessionContext();
}
