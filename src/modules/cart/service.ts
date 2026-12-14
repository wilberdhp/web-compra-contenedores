import { prisma } from "@/lib/prisma";
import { getSessionContext, type SessionContext } from "@/lib/session";
import { resolveProductPrice } from "@/lib/price-visibility";
import { assertOwnUser } from "@/lib/company-access";
import type { Prisma, UnitType } from "@prisma/client";
import {
  computeCartTotals, meetsMinimum, requiredQuantityInUnit, unitLogistics, unitsPerPackMap,
  type CartTotals,
} from "./totals";

/**
 * Carrito mayorista persistente (RN-K01…K03).
 *  - Un carrito ACTIVE por usuario; sobrevive sesiones (vive en BD).
 *  - Todas las operaciones verifican propiedad por userId (anti-IDOR).
 *  - Cálculos y validaciones SIEMPRE en servidor: mínimos (RN-C04),
 *    disponibilidad, existencia y moneda (RN-K03); precio por RN-C06.
 */

export class CartError extends Error {}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** RN-K01: obtiene o crea el carrito ACTIVE del usuario. */
export async function getOrCreateActiveCart(userId: string) {
  return prisma.cart.upsert({
    where: { userId_status: { userId, status: "ACTIVE" } },
    update: {},
    create: { userId, status: "ACTIVE", currencyCode: "USD" },
  });
}

interface LineData {
  product: { id: string; name: string; sku: string; currencyCode: string; basePrice: unknown };
  unitType: UnitType;
  unitsPerPack: number;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  volumeM3: number;
  weightKg: number;
}

/** Calcula los datos de una línea (precio RN-C06, snapshots, logística) en servidor. */
async function buildLineData(
  ctx: SessionContext | null,
  product: {
    id: string; name: string; sku: string; currencyCode: string; basePrice: Prisma.Decimal;
    volumePerBulkM3: Prisma.Decimal; weightPerBulkKg: Prisma.Decimal; unitsPerBulk: number;
    units: Array<{ unitType: UnitType; unitsPerUnit: number; volumeM3: Prisma.Decimal; weightKg: Prisma.Decimal }>;
  },
  unitType: UnitType,
  quantity: number,
): Promise<LineData> {
  const units = unitsPerPackMap(product.units.map((u) => ({ unitType: u.unitType, unitsPerUnit: u.unitsPerUnit })));
  const unitsPerPack = units[unitType] ?? 1;
  const unitRow = product.units.find((u) => u.unitType === unitType);

  const baseQty = quantity * unitsPerPack;
  const resolved = await resolveProductPrice(product.id, product.basePrice, product.currencyCode, ctx, baseQty);
  // resolved.amount es el precio por unidad BASE en el tramo aplicable (RN-C06);
  // la unidad comercial elegida equivale a unitsPerPack unidades base.
  const unitPrice = round(resolved.amount * unitsPerPack, 4);
  const lineTotal = round(unitPrice * quantity, 2);
  const perUnit = unitLogistics(
    Number(unitRow?.volumeM3 ?? 0), Number(unitRow?.weightKg ?? 0), unitsPerPack,
    Number(product.volumePerBulkM3), Number(product.weightPerBulkKg), product.unitsPerBulk,
  );
  return {
    product: { id: product.id, name: product.name, sku: product.sku, currencyCode: product.currencyCode, basePrice: product.basePrice },
    unitType, unitsPerPack, quantity,
    unitPrice, lineTotal,
    volumeM3: round(perUnit.volumeM3 * quantity, 6),
    weightKg: round(perUnit.weightKg * quantity, 3),
  };
}

