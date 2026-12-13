import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/money";
import { addPriceTier, assignPriceListCompany, removePriceTier, unassignPriceListCompany } from "@/modules/catalog/actions/pricing";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Editar lista de precios" };

export default async function EditPriceListPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const list = await prisma.priceList.findUnique({
    where: { id },
    include: {
      prices: {
        orderBy: [{ productId: "asc" }, { minQty: "asc" }],
        include: { product: { select: { sku: true, name: true, currencyCode: true } } },
      },
      assignments: { include: { company: { select: { tradeName: true, legalName: true } } } },
    },
  });
  if (!list) notFound();

  const [products, companies] = await Promise.all([
    prisma.product.findMany({ where: { deletedAt: null, status: "ACTIVE" }, orderBy: { sku: "asc" }, select: { id: true, sku: true, name: true } }),
    prisma.company.findMany({ where: { status: "APPROVED" }, orderBy: { tradeName: "asc" }, select: { id: true, tradeName: true, legalName: true } }),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Lista: {list.name}</h1>
          <div className="breadcrumb">
            <span className="badge badge-primary">{list.type}</span> · {list.currencyCode} ·{" "}
            {list.type === "DEFAULT" ? "aplica a todos salvo lista asignada" : "requiere asignación de empresas"}
          </div>
        </div>
        <Link href="/admin/precios" className="btn btn-ghost btn-sm">← Listas</Link>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      {/* Tramos */}
      <section className="panel">
        <h2 className="mb-3 text-[15.5px] font-bold">Tramos por producto (minQty ≤ cantidad)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-muted">
                <th className="pb-2">SKU</th><th className="pb-2">Producto</th><th className="pb-2 text-right">minQty</th>
                <th className="pb-2 text-right">Precio</th><th className="pb-2 text-right">Desc. %</th><th className="pb-2"></th>
              </tr>
            </thead>
            <tbody>
              {list.prices.map((t) => (
                <tr key={t.id} className="border-t border-line">
                  <td className="py-2 text-muted">{t.product.sku}</td>
                  <td className="py-2">{t.product.name}</td>
                  <td className="py-2 text-right num">{String(t.minQty)}</td>
                  <td className="py-2 text-right num">{formatMoney(t.price, list.currencyCode)}</td>
                  <td className="py-2 text-right num">{String(t.discountPct)}</td>
                  <td className="py-2 text-right">
                    <form action={removePriceTier}>
                      <input type="hidden" name="priceListId" value={list.id} />
                      <input type="hidden" name="tierId" value={t.id} />
                      <button className="btn btn-danger btn-sm" type="submit">Quitar</button>
                    </form>
                  </td>
                </tr>
              ))}
              {list.prices.length === 0 ? <tr><td colSpan={6} className="py-3 text-center text-muted">Sin tramos definidos.</td></tr> : null}
            </tbody>
          </table>
        </div>
        <form action={addPriceTier} className="mt-4 grid gap-2 md:grid-cols-4">
          <input type="hidden" name="priceListId" value={list.id} />
          <select name="productId" required className="rounded-sm border border-line px-2 py-1.5 text-sm md:col-span-2">
            <option value="">Selecciona producto…</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}
          </select>
          <input name="minQty" type="number" step="0.001" min="0.001" placeholder="minQty" required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <input name="price" type="number" step="0.0001" min="0" placeholder={`Precio (${list.currencyCode})`} required className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <input name="discountPct" type="number" step="0.01" min="0" max="100" defaultValue="0" className="rounded-sm border border-line px-2 py-1.5 text-sm" />
          <button className="btn btn-primary btn-sm md:col-span-3" type="submit">Agregar tramo</button>
        </form>
      </section>

      {/* Asignación de empresas (CUSTOMER/GROUP) */}
      <section className="panel mt-6">
        <h2 className="mb-3 text-[15.5px] font-bold">Empresas asignadas</h2>
        {list.type === "DEFAULT" ? (
          <p className="text-sm text-muted">Las listas DEFAULT aplican globalmente; solo CUSTOMER y GROUP usan asignaciones.</p>
        ) : (
          <>
            <ul className="grid gap-1.5 text-sm">
              {list.assignments.map((a) => (
                <li key={a.companyId} className="flex items-center justify-between border-b border-dashed border-line py-1.5">
                  <span><b>{a.company.tradeName}</b> · {a.company.legalName}</span>
                  <form action={unassignPriceListCompany}>
                    <input type="hidden" name="priceListId" value={list.id} />
                    <input type="hidden" name="companyId" value={a.companyId} />
                    <button className="btn btn-danger btn-sm" type="submit">Retirar</button>
                  </form>
                </li>
              ))}
              {list.assignments.length === 0 ? <li className="text-muted">Sin asignaciones.</li> : null}
            </ul>
            <form action={assignPriceListCompany} className="mt-4 flex flex-wrap items-end gap-2">
              <input type="hidden" name="priceListId" value={list.id} />
              <select name="companyId" required className="rounded-sm border border-line px-2 py-1.5 text-sm">
                <option value="">Selecciona empresa aprobada…</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.tradeName}</option>)}
              </select>
              <button className="btn btn-primary btn-sm" type="submit">Asignar</button>
            </form>
          </>
        )}
      </section>
    </>
  );
}
