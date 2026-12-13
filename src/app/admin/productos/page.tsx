import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/money";
import { deleteProduct } from "@/modules/catalog/actions/catalog-items";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Productos" };

const PAGE_SIZE = 15;
const STATUSES = ["DRAFT", "ACTIVE", "ARCHIVED", "DISCONTINUED"] as const;

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; estado?: string; pagina?: string; ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const where = {
    deletedAt: null,
    ...(sp.estado && STATUSES.includes(sp.estado as (typeof STATUSES)[number])
      ? { status: sp.estado as (typeof STATUSES)[number] }
      : {}),
    ...(sp.q
      ? { OR: [{ name: { contains: sp.q, mode: "insensitive" as const } }, { sku: { contains: sp.q, mode: "insensitive" as const } }] }
      : {}),
  };
  const page = Math.max(1, Number(sp.pagina) || 1);
  const [total, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { category: { select: { name: true } }, brand: { select: { name: true } } },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Productos</h1>
          <div className="breadcrumb">{total} productos · borrado lógico según RN-C09</div>
        </div>
        <Link href="/admin/productos/nuevo" className="btn btn-primary btn-sm">＋ Nuevo producto</Link>
      </div>

      <AdminAlerts ok={sp.ok} err={sp.err} />

      <form className="mb-4 flex flex-wrap gap-2" action="/admin/productos">
        <input name="q" placeholder="Buscar por nombre o SKU…" defaultValue={sp.q ?? ""} className="rounded-sm border border-line px-3 py-2 text-sm" />
        <select name="estado" defaultValue={sp.estado ?? ""} className="rounded-sm border border-line px-3 py-2 text-sm">
          <option value="">Todos los estados</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className="btn btn-ghost btn-sm" type="submit">Filtrar</button>
      </form>

      <div className="panel overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-muted">
              <th className="px-4 py-2.5">SKU / Producto</th>
              <th className="px-4 py-2.5">Categoría</th>
              <th className="px-4 py-2.5">Marca</th>
              <th className="px-4 py-2.5 text-right">Precio base</th>
              <th className="px-4 py-2.5">Estado</th>
              <th className="px-4 py-2.5 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className="border-t border-line">
                <td className="px-4 py-2.5">
                  <Link href={`/admin/productos/${p.id}`} className="font-semibold text-primary">{p.name}</Link>
                  <div className="text-xs text-muted">{p.sku}</div>
                </td>
                <td className="px-4 py-2.5 text-muted">{p.category.name}</td>
                <td className="px-4 py-2.5 text-muted">{p.brand?.name ?? "—"}</td>
                <td className="px-4 py-2.5 text-right num">{formatMoney(p.basePrice, p.currencyCode)}</td>
                <td className="px-4 py-2.5">
                  <span className={`badge ${p.status === "ACTIVE" ? "badge-ok" : p.status === "DRAFT" ? "badge-warn" : "badge-neutral"}`}>{p.status}</span>
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center justify-end gap-2">
                    <Link href={`/admin/productos/${p.id}`} className="btn btn-ghost btn-sm">Editar</Link>
                    <form action={deleteProduct}>
                      <input type="hidden" name="id" value={p.id} />
                      <button className="btn btn-danger btn-sm" type="submit">Eliminar</button>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
            {products.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-muted">Sin productos para el filtro actual.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {pages > 1 ? (
        <div className="mt-4 flex justify-center gap-2">
          {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
            <Link key={p} href={`/admin/productos?pagina=${p}${sp.q ? `&q=${sp.q}` : ""}${sp.estado ? `&estado=${sp.estado}` : ""}`} className={`btn btn-sm ${p === page ? "btn-primary" : "btn-ghost"}`}>{p}</Link>
          ))}
        </div>
      ) : null}
    </>
  );
}
