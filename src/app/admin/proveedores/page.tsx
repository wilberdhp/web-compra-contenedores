import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { deleteSupplier, upsertSupplier } from "@/modules/catalog/actions/catalog-items";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Proveedores" };

export default async function AdminSuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const suppliers = await prisma.supplier.findMany({
    orderBy: { code: "asc" },
    include: { _count: { select: { products: true, purchaseOrders: true } } },
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Proveedores</h1>
          <div className="breadcrumb">{suppliers.length} proveedores · lead time alimenta la disponibilidad estimada (RN-C07)</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <details className="panel mb-5">
        <summary className="cursor-pointer font-bold">＋ Registrar proveedor</summary>
        <form action={upsertSupplier} className="mt-4 grid gap-3 md:grid-cols-3">
          <div className="field"><label htmlFor="code">Código *</label><input id="code" name="code" required placeholder="SUP-GZ-001" /></div>
          <div className="field md:col-span-2"><label htmlFor="legalName">Razón social *</label><input id="legalName" name="legalName" required /></div>
          <div className="field"><label htmlFor="country">País *</label><input id="country" name="country" required defaultValue="China" /></div>
          <div className="field"><label htmlFor="city">Ciudad</label><input id="city" name="city" /></div>
          <div className="field"><label htmlFor="contactName">Contacto</label><input id="contactName" name="contactName" /></div>
          <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" /></div>
          <div className="field"><label htmlFor="phone">Teléfono</label><input id="phone" name="phone" /></div>
          <div className="field"><label htmlFor="currencyCode">Moneda</label><select id="currencyCode" name="currencyCode"><option>USD</option><option>EUR</option></select></div>
          <div className="field"><label htmlFor="leadTimeDays">Lead time (días) *</label><input id="leadTimeDays" name="leadTimeDays" type="number" min="1" defaultValue="30" required /></div>
          <div className="field"><label htmlFor="paymentTerms">Condiciones de pago</label><input id="paymentTerms" name="paymentTerms" placeholder="30% anticipo, 70% contra BL" /></div>
          <div className="field"><label htmlFor="status">Estado</label><select id="status" name="status"><option>ACTIVE</option><option>INACTIVE</option><option>BLACKLISTED</option></select></div>
          <div className="field md:col-span-3"><label htmlFor="internalNotes">Notas internas</label><textarea id="internalNotes" name="internalNotes" rows={2} /></div>
          <button className="btn btn-primary md:col-span-3" type="submit">Guardar proveedor</button>
        </form>
      </details>

      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-muted">
              <th className="pb-2">Código</th><th className="pb-2">Razón social</th><th className="pb-2">País</th>
              <th className="pb-2 text-right">Lead</th><th className="pb-2 text-right">Productos</th>
              <th className="pb-2 text-right">OCs</th><th className="pb-2">Estado</th><th className="pb-2"></th>
            </tr>
          </thead>
          <tbody>
            {suppliers.map((s) => (
              <tr key={s.id} className="border-t border-line">
                <td className="py-2"><b>{s.code}</b></td>
                <td className="py-2">{s.legalName}<div className="text-xs text-muted">{s.contactName ?? ""} {s.email ?? ""}</div></td>
                <td className="py-2 text-muted">{s.country}</td>
                <td className="py-2 text-right num">{s.leadTimeDays} d</td>
                <td className="py-2 text-right num">{s._count.products}</td>
                <td className="py-2 text-right num">{s._count.purchaseOrders}</td>
                <td className="py-2"><span className={`badge ${s.status === "ACTIVE" ? "badge-ok" : s.status === "INACTIVE" ? "badge-neutral" : "badge-danger"}`}>{s.status}</span></td>
                <td className="py-2 text-right">
                  <form action={deleteSupplier}>
                    <input type="hidden" name="id" value={s.id} />
                    <button className="btn btn-danger btn-sm" type="submit">{s._count.purchaseOrders > 0 ? "Desactivar" : "Eliminar"}</button>
                  </form>
                </td>
              </tr>
            ))}
            {suppliers.length === 0 ? <tr><td colSpan={8} className="py-3 text-center text-muted">Sin proveedores registrados.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
