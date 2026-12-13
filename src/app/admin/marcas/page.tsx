import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { deleteBrand, upsertBrand } from "@/modules/catalog/actions/structure";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Marcas" };

export default async function AdminBrandsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const brands = await prisma.brand.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { products: true } } },
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Marcas</h1>
          <div className="breadcrumb">{brands.length} marcas — página pública /catalogo/marca/&lt;slug&gt;</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <form action={upsertBrand} className="panel mb-5 grid gap-3 md:grid-cols-3">
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" required placeholder="Marca" /></div>
        <div className="field md:col-span-2"><label htmlFor="description">Descripción</label><input id="description" name="description" /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isActive" defaultChecked /> Activa</label>
        <button className="btn btn-primary md:col-span-3" type="submit">Crear marca</button>
      </form>

      <div className="panel">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-muted">
              <th className="pb-2">Nombre</th><th className="pb-2 text-right">Productos</th><th className="pb-2">Activa</th><th className="pb-2"></th>
            </tr>
          </thead>
          <tbody>
            {brands.map((b) => (
              <tr key={b.id} className="border-t border-line">
                <td className="py-2"><b>{b.name}</b> <span className="text-xs text-muted">/{b.slug}</span></td>
                <td className="py-2 text-right num">{b._count.products}</td>
                <td className="py-2">{b.isActive ? "✓" : "—"}</td>
                <td className="py-2 text-right">
                  <form action={deleteBrand}>
                    <input type="hidden" name="id" value={b.id} />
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
