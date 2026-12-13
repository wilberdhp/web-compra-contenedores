import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getSessionContext } from "@/lib/session";
import { canSeePrices, resolveProductPrice } from "@/lib/price-visibility";
import { getCategoryBySlug, listCatalogProducts } from "@/modules/catalog/queries";
import { ProductCard } from "@/components/product-card";
import { Pagination } from "@/components/pagination";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  return { title: category?.name ?? "Categoría" };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pagina?: string }>;
}) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const category = await getCategoryBySlug(slug);
  if (!category) notFound();

  const ctx = await getSessionContext();
  const canSee = await canSeePrices(ctx);
  const result = await listCatalogProducts({ categorySlug: category.slug, page: sp.pagina ? Number(sp.pagina) : 1 });
  const cards = await Promise.all(
    result.items.map(async (p) => ({
      product: p,
      price: canSee ? await resolveProductPrice(p.id, p.basePrice, p.currencyCode, ctx, 1) : null,
    })),
  );

  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <div className="breadcrumb">
        <Link href="/catalogo">Catálogo</Link>{category.parentId ? null : ""}
      </div>
      <h1 className="mt-2 text-2xl font-bold">{category.name}</h1>
      <p className="mt-1 text-muted">{category.description ?? `${result.total} productos en esta categoría.`}</p>

      {category.children.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {category.children.map((ch) => (
            <Link key={ch.id} href={`/catalogo/categoria/${ch.slug}`} className="btn btn-ghost btn-sm">{ch.name}</Link>
          ))}
        </div>
      ) : null}

      {result.items.length === 0 ? (
        <div className="empty mt-8">
          <b className="text-ink">Sin productos publicados</b>
          <p className="mt-1 text-sm">Los productos de esta categoría se publicarán próximamente.</p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map(({ product, price }) => (
            <ProductCard key={product.id} product={product} price={price} />
          ))}
        </div>
      )}
      <Pagination basePath={`/catalogo/categoria/${category.slug}`} params={{}} page={result.page} pages={result.pages} />
    </main>
  );
}
