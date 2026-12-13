import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import type { SessionContext } from "@/lib/session";
import { isInternalRole } from "@/lib/permissions";
import { resolvePrice, type ResolvedPrice } from "@/lib/pricing";

/**
 * RN-C08 Visibilidad de precios — Setting `catalog.price_visibility`:
 * PUBLIC | REGISTERED | APPROVED_ONLY (inicial). Cambiable desde
 * administración sin tocar código.
 */
export type PriceVisibility = "PUBLIC" | "REGISTERED" | "APPROVED_ONLY";

export async function getPriceVisibility(): Promise<PriceVisibility> {
  const setting = await prisma.setting.findUnique({ where: { key: "catalog.price_visibility" } });
  const value = (setting?.value as string | undefined) ?? "APPROVED_ONLY";
  return value === "PUBLIC" || value === "REGISTERED" || value === "APPROVED_ONLY" ? value : "APPROVED_ONLY";
}

export async function canSeePrices(ctx: SessionContext | null): Promise<boolean> {
  const visibility = await getPriceVisibility();
  if (visibility === "PUBLIC") return true;
  if (!ctx) return false;
  if (visibility === "REGISTERED") return true;
  // APPROVED_ONLY: empresa aprobada, o rol interno (ventas/admin ve siempre)
  const internal = ctx.roles.some((r) => isInternalRole(r));
  return internal || ctx.companyStatus === "APPROVED";
}

/**
 * Resuelve el precio unitario por unidad base de un producto para un contexto
 * (RN-C06). Consulta las listas candidatas: CUSTOMER/GROUP asignadas a la
 * empresa + DEFAULT vigente. Sin sesión/empresa → solo DEFAULT y base.
 */
export async function resolveProductPrice(
  productId: string,
  basePrice: unknown,
  productCurrency: string,
  ctx: SessionContext | null,
  qty = 1,
): Promise<ResolvedPrice> {
  const now = new Date();
  const where: Prisma.PriceListWhereInput = {
    isActive: true,
    prices: { some: { productId } },
    OR: [{ type: "DEFAULT" }],
  };
  if (ctx?.companyId) {
    where.OR?.push({
      type: { in: ["CUSTOMER", "GROUP"] },
      assignments: { some: { companyId: ctx.companyId } },
    });
  }

  const lists = await prisma.priceList.findMany({
    where,
    include: { prices: { where: { productId }, orderBy: { minQty: "asc" } } },
  });

  return resolvePrice(
    lists.map((l) => ({
      id: l.id,
      name: l.name,
      type: l.type,
      currencyCode: l.currencyCode,
      validFrom: l.validFrom,
      validTo: l.validTo,
      prices: l.prices.map((p) => ({ minQty: p.minQty, price: p.price, discountPct: p.discountPct })),
    })),
    typeof basePrice === "object" && basePrice !== null ? Number(basePrice) : Number(basePrice ?? 0),
    productCurrency,
    qty,
    now,
  );
}
