import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

/**
 * Consultas del catálogo público (RF-03…RF-07). Filtros combinables con índices:
 * búsqueda FTS (índices GIN de la migración 0002), categoría/marca/proveedor por
 * FK indexada, rango de precio sobre `basePrice` (índice propio).
 * Los precios se resuelven SOLO en servidor (RN-C06/C08) — esta capa no los calcula.
 */
export const PAGE_SIZE = 12;

export type SortKey = "relevance" | "name" | "price-asc" | "price-desc" | "newest";

export interface CatalogQuery {
  q?: string;
  categorySlug?: string;
  brandSlug?: string;
  supplierCode?: string;
  availabilityOnly?: boolean;
  priceMin?: number;
  priceMax?: number;
  sort?: SortKey;
  page?: number;
}

export interface CatalogListItem {
  id: string;
  sku: string;
  name: string;
  slug: string;
  basePrice: Prisma.Decimal;
  currencyCode: string;
  unitsPerBulk: number;
  volumePerBulkM3: Prisma.Decimal;
  minOrderQty: Prisma.Decimal;
  minOrderUnit: string;
  supplierLeadTimeDays: number | null;
  category: { name: string; slug: string } | null;
  brand: { name: string; slug: string } | null;
  primaryImageKey: string | null;
}

/** IDs de la categoría y sus descendientes (jerarquía de 2 niveles). */
export async function getCategorySubtreeIds(slug: string): Promise<string[]> {
  const root = await prisma.category.findFirst({ where: { slug, deletedAt: null } });
  if (!root) return [];
  const children = await prisma.category.findMany({ where: { parentId: root.id, deletedAt: null }, select: { id: true } });
  return [root.id, ...children.map((c) => c.id)];
}

function buildWhere(query: CatalogQuery): Prisma.ProductWhereInput {
  const where: Prisma.ProductWhereInput = { status: "ACTIVE", deletedAt: null };
  const clauses: Prisma.ProductWhereInput[] = [];

  if (query.q) {
    // FTS con respaldo por contains (ambos apoyados en índices GIN/nombre)
    clauses.push({
      OR: [
        { name: { search: query.q } },
        { sku: { search: query.q } },
        { description: { search: query.q } },
        { name: { contains: query.q, mode: "insensitive" } },
        { sku: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }
  if (query.brandSlug) clauses.push({ brand: { slug: query.brandSlug } });
  if (query.supplierCode) clauses.push({ supplier: { code: query.supplierCode } });
  if (query.availabilityOnly) clauses.push({ availableForOrder: true });
  const price: Prisma.DecimalFilter = {};
  if (query.priceMin !== undefined) price.gte = query.priceMin;
  if (query.priceMax !== undefined) price.lte = query.priceMax;
  if (price.gte !== undefined || price.lte !== undefined) clauses.push({ basePrice: price });

  if (clauses.length > 0) where.AND = clauses;
  return where;
}

export async function listCatalogProducts(
  query: CatalogQuery,
): Promise<{ items: CatalogListItem[]; total: number; page: number; pages: number }> {
  let where = buildWhere(query);
  const catSlug = query.categorySlug;
  if (catSlug) {
    const ids = await getCategorySubtreeIds(catSlug);
    const existing = Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : [];
    where = { ...where, AND: [...existing, { categoryId: { in: ids } }] };
  }

  const orderBy: Prisma.ProductOrderByWithRelationInput =
    query.sort === "price-asc"
      ? { basePrice: "asc" }
      : query.sort === "price-desc"
        ? { basePrice: "desc" }
        : query.sort === "newest"
          ? { createdAt: "desc" }
          : { name: "asc" };

  const page = Math.max(1, query.page ?? 1);
  const [total, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      orderBy,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, sku: true, name: true, slug: true, basePrice: true, currencyCode: true,
        unitsPerBulk: true, volumePerBulkM3: true, minOrderQty: true, minOrderUnit: true,
        supplierLeadTimeDays: true,
        category: { select: { name: true, slug: true } },
        brand: { select: { name: true, slug: true } },
        images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { storageKey: true } },
      },
    }),
  ]);

  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    items: products.map((p) => ({
      id: p.id, sku: p.sku, name: p.name, slug: p.slug,
      basePrice: p.basePrice, currencyCode: p.currencyCode,
      unitsPerBulk: p.unitsPerBulk, volumePerBulkM3: p.volumePerBulkM3,
      minOrderQty: p.minOrderQty, minOrderUnit: p.minOrderUnit,
      supplierLeadTimeDays: p.supplierLeadTimeDays,
      category: p.category, brand: p.brand,
      primaryImageKey: p.images[0]?.storageKey ?? null,
    })),
  };
}

export async function getProductDetail(slug: string) {
  const product = await prisma.product.findFirst({
    where: { slug, deletedAt: null, status: "ACTIVE" },
    include: {
      category: { select: { id: true, name: true, slug: true, parent: { select: { name: true, slug: true } } } },
      brand: { select: { name: true, slug: true } },
      supplier: { select: { legalName: true, country: true, leadTimeDays: true } },
      images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
      units: { orderBy: { unitsPerUnit: "asc" } },
      features: { orderBy: { key: "asc" } },
      variants: { where: { isActive: true }, orderBy: { name: "asc" } },
    },
  });
  if (!product) return null;

  const stock = await prisma.stock.aggregate({ _sum: { quantityOnHand: true }, where: { productId: product.id } });
  return { product, stockTotal: Number(stock._sum.quantityOnHand ?? 0) };
}

export async function getCategoryBySlug(slug: string) {
  return prisma.category.findFirst({
    where: { slug, deletedAt: null, isActive: true },
    include: { children: { where: { deletedAt: null, isActive: true }, orderBy: { sortOrder: "asc" } } },
  });
}

export async function getBrandBySlug(slug: string) {
  return prisma.brand.findFirst({ where: { slug, isActive: true } });
}

/** Árbol de categorías activo (navegación y filtro). */
export async function getCategoriesTree() {
  const roots = await prisma.category.findMany({
    where: { parentId: null, deletedAt: null, isActive: true },
    orderBy: { sortOrder: "asc" },
    include: { children: { where: { deletedAt: null, isActive: true }, orderBy: { sortOrder: "asc" } } },
  });
  return roots;
}

export async function getBrandsActive() {
  return prisma.brand.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { name: true, slug: true } });
}

/** Disponibilidad estimada (RN-C07): lead time del proveedor, nunca stock por almacén. */
export function estimatedLeadTime(own: number | null, supplier: number | null | undefined): number | null {
  if (own !== null) return own;
  if (supplier !== null && supplier !== undefined) return supplier;
  return null;
}
