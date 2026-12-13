import Link from "next/link";
import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Catálogo mayorista" };

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;

  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <h1 className="text-2xl font-bold">Catálogo mayorista</h1>
      <p className="mt-1 text-muted">
        Precios por unidad y por bulto · volúmenes normalizados a m³ · mínimos de compra validados.
      </p>
      {q ? (
        <p className="mt-4 rounded-sm bg-primary-soft px-3 py-2 text-sm">
          Búsqueda: <b>{q}</b> — la búsqueda indexada se activa con la Fase 3.
        </p>
      ) : null}

      <div className="mt-8 grid grid-cols-[250px_1fr] gap-6 max-[960px]:grid-cols-1">
        <aside className="panel h-fit text-sm text-muted" aria-label="Filtros (próximamente)">
          <b className="text-ink">Filtros avanzados</b>
          <p className="mt-2">
            Categoría, marca, proveedor, precio, disponibilidad y características — se implementan en la
            <b> Fase 3 (Catálogo comercial)</b> sobre los índices definidos en docs/DATABASE.md §5.
          </p>
        </aside>
        <div>
          <EmptyState
            icon="🏷️"
            title="El catálogo se activa en la Fase 3"
            text="Productos, unidades comerciales (unidad/caja/bulto), imágenes y listas de precios llegarán con el módulo de catálogo. Consulta docs/DEVELOPMENT_ROADMAP.md."
            cta={
              <Link href="/contacto" className="btn btn-primary btn-sm">
                Mientras tanto, solicitar cotización
              </Link>
            }
          />
        </div>
      </div>
    </main>
  );
}
