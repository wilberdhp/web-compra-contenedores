import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { getPriceVisibility } from "@/lib/price-visibility";
import { setPriceVisibility, upsertPriceList, deletePriceList } from "@/modules/catalog/actions/pricing";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Listas de precios" };

export default async function AdminPriceListsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const [lists, visibility] = await Promise.all([
    prisma.priceList.findMany({
      orderBy: { createdAt: "asc" },
      include: { _count: { select: { prices: true, assignments: true } } },
    }),
    getPriceVisibility(),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Listas de precios</h1>
          <div className="breadcrumb">Resolución RN-C06: CUSTOMER → GROUP → DEFAULT → precio base</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      {/* Visibilidad de precios (RN-C08) — sin tocar código */}
      <section className="panel mb-5">
        <h2 className="mb-1 text-[15.5px] font-bold">Visibilidad de precios en el catálogo</h2>
        <p className="mb-3 text-sm text-muted">
          Actual: <span className="badge badge-primary">{visibility}</span> — controla si el sitio muestra precios y el filtro de rango (RN-C08).
        </p>
        <form action={setPriceVisibility} className="flex flex-wrap items-end gap-3">
          <select name="priceVisibility" defaultValue={visibility} className="rounded-sm border border-line px-3 py-2 text-sm">
            <option value="PUBLIC">PUBLIC — todos los visitantes</option>
            <option value="REGISTERED">REGISTERED — usuarios con sesión</option>
            <option value="APPROVED_ONLY">APPROVED_ONLY — empresa aprobada (recomendado)</option>
          </select>
          <button className="btn btn-primary btn-sm" type="submit">Actualizar visibilidad</button>
        </form>
      </section>

      <form action={upsertPriceList} className="panel mb-5 grid gap-3 md:grid-cols-3">
        <div className="field"><label htmlFor="name">Nombre *</label><input id="name" name="name" required placeholder="Lista Mayorista 2026" /></div>
        <div className="field">
          <label htmlFor="type">Tipo</label>
          <select id="type" name="type"><option value="DEFAULT">DEFAULT</option><option value="GROUP">GROUP</option><option value="CUSTOMER">CUSTOMER</option></select>
        </div>
        <div className="field"><label htmlFor="currencyCode">Moneda</label><select id="currencyCode" name="currencyCode"><option>USD</option><option>EUR</option></select></div>
        <div className="field"><label htmlFor="validFrom">Vigente desde</label><input id="validFrom" name="validFrom" type="date" /></div>
        <div className="field"><label htmlFor="validTo">Vigente hasta</label><input id="validTo" name="validTo" type="date" /></div>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="isActive" defaultChecked /> Activa</label>
        <button className="btn btn-primary md:col-span-3" type="submit">Crear lista</button>
      </form>

      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-muted">
              <th className="pb-2">Nombre</th><th className="pb-2">Tipo</th><th className="pb-2">Moneda</th>
              <th className="pb-2">Vigencia</th><th className="pb-2 text-right">Tramos</th>
              <th className="pb-2 text-right">Empresas</th><th className="pb-2">Activa</th><th className="pb-2"></th>
            </tr>
          </thead>
          <tbody>
            {lists.map((l) => (
              <tr key={l.id} className="border-t border-line">
                <td className="py-2"><Link href={`/admin/precios/${l.id}`} className="font-semibold text-primary">{l.name}</Link></td>
                <td className="py-2"><span className="badge badge-primary">{l.type}</span></td>
                <td className="py-2 text-muted">{l.currencyCode}</td>
                <td className="py-2 text-muted text-xs">{l.validFrom ? new Date(l.validFrom).toISOString().slice(0, 10) : "—"} → {l.validTo ? new Date(l.validTo).toISOString().slice(0, 10) : "∞"}</td>
                <td className="py-2 text-right num">{l._count.prices}</td>
                <td className="py-2 text-right num">{l._count.assignments}</td>
                <td className="py-2">{l.isActive ? "✓" : "—"}</td>
                <td className="py-2 text-right">
                  <form action={deletePriceList}>
                    <input type="hidden" name="id" value={l.id} />
                    <button className="btn btn-danger btn-sm" type="submit">Eliminar</button>
                  </form>
                </td>
              </tr>
            ))}
            {lists.length === 0 ? <tr><td colSpan={8} className="py-3 text-center text-muted">Sin listas de precios.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
