import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getSessionContext } from "@/lib/session";
import { canSeePrices, resolveProductPrice } from "@/lib/price-visibility";
import { estimatedLeadTime, getProductDetail } from "@/modules/catalog/queries";
import { formatMoney, formatNumber } from "@/lib/money";
import { ProductThumb } from "@/components/product-card";
import { UnitsTable, type UnitRow } from "@/components/units-table";
import { addToCart } from "@/modules/cart/actions";

const UNIT_LABEL: Record<string, string> = { UNIT: "Unidad", BOX: "Caja", PACKAGE: "Paquete", BULK: "Bulto" };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getProductDetail(slug);
  return { title: detail?.product.name ?? "Producto" };
}

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const detail = await getProductDetail(slug);
  if (!detail) notFound();
  const { product, stockTotal } = detail;

  const ctx = await getSessionContext();
  const canSee = await canSeePrices(ctx);

  // Precio por unidad comercial resuelto en servidor para qty = equivalencia (RN-C06)
  const unitRows: UnitRow[] = await Promise.all(
    product.units.map(async (u) => {
      const resolved = canSee
        ? await resolveProductPrice(product.id, product.basePrice, product.currencyCode, ctx, u.unitsPerUnit)
        : null;
      return {
        id: u.id, unitType: u.unitType, label: u.label, unitsPerUnit: u.unitsPerUnit,
        price: String(u.price), volumeM3: String(u.volumeM3), weightKg: String(u.weightKg),
        isDefault: u.isDefault,
        // el monto resuelto es por unidad base → precio de la unidad comercial = × equivalencia
        resolved: resolved ? { amount: resolved.amount * u.unitsPerUnit, currencyCode: resolved.currencyCode } : null,
      };
    }),
  );

  const lead = estimatedLeadTime(product.supplierLeadTimeDays, product.supplier?.leadTimeDays);
  const minUnitLabel = product.minOrderUnit === "BULK" ? "bulto(s)" : product.minOrderUnit === "BOX" ? "caja(s)" : product.minOrderUnit === "PACKAGE" ? "paquete(s)" : "unidad(es)";

  return (
    <main className="mx-auto max-w-6xl px-5 py-8">
      <div className="breadcrumb">
        <Link href="/catalogo">Catálogo</Link>
        {product.category?.parent ? <> › <Link href={`/catalogo/categoria/${product.category.parent.slug}`}>{product.category.parent.name}</Link></> : null}
        {product.category ? <> › <Link href={`/catalogo/categoria/${product.category.slug}`}>{product.category.name}</Link></> : null}
        {" › "}{product.name}
      </div>

      <div className="mt-4 grid gap-6 md:grid-cols-[420px_1fr] max-[860px]:grid-cols-1">
        <div>
          {product.images.length > 0 ? (
            <img
              src={product.images[0]!.storageKey}
              alt={product.images[0]!.alt ?? product.name}
              className="h-80 w-full rounded border border-line object-cover"
            />
          ) : (
            <ProductThumb slug={product.category?.slug ?? null} className="h-80 w-full rounded border border-line" />
          )}
          {product.images.length > 1 ? (
            <div className="mt-2 flex gap-2">
              {product.images.slice(1, 5).map((img) => (
                <img key={img.id} src={img.storageKey} alt={img.alt ?? product.name} className="h-16 w-16 rounded border border-line object-cover" />
              ))}
            </div>
          ) : null}
        </div>

        <div>
          <div className="text-[13px] text-muted">
            {product.brand ? <Link href={`/catalogo/marca/${product.brand.slug}`} className="font-semibold text-primary">{product.brand.name}</Link> : "Sin marca"}
            {" · "}SKU {product.sku}
          </div>
          <h1 className="mt-1 text-2xl font-bold">{product.name}</h1>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {canSee ? (
              <b className="text-xl">{formatMoney(unitRows.find((r) => r.isDefault)?.resolved?.amount ?? Number(product.basePrice), product.currencyCode)}</b>
            ) : (
              <b className="text-xl text-muted">Precio a consultar</b>
            )}
            {canSee ? <span className="text-sm text-muted">/ unidad base · IVA {String(product.taxRatePct)}% no incluido</span> : null}
            {product.availableForOrder ? <span className="badge badge-ok">Disponible para pedir</span> : <span className="badge badge-danger">No disponible</span>}
          </div>

          <ul className="mt-4 grid gap-1.5 text-sm text-muted">
            <li>🧮 Mínimo de compra: <b className="text-ink">{String(product.minOrderQty)} {minUnitLabel}</b> ({product.unitsPerBulk} unid./bulto)</li>
            <li>🚚 Disponibilidad estimada: <b className="text-ink">{lead ? `~${lead} días` : "a confirmar"}</b> — estimación del proveedor, no es stock físico</li>
            <li>🏬 Stock físico (agregado): <b className="text-ink">{stockTotal > 0 ? `${formatNumber(stockTotal, 0)} unid.` : "bajo pedido"}</b></li>            <li>📐 Bulto: <b className="text-ink">{formatNumber(product.volumePerBulkM3, 4)} m³</b> · {formatNumber(product.weightPerBulkKg, 2)} kg</li>
          </ul>

          {product.description ? <p className="mt-4 text-sm leading-relaxed text-muted">{product.description}</p> : null}

          {product.availableForOrder ? (
            <form action={addToCart} className="panel mt-5 grid gap-3">
              <b className="text-[15px]">Agregar al carrito mayorista</b>
              <input type="hidden" name="productId" value={product.id} />
              <input type="hidden" name="back" value={`/catalogo/${product.slug}`} />
              <div className="flex flex-wrap gap-2">
                <select name="unitType" className="rounded-sm border border-line px-2.5 py-2 text-sm" defaultValue={product.units.find((u) => u.isDefault)?.unitType ?? "UNIT"}>
                  {product.units.map((u) => (
                    <option key={u.id} value={u.unitType}>{u.label || UNIT_LABEL[u.unitType]} · {u.unitsPerUnit} uds</option>
                  ))}
                </select>
                <input name="quantity" type="number" min="1" step="1" defaultValue={1} className="w-24 rounded-sm border border-line px-2.5 py-2 text-sm" aria-label="Cantidad" />
                <button className="btn btn-primary" type="submit">🛒 Agregar al carrito</button>
              </div>
              <p className="text-xs text-muted">
                Mínimo de compra: {String(product.minOrderQty)} {minUnitLabel} — validado en servidor (RN-C04).
                {ctx ? null : " Necesitas iniciar sesión para comprar."}
              </p>
            </form>
          ) : (
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link href="/contacto" className="btn btn-ghost">Solicitar cotización</Link>
            </div>
          )}
        </div>
      </div>

      <section className="panel mt-8">
        <h2 className="mb-3 text-[15.5px] font-bold">Unidades comerciales</h2>
        <UnitsTable rows={unitRows} canSee={canSee} />
        {!canSee ? (
          <p className="mt-3 text-xs text-muted">
            Los precios se muestran según tu cuenta (visibilidad configurada por la administración).
          </p>
        ) : null}
      </section>

      {product.features.length > 0 ? (
        <section className="panel mt-5">
          <h2 className="mb-3 text-[15.5px] font-bold">Características</h2>
          <dl className="grid gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2">
            {product.features.map((f) => (
              <div key={f.id} className="flex justify-between gap-4 border-b border-dashed border-line py-1.5">
                <dt className="text-muted capitalize">{f.key.replace(/_/g, " ")}</dt>
                <dd className="text-right font-medium">{f.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {product.variants.length > 0 ? (
        <section className="panel mt-5">
          <h2 className="mb-3 text-[15.5px] font-bold">Variantes</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {product.variants.map((v) => (
              <div key={v.id} className="rounded border border-line px-3 py-2.5 text-sm">
                <b>{v.name}</b>
                <div className="text-xs text-muted">SKU {v.sku}{Number(v.priceDelta) !== 0 ? ` · ${Number(v.priceDelta) > 0 ? "+" : ""}${formatMoney(v.priceDelta, product.currencyCode)}` : ""}</div>
                {v.attributes ? (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {Object.entries(v.attributes as Record<string, string>).map(([k, val]) => (
                      <span key={k} className="badge badge-neutral">{k}: {val}</span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
