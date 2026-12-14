import { prisma } from "@/lib/prisma";
import type { SessionContext } from "@/lib/session";
import { assertOwnUser } from "@/lib/company-access";
import type { UnitType } from "@prisma/client";
import { resolveLine, CommercialLineError, revalidateSnapshotLine } from "@/modules/catalog/commercial-line";
import {
  computeCartTotals, meetsMinimum, requiredQuantityInUnit, unitsPerPackMap,
  type CartTotals,
} from "./totals";

/**
 * Carrito mayorista persistente (RN-K01…K03).
 *  - Un carrito ACTIVE por usuario; sobrevive sesiones (vive en BD).
 *  - Todas las operaciones verifican propiedad por userId (anti-IDOR).
 *  - Cálculos y validaciones SIEMPRE en servidor (módulo comercial compartido
 *    con contenedores y conversiones: src/modules/catalog/commercial-line.ts).
 */

export class CartError extends Error {}

/** RN-K01: obtiene o crea el carrito ACTIVE del usuario. */
export async function getOrCreateActiveCart(userId: string) {
  return prisma.cart.upsert({
    where: { userId_status: { userId, status: "ACTIVE" } },
    update: {},
    create: { userId, status: "ACTIVE", currencyCode: "USD" },
  });
}

/** Agrega o reemplaza una línea del carrito del usuario. */
export async function addLine(ctx: SessionContext, productId: string, unitType: UnitType, quantity: number): Promise<void> {
  const cart = await getOrCreateActiveCart(ctx.user.id);
  const line = await resolveLine(ctx, productId, unitType, quantity, cart.currencyCode).catch((e) => {
    throw new CartError((e as CommercialLineError).message);
  });
  const existing = await prisma.cartItem.findFirst({
    where: { cartId: cart.id, productId: line.productId, variantId: null, unitType: line.unitType },
  });
  const data = {
    quantity: line.quantity, unitsPerPack: line.unitsPerPack, unitPrice: line.unitPrice,
    lineTotal: line.lineTotal, volumeM3: line.volumeM3, weightKg: line.weightKg,
    nameSnapshot: line.name, skuSnapshot: line.sku,
  };
  if (existing) {
    await prisma.cartItem.update({ where: { id: existing.id }, data });
  } else {
    await prisma.cartItem.create({ data: { cartId: cart.id, productId: line.productId, variantId: null, unitType: line.unitType, ...data } });
  }
}

/** Actualiza la cantidad de una línea (revalida mínimos y recalcula en servidor). */
export async function updateLine(ctx: SessionContext, itemId: string, quantity: number): Promise<void> {
  const item = await prisma.cartItem.findUnique({ where: { id: itemId }, include: { cart: true } });
  if (!item) throw new CartError("La línea del carrito ya no existe.");
  assertOwnUser(ctx, item.cart.userId);
  const line = await resolveLine(ctx, item.productId, item.unitType, quantity, item.cart.currencyCode).catch((e) => {
    throw new CartError((e as CommercialLineError).message);
  });
  await prisma.cartItem.update({
    where: { id: itemId },
    data: { quantity: line.quantity, unitPrice: line.unitPrice, lineTotal: line.lineTotal, volumeM3: line.volumeM3, weightKg: line.weightKg },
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
  /** true si TODAS las líneas pueden convertirse (RN-K03). */
  convertible: boolean;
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
  const convertible = lines.length > 0 && lines.every((l) => l.available && l.meetsMinimum);

  return {
    id: cart.id,
    currencyCode: cart.currencyCode,
    lines,
    totals: computeCartTotals(lines.map((l) => ({
      quantity: l.quantity, unitPrice: l.unitPrice, lineTotal: l.lineTotal,
      volumeM3: l.volumeM3, weightKg: l.weightKg, taxRatePct: l.taxRatePct,
    }))),
    warnings,
    convertible,
  };
}

/** Revalidación completa de las líneas del carrito (para conversiones RN-K04). */
export async function validateCartForConversion(ctx: SessionContext): Promise<{ cartId: string; currencyCode: string; errors: string[] }> {
  const cart = await getOrCreateActiveCart(ctx.user.id);
  const items = await prisma.cartItem.findMany({ where: { cartId: cart.id }, orderBy: { createdAt: "asc" } });
  const errors: string[] = [];
  if (items.length === 0) errors.push("El carrito está vacío.");
  for (const it of items) {
    const err = await revalidateSnapshotLine(it.productId, Number(it.quantity), it.unitsPerPack, cart.currencyCode);
    if (err) errors.push(`${it.nameSnapshot}: ${err}`);
  }
  return { cartId: cart.id, currencyCode: cart.currencyCode, errors };
}

/** Conteo rápido para KPI del dashboard. */
export async function countCartItems(userId: string): Promise<number> {
  const cart = await prisma.cart.findUnique({ where: { userId_status: { userId, status: "ACTIVE" } } });
  if (!cart) return 0;
  return prisma.cartItem.aggregate({ where: { cartId: cart.id }, _sum: { quantity: true } }).then((r) => Number(r._sum.quantity ?? 0));
}
