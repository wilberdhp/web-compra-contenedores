import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { ProductForm } from "@/components/admin/product-form";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Nuevo producto" };

export default async function NewProductPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const [categories, brands, suppliers] = await Promise.all([
    prisma.category.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }],
      include: { parent: { select: { name: true } } },
    }),
    prisma.brand.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.supplier.findMany({ where: { status: "ACTIVE" }, orderBy: { code: "asc" } }),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Nuevo producto</h1>
          <div className="breadcrumb">Al crearlo se genera la unidad base «Unidad» (equiv. 1)</div>
        </div>
        <Link href="/admin/productos" className="btn btn-ghost btn-sm">← Volver</Link>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />
      <ProductForm
        isNew
        categories={categories.map((c) => ({ id: c.id, name: c.name, parentName: c.parent?.name ?? null }))}
        brands={brands.map((b) => ({ id: b.id, name: b.name }))}
        suppliers={suppliers.map((s) => ({ id: s.id, legalName: s.legalName, code: s.code }))}
      />
    </>
  );
}