/** Valida RN-K03 (existencia, disponibilidad, mínimos RN-C04, moneda) antes de escribir. */
function validateProductRules(
  product: { deletedAt: Date | null; status: string; availableForOrder: boolean; currencyCode: string; minOrderQty: Prisma.Decimal; minOrderUnit: UnitType },
  line: { quantity: number; unitsPerPack: number },
  minOrderUnitUnitsPerPack: number,
  cartCurrency: string,
): string | null {
  if (product.deletedAt || product.status !== "ACTIVE") return "El producto ya no está disponible en el catálogo.";
  if (!product.availableForOrder) return "El producto no está disponible para pedir en este momento.";
  if (product.currencyCode !== cartCurrency) return `Moneda incompatible: el producto se vende en ${product.currencyCode} y el carrito está en ${cartCurrency}.`;
  if (!meetsMinimum(product.minOrderQty, minOrderUnitUnitsPerPack, line.quantity, line.unitsPerPack)) {
    const req = requiredQuantityInUnit(product.minOrderQty, minOrderUnitUnitsPerPack, line.unitsPerPack);
    return `No alcanza el mínimo de compra: se requieren ${req} unidad(es) de esta presentación (RN-C04).`;
  }
  return null;
}

/** Agrega o reemplaza una línea del carrito del usuario. */
export async function addLine(ctx: SessionContext, productId: string, unitType: UnitType, quantity: number): Promise<void> {
  const product = await prisma.product.findFirst({
    where: { id: productId, deletedAt: null },
    include: { units: { orderBy: { unitsPerUnit: "asc" } } },
  });
  if (!product) throw new CartError("El producto no existe o fue retirado del catálogo.");
  if (!product.units.some((u) => u.unitType === unitType)) unitType = "UNIT";

  const cart = await getOrCreateActiveCart(ctx.user.id);
  const units = unitsPerPackMap(product.units.map((u) => ({ unitType: u.unitType, unitsPerUnit: u.unitsPerUnit })));
  const minOrderUnitUnitsPerPack = units[product.minOrderUnit] ?? 1;
  const lineUnitsPerPack = units[unitType] ?? 1;
  const error = validateProductRules(product, { quantity, unitsPerPack: lineUnitsPerPack }, minOrderUnitUnitsPerPack, cart.currencyCode);
  if (error) throw new CartError(error);

  const data = await buildLineData(ctx, product, unitType, quantity);
  // compound-unique no admite variantId null → buscar primero (variante null = sin variante)
  const existing = await prisma.cartItem.findFirst({
    where: { cartId: cart.id, productId, variantId: null, unitType: data.unitType },
  });
  if (existing) {
    await prisma.cartItem.update({
      where: { id: existing.id },
      data: {
        quantity: data.quantity, unitsPerPack: data.unitsPerPack, unitPrice: data.unitPrice,
        lineTotal: data.lineTotal, volumeM3: data.volumeM3, weightKg: data.weightKg,
        nameSnapshot: data.product.name, skuSnapshot: data.product.sku,
      },
    });
  } else {
    await prisma.cartItem.create({
      data: {
        cartId: cart.id, productId, variantId: null,
        unitType: data.unitType, unitsPerPack: data.unitsPerPack, quantity: data.quantity,
        nameSnapshot: data.product.name, skuSnapshot: data.product.sku,
        unitPrice: data.unitPrice, lineTotal: data.lineTotal, volumeM3: data.volumeM3, weightKg: data.weightKg,
      },
    });
  }
}

/** Actualiza la cantidad de una línea (revalida mínimos y recalcula en servidor). */
export async function updateLine(ctx: SessionContext, itemId: string, quantity: number): Promise<void> {
  const item = await prisma.cartItem.findUnique({ where: { id: itemId }, include: { cart: true } });
  if (!item) throw new CartError("La línea del carrito ya no existe.");
  assertOwnUser(ctx, item.cart.userId);

  const product = await prisma.product.findFirst({
    where: { id: item.productId },
    include: { units: { orderBy: { unitsPerUnit: "asc" } } },
  });
  if (!product) throw new CartError("El producto ya no existe: elimina la línea.");
  const units = unitsPerPackMap(product.units.map((u) => ({ unitType: u.unitType, unitsPerUnit: u.unitsPerUnit })));
  const minOrderUnitUnitsPerPack = units[product.minOrderUnit] ?? 1;
  const error = validateProductRules(product, { quantity, unitsPerPack: item.unitsPerPack }, minOrderUnitUnitsPerPack, item.cart.currencyCode);
  if (error) throw new CartError(error);

  const data = await buildLineData(ctx, product, item.unitType, quantity);
  await prisma.cartItem.update({
    where: { id: itemId },
    data: {
      quantity: data.quantity, unitPrice: data.unitPrice, lineTotal: data.lineTotal,
      volumeM3: data.volumeM3, weightKg: data.weightKg,
    },
  });
}

