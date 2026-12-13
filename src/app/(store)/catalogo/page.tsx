import Link from "next/link";
import type { Metadata } from "next";
import { getSessionContext } from "@/lib/session";
import { canSeePrices, resolveProductPrice } from "@/lib/price-visibility";
import {
  getBrandsActive, getCategoriesTree, listCatalogProducts, type CatalogQuery, type SortKey,
} from "@/modules/catalog/queries";
import { ProductCard } from "@/components/product-card";
import { Pagination } from "@/components/pagination";

export const metadata: Metadata = { title: "Catálogo mayorista" };

interface PageParams {
  q?: string; categoria?: string; marca?: string; disp?: string;
  pmin?: string; pmax?: string; orden?: string; pagina?: string;
}

const SORT_OPTIONS: Array<[SortKey, string]> = [
  ["relevance", "Recomendado"],
  ["name", "Nombre A–Z"],
  ["price-asc", "Precio: menor a mayor"],
  ["price-desc", "Precio: mayor a menor"],
  ["newest", "Más recientes"],
];

export default async function CatalogPage({ searchParams }: { searchParams: Promise<PageParams> }) {
  const sp = await searchParams;
  const ctx = await getSessionContext();
  const canSee = await canSeePrices(ctx);

  const sort = (SORT_OPTIONS.find(([k]) => k === sp.orden)?.[0] ?? "relevance") as SortKey;
  const query: CatalogQuery = {
    q: sp.q?.trim() || undefined,
    categorySlug: sp.categoria || undefined,
    brandSlug: sp.marca || undefined,
    availabilityOnly: sp.disp === "1",
    priceMin: canSee && sp.pmin ? Number(sp.pmin) : undefined,
    priceMax: canSee && sp.pmax ? Number(sp.pmax) : undefined,
    sort: canSee && (sort === "price-asc" || sort === "price-desc") ? sort : sort === "relevance" ? undefined : sort,
    page: sp.pagina ? Math.max(1, Number(sp.pagina) || 1) : 1,
  };

  const [result, categories, brands] = await Promise.all([
    listCatalogProducts(query),
    getCategoriesTree(),
    getBrandsActive(),
  ]);

  // Precio resuelto en servidor para cada tarjeta (RN-C06, cantidad = 1 unidad base)
  const cards = await Promise.all(
    result.items.map(async (p) => ({
      product: p,
      price: canSee ? await resolveProductPrice(p.id, p.basePrice, p.currencyCode, ctx, 1) : null,
    })),
  );

  const filterParams: Record<string, string | undefined> = {
    q: sp.q, categoria: sp.categoria, marca: sp.marca, disp: sp.disp,
    pmin: canSee ? sp.pmin : undefined, pmax: canSee ? sp.pmax : undefined, orden: sp.orden,
  };

  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <h1 className="text-2xl font-bold">Catálogo mayorista</h1>
      <p className="mt-1 text-muted">
        {result.total} producto{result.total === 1 ? "" : "s"} disponible{result.total === 1 ? "" : "s"}
        {sp.q ? <> para «<b>{sp.q}</b>»</> : null} · precios por unidad y por bulto · mínimos de compra validados en servidor.
      </p>

      <div className="mt-8 grid gap-6 max-[900px]:grid-cols-1 md:grid-cols-[260px_1fr]">
        <aside className="h-fit">
          <form className="panel grid gap-3" action="/catalogo">
            <input type="hidden" name="q" value={sp.q ?? ""} />
            <label className="text-[12.5px] font-semibold text-muted" htmlFor="f-cat">Categoría</label>
            <select id="f-cat" name="categoria" defaultValue={sp.categoria ?? ""} className="rounded-sm border border-line px-2.5 py-2 text-sm">
              <option value="">Todas las categorías</option>
              {categories.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  <option value={c.slug}>{c.name}</option>
                  {c.children.map((ch) => (
                    <option key={ch.id} value={ch.slug}>— {ch.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>

            <label className="text-[12.5px] font-semibold text-muted" htmlFor="f-brand">Marca</label>
            <select id="f-brand" name="marca" defaultValue={sp.marca ?? ""} className="rounded-sm border border-line px-2.5 py-2 text-sm">
              <option value="">Todas las marcas</option>
              {brands.map((b) => (
                <option key={b.slug} value={b.slug}>{b.name}</option>
              ))}
            </select>

            {canSee ? (
              <>
                <label className="text-[12.5px] font-semibold text-muted">Rango de precio (por unidad base)</label>
                <div className="flex gap-2">
                  <input name="pmin" type="number" min="0" step="0.01" placeholder="mín" defaultValue={sp.pmin ?? ""} className="w-full rounded-sm border border-line px-2.5 py-2 text-sm" />
                  <input name="pmax" type="number" min="0" step="0.01" placeholder="máx" defaultValue={sp.pmax ?? ""} className="w-full rounded-sm border border-line px-2.5 py-2 text-sm" />
                </div>
              </>
            ) : (
              <p className="text-xs text-muted">
                El rango de precio se habilita cuando tu cuenta tiene acceso a precios (RN-C08).
              </p>
            )}

            <label className="text-[12.5px] font-semibold text-muted" htmlFor="f-sort">Orden</label>
            <select id="f-sort" name="orden" defaultValue={sp.orden ?? "relevance"} className="rounded-sm border border-line px-2.5 py-2 text-sm">
              {SORT_OPTIONS.filter(([k]) => canSee || (k !== "price-asc" && k !== "price-desc")).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="disp" value="1" defaultChecked={sp.disp === "1"} />
              Solo disponibles para pedir
            </label>

            <button className="btn btn-primary" type="submit">Aplicar filtros</button>
            <Link href="/catalogo" className="btn btn-ghost btn-sm">Limpiar</Link>
          </form>
        </aside>

        <div>
          {result.items.length === 0 ? (
            <div className="empty">
              <div className="ic" aria-hidden>🔎</div>
              <b className="text-ink">Sin resultados</b>
              <p className="mt-1 text-sm">Ajusta los filtros o prueba con otro término de búsqueda (nombre, SKU o marca).</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {cards.map(({ product, price }) => (
                <ProductCard key={product.id} product={product} price={price} />
              ))}
            </div>
          )}
          <Pagination basePath="/catalogo" params={filterParams} page={result.page} pages={result.pages} />
        </div>
      </div>
    </main>
  );
}
