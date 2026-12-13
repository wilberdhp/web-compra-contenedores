import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/money";
import { ProductForm } from "@/components/admin/product-form";
import { AdminAlerts } from "@/components/admin/alerts";
import {
  addProductFeature, addProductImage, addProductUnit, addProductVariant,
  removeProductFeature, removeProductImage, removeProductUnit, removeProductVariant,
} from "@/modules/catalog/actions/catalog-items";

export const metadata: Metadata = { title: "Editar producto" };

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
      units: { orderBy: { unitsPerUnit: "asc" } },
      features: { orderBy: { key: "asc" } },
      variants: { orderBy: { sku: "asc" } },
    },
  });
  if (!product) notFound();

  const [categories, brands, suppliers] = await Promise.all([
    prisma.category.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }],
      include: { parent: { select: { name: true } } },
    }),
    prisma.brand.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.supplier.findMany({ orderBy: { code: "asc" } }),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Editar producto</h1>
          <div className="breadcrumb">{product.sku} · <Link href={`/catalogo/${product.slug}`} className="text-primary">ver ficha pública ↗</Link></div>
        </div>
        <Link href="/admin/productos" className="btn btn-ghost btn-sm">← Volver</Link>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <ProductForm
        isNew={false}
        categories={categories.map((c) => ({ id: c.id, name: c.name, parentName: c.parent?.name ?? null }))}
        brands={brands.map((b) => ({ id: b.id, name: b.name }))}
        suppliers={suppliers.map((s) => ({ id: s.id, legalName: s.legalName, code: s.code }))}
        product={{
          id: product.id, sku: product.sku, name: product.name, slug: product.slug,
          description: product.description, categoryId: product.categoryId,
          brandId: product.brandId, supplierId: product.supplierId, status: product.status,
          currencyCode: product.currencyCode, basePrice: String(product.basePrice),
          unitsPerBulk: String(product.unitsPerBulk),
          bulkPrice: product.bulkPrice ? String(product.bulkPrice) : null,
          volumePerBulkM3: String(product.volumePerBulkM3), weightPerBulkKg: String(product.weightPerBulkKg),
          lengthCm: product.lengthCm ? String(product.lengthCm) : null,
          widthCm: product.widthCm ? String(product.widthCm) : null,
          heightCm: product.heightCm ? String(product.heightCm) : null,
          minOrderQty: String(product.minOrderQty), minOrderUnit: product.minOrderUnit,
          availableForOrder: product.availableForOrder, taxRatePct: String(product.taxRatePct),
          supplierLeadTimeDays: product.supplierLeadTimeDays ? String(product.supplierLeadTimeDays) : null,
        }}
      />

      {/* Unidades comerciales */}
      <section className="panel mt-6">
        <h2 className="mb-3 text-[15.5px] font-bold">Unidades comerciales y equivalencias</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-muted">
              <th className="pb-2">Tipo</th><th className="pb-2">Etiqueta</th><th className="pb-2 text-right">Equiv. (uds)</th>
              <th className="pb-2 text-right">Precio</th><th className="pb-2 text-right">Volumen m³</th>
              <th className="pb-2 text-right">Peso kg</th><th className="pb-2">Base</th><th className="pb-2"></th>
            </tr>
          </thead>
          <tbody>
            {product.units.map((u) => (
              <tr key={u.id} className="border-t border-line">
                <td className="py-2">{u.unitType}</td>
                <td className="py-2">{u.label}</td>
                <td className="py-2 text-right num">{u.unitsPerUnit}</td>
                <td className="py-2 text-right num">{formatMoney(u.price, product.currencyCode)}</td>
                <td className="py-2 text-right num">{String(u.volumeM3)}</td>
                <td className="py-2 text-right num">{String(u.weightKg)}</td>
                <td className="py-2">{u.isDefault ? "✓" : ""}</td>
                <td className="py-2 text-right">
                  <form action={removeProductUnit}>
                    <input type="hidden" name="productId" value={product.id} />
                    <input type="hidden" name="unitId" value={u.id} />
                    <button className="btn btn-danger btn-sm" type="submit">Quitar</button>
                  </form>
                </td>
              </tr>
            ))}
            {product.units.length === 0 ? <tr><td colSpan={8} className="py-3 text-center text-muted">Sin unidades definidas.</td></tr> : null}
          </tbody>
        </table>
        <form action={addProductUnit} className="mt-4 grid gap-2 md:grid-cols-4">
          <input type="hidden" name="productId" value={product.id} />
          <select name="unitType" className="rounded-sm border border-line px-2 py-1.5 text-sm">
            {["UNIT", "BOX", "PACKAGE", "BULK"].map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
          <input name="label" placeholder="Etiqueta (Bulto de 24)" required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <input name="unitsPerUnit" type="number" min="1" defaultValue="1" required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <input name="price" type="number" step="0.0001" min="0" placeholder="Precio" required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <input name="volumeM3" type="number" step="0.000001" min="0" placeholder="Volumen m³" className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <input name="weightKg" type="number" step="0.001" min="0" placeholder="Peso kg" className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isDefault" /> Predeterminada</label>
          <button className="btn btn-primary btn-sm" type="submit">Agregar unidad</button>
        </form>
      </section>

      {/* Imágenes */}
      <section className="panel mt-6">
        <h2 className="mb-3 text-[15.5px] font-bold">Imágenes (claves de almacenamiento S3/R2)</h2>
        <ul className="grid gap-1.5 text-sm">
          {product.images.map((img) => (
            <li key={img.id} className="flex items-center justify-between gap-3 border-b border-dashed border-line py-1.5">
              <span className="truncate">{img.storageKey} {img.isPrimary ? <span className="badge badge-ok ml-1">principal</span> : null}</span>
              <form action={removeProductImage}>
                <input type="hidden" name="productId" value={product.id} />
                <input type="hidden" name="imageId" value={img.id} />
                <button className="btn btn-danger btn-sm" type="submit">Quitar</button>
              </form>
            </li>
          ))}
          {product.images.length === 0 ? <li className="text-muted">Sin imágenes — la ficha muestra el visual de categoría.</li> : null}
        </ul>
        <form action={addProductImage} className="mt-4 grid gap-2 md:grid-cols-3">
          <input type="hidden" name="productId" value={product.id} />
          <input name="storageKey" placeholder="cat/pava-electrica-01.webp" required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <input name="alt" placeholder="Texto alternativo" className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPrimary" /> Principal</label>
          <button className="btn btn-primary btn-sm md:col-span-3" type="submit">Agregar imagen</button>
        </form>
      </section>

      {/* Características */}
      <section className="panel mt-6">
        <h2 className="mb-3 text-[15.5px] font-bold">Características (clave → valor)</h2>
        <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
          {product.features.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-3 border-b border-dashed border-line py-1.5">
              <span><b className="capitalize">{f.key}</b>: {f.value}</span>
              <form action={removeProductFeature}>
                <input type="hidden" name="productId" value={product.id} />
                <input type="hidden" name="featureId" value={f.id} />
                <button className="btn btn-danger btn-sm" type="submit">Quitar</button>
              </form>
            </li>
          ))}
          {product.features.length === 0 ? <li className="text-muted">Sin características.</li> : null}
        </ul>
        <form action={addProductFeature} className="mt-4 grid gap-2 md:grid-cols-3">
          <input type="hidden" name="productId" value={product.id} />
          <input name="key" placeholder="clave (potencia)" required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <input name="value" placeholder="valor (1500 W)" required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <button className="btn btn-primary btn-sm" type="submit">Agregar característica</button>
        </form>
      </section>

      {/* Variantes */}
      <section className="panel mt-6">
        <h2 className="mb-3 text-[15.5px] font-bold">Variantes</h2>
        <ul className="grid gap-1.5 text-sm">
          {product.variants.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-3 border-b border-dashed border-line py-1.5">
              <span><b>{v.name}</b> · SKU {v.sku} {v.priceDelta ? `· Δ ${formatMoney(v.priceDelta, product.currencyCode)}` : ""}</span>
              <form action={removeProductVariant}>
                <input type="hidden" name="productId" value={product.id} />
                <input type="hidden" name="variantId" value={v.id} />
                <button className="btn btn-danger btn-sm" type="submit">Quitar</button>
              </form>
            </li>
          ))}
          {product.variants.length === 0 ? <li className="text-muted">Sin variantes.</li> : null}
        </ul>
        <form action={addProductVariant} className="mt-4 grid gap-2 md:grid-cols-4">
          <input type="hidden" name="productId" value={product.id} />
          <input name="sku" placeholder="SKU variante" required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <input name="name" placeholder="Nombre (Rojo / Talla L)" required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <input name="attributes" placeholder='Atributos JSON {"color":"Rojo"}' className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <input name="priceDelta" type="number" step="0.0001" placeholder="Δ precio" className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <button className="btn btn-primary btn-sm md:col-span-4" type="submit">Agregar variante</button>
        </form>
      </section>
    </>
  );
}