export async function removeLine(ctx: SessionContext, itemId: string): Promise<void> {
  const item = await prisma.cartItem.findUnique({ where: { id: itemId }, include: { cart: true } });
  if (!item) throw new CartError("La línea ya no existe.");
  assertOwnUser(ctx, item.cart.userId);
  await prisma.cartItem.delete({ where: { id: itemId } });
}

export async function clearCart(ctx: SessionContext): Promise<void> {
  const cart = await prisma.cart.findUnique({ where: { userId_status: { userId: ctx.user.id, status: "ACTIVE" } } });
  if (!cart) return;
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
}

export interface CartLineView {
  id: string;
  productId: string;
  productSlug: string;
  name: string;
  sku: string;
  unitType: UnitType;
  unitsPerPack: number;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  volumeM3: number;
  weightKg: number;
  taxRatePct: number;
  available: boolean;
  meetsMinimum: boolean;
  minHint: string;
}

export interface CartView {
  id: string;
  currencyCode: string;
  lines: CartLineView[];
  totals: CartTotals;
  warnings: string[];
}

/** Vista completa del carrito con avisos recalculados en servidor (RN-K02/K03). */
export async function getCartView(ctx: SessionContext): Promise<CartView> {
  const cart = await getOrCreateActiveCart(ctx.user.id);
  const items = await prisma.cartItem.findMany({
    where: { cartId: cart.id },
    orderBy: { createdAt: "asc" },
    include: {
      product: {
        select: {
          id: true, slug: true, taxRatePct: true, availableForOrder: true, status: true, deletedAt: true,
          minOrderQty: true, minOrderUnit: true, unitsPerBulk: true,
          units: { select: { unitType: true, unitsPerUnit: true } },
        },
      },
    },
  });

  const warnings: string[] = [];
  const lines: CartLineView[] = [];
  for (const it of items) {
    const p = it.product;
    const units = unitsPerPackMap(p.units.map((u) => ({ unitType: u.unitType, unitsPerUnit: u.unitsPerUnit })));
    const minPack = units[p.minOrderUnit] ?? 1;
    const okMin = meetsMinimum(p.minOrderQty, minPack, it.quantity, it.unitsPerPack);
    const available = !p.deletedAt && p.status === "ACTIVE" && p.availableForOrder;
    if (!okMin) warnings.push(`${it.nameSnapshot}: cantidad por debajo del mínimo de compra.`);
    if (!available) warnings.push(`${it.nameSnapshot}: ya no está disponible para pedir.`);
    lines.push({
      id: it.id, productId: p.id, productSlug: p.slug, name: it.nameSnapshot, sku: it.skuSnapshot,
      unitType: it.unitType, unitsPerPack: it.unitsPerPack, quantity: Number(it.quantity),
      unitPrice: Number(it.unitPrice), lineTotal: Number(it.lineTotal),
      volumeM3: Number(it.volumeM3), weightKg: Number(it.weightKg),
      taxRatePct: Number(p.taxRatePct), available, meetsMinimum: okMin,
      minHint: `${requiredQuantityInUnit(p.minOrderQty, minPack, it.unitsPerPack)} × ${it.unitType}`,
    });
  }

  return {
    id: cart.id,
    currencyCode: cart.currencyCode,
    lines,
    totals: computeCartTotals(lines.map((l) => ({
      quantity: l.quantity, unitPrice: l.unitPrice, lineTotal: l.lineTotal,
      volumeM3: l.volumeM3, weightKg: l.weightKg, taxRatePct: l.taxRatePct,
    }))),
    warnings,
  };
}

/** Conteo rápido para KPI del dashboard. */
export async function countCartItems(userId: string): Promise<number> {
  const cart = await prisma.cart.findUnique({ where: { userId_status: { userId, status: "ACTIVE" } } });
  if (!cart) return 0;
  return prisma.cartItem.aggregate({ where: { cartId: cart.id }, _sum: { quantity: true } }).then((r) => Number(r._sum.quantity ?? 0));
}
