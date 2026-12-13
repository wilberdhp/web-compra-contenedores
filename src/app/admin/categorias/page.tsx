import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { deleteCategory, upsertCategory } from "@/modules/catalog/actions/structure";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Categorías" };

export default async function AdminCategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const categories = await prisma.category.findMany({
    where: { deletedAt: null },
    orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }],
    include: { parent: { select: { name: true } }, _count: { select: { products: true } } },
  });
  const roots = categories.filter((c) => !c.parentId);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Categorías</h1>
          <div className="breadcrumb">Jerarquía de 2 niveles — navegable en el catálogo público</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <form action={upsertCategory} className="panel mb-5 grid gap-3 md:grid-cols-3">
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" required placeholder="Electrodomésticos" /></div>
        <div className="field">
          <label htmlFor="parentId">Categoría padre</label>
          <select id="parentId" name="parentId">
            <option value="">— Raíz —</option>
            {roots.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="sortOrder">Orden</label><input id="sortOrder" name="sortOrder" type="number" min="0" defaultValue="0" /></div>
        <div className="field md:col-span-2"><label htmlFor="description">Descripción</label><input id="description" name="description" placeholder="Breve descripción (opcional)" /></div>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="isActive" defaultChecked /> Activa</label>
        <button className="btn btn-primary md:col-span-3" type="submit">Crear categoría</button>
      </form>

      <div className="panel">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-muted">
              <th className="pb-2">Nombre</th><th className="pb-2">Padre</th><th className="pb-2 text-right">Productos</th>
              <th className="pb-2 text-right">Orden</th><th className="pb-2">Activa</th><th className="pb-2"></th>
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => (
              <tr key={c.id} className="border-t border-line">
                <td className="py-2">
                  {c.parentId ? <span className="text-muted">— </span> : null}
                  <b>{c.name}</b> <span className="text-xs text-muted">/{c.slug}</span>
                </td>
                <td className="py-2 text-muted">{c.parent?.name ?? "—"}</td>
                <td className="py-2 text-right num">{c._count.products}</td>
                <td className="py-2 text-right num">{c.sortOrder}</td>
                <td className="py-2">{c.isActive ? "✓" : "—"}</td>
                <td className="py-2 text-right">
                  <form action={deleteCategory}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className="btn btn-danger btn-sm" type="submit">Eliminar</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
