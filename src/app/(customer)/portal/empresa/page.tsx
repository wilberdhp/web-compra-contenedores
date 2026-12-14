import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { updateCompanyProfile, upsertContact, deleteContact, upsertAddress, setDefaultAddress, deleteAddress } from "@/modules/portal/company/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Mi empresa" };

export default async function CompanyPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/portal/empresa");
  if (!ctx.companyId) {
    return (
      <>
        <div className="page-head"><div><h1>Mi empresa</h1></div></div>
        <p className="panel">Tu cuenta aún no tiene una empresa vinculada. <Link href="/registro" className="text-primary">Completá el registro de empresa →</Link></p>
      </>
    );
  }

  const [company, contacts, addresses] = await Promise.all([
    prisma.company.findUnique({ where: { id: ctx.companyId } }),
    prisma.contact.findMany({ where: { companyId: ctx.companyId }, orderBy: [{ isPrimary: "desc" }, { name: "asc" }] }),
    prisma.address.findMany({ where: { companyId: ctx.companyId }, orderBy: [{ isDefault: "desc" }, { city: "asc" }] }),
  ]);
  if (!company) {
    return <p className="panel">No se encontró la empresa vinculada. Contactá al equipo comercial.</p>;
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mi empresa</h1>
          <div className="breadcrumb">
            {company.legalName} · <span className={`badge ${company.status === "APPROVED" ? "badge-ok" : company.status === "PENDING" ? "badge-warn" : "badge-danger"}`}>{company.status}</span>
          </div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      {/* Perfil fiscal (solo lectura) + condiciones comerciales visibles (RF-15) */}
      <section className="panel">
        <h2 className="mb-1 text-[15.5px] font-bold">Datos fiscales</h2>
        <p className="mb-3 text-xs text-muted">Administrados por el equipo comercial — solicitá cambios a tu ejecutivo.</p>
        <dl className="grid gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2">
          <div className="flex justify-between border-b border-dashed border-line py-1.5"><dt className="text-muted">Razón social</dt><dd className="text-right font-medium">{company.legalName}</dd></div>
          <div className="flex justify-between border-b border-dashed border-line py-1.5"><dt className="text-muted">CUIT / RUT / Tax ID</dt><dd className="text-right font-medium">{company.taxId}</dd></div>
          <div className="flex justify-between border-b border-dashed border-line py-1.5"><dt className="text-muted">País</dt><dd className="text-right font-medium">{company.country}</dd></div>
          <div className="flex justify-between border-b border-dashed border-line py-1.5"><dt className="text-muted">Moneda preferida</dt><dd className="text-right font-medium">{company.preferredCurrency}</dd></div>
          <div className="flex justify-between border-b border-dashed border-line py-1.5"><dt className="text-muted">Pago a N días</dt><dd className="text-right font-medium">{company.paymentTermsDays} días</dd></div>
          <div className="flex justify-between border-b border-dashed border-line py-1.5"><dt className="text-muted">Descuento global</dt><dd className="text-right font-medium">{String(company.globalDiscountPct)} %</dd></div>
        </dl>
      </section>

      <section className="panel mt-5">
        <h2 className="mb-3 text-[15.5px] font-bold">Datos comerciales autogestionables</h2>
        <form action={updateCompanyProfile} className="grid gap-x-5 gap-y-0 md:grid-cols-2">
          <div className="field"><label htmlFor="tradeName">Nombre comercial</label><input id="tradeName" name="tradeName" defaultValue={company.tradeName ?? ""} /></div>
          <div className="field"><label htmlFor="email">Email de contacto</label><input id="email" name="email" type="email" defaultValue={company.email ?? ""} /></div>
          <div className="field"><label htmlFor="phone">Teléfono</label><input id="phone" name="phone" defaultValue={company.phone ?? ""} /></div>
          <div className="field"><label htmlFor="website">Sitio web</label><input id="website" name="website" defaultValue={company.website ?? ""} /></div>
          <div className="field"><label htmlFor="city">Ciudad</label><input id="city" name="city" defaultValue={company.city ?? ""} /></div>
          <div className="field flex items-end"><button className="btn btn-primary" type="submit">Guardar perfil</button></div>
        </form>
      </section>

      {/* Contactos */}
      <section className="panel mt-5">
        <h2 className="mb-3 text-[15.5px] font-bold">Contactos</h2>
        <ul className="grid gap-1.5 text-sm">
          {contacts.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-line py-1.5">
              <span>
                <b>{c.name}</b> {c.isPrimary ? <span className="badge badge-ok ml-1">principal</span> : null}
                <span className="text-muted"> · {c.position ?? "—"} · {c.email ?? "—"} · {c.phone ?? "—"}</span>
              </span>
              <form action={deleteContact}>
                <input type="hidden" name="id" value={c.id} />
                <button className="btn btn-danger btn-sm" type="submit">Eliminar</button>
              </form>
            </li>
          ))}
          {contacts.length === 0 ? <li className="text-muted">Sin contactos registrados.</li> : null}
        </ul>
        <form action={upsertContact} className="mt-4 grid gap-2 md:grid-cols-3">
          <input name="name" placeholder="Nombre *" required className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <input name="position" placeholder="Cargo" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <input name="email" type="email" placeholder="Email" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <input name="phone" placeholder="Teléfono" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPrimary" /> Contacto principal</label>
          <button className="btn btn-primary btn-sm" type="submit">Agregar contacto</button>
        </form>
      </section>

      {/* Direcciones de entrega (RF-16) */}
      <section className="panel mt-5">
        <h2 className="mb-3 text-[15.5px] font-bold">Direcciones de entrega</h2>
        <ul className="grid gap-1.5 text-sm">
          {addresses.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-line py-1.5">
              <span>
                {a.isDefault ? <span className="badge badge-ok mr-1">predeterminada</span> : null}
                <b>{a.label ?? "Dirección"}</b> · {a.line1}{a.line2 ? `, ${a.line2}` : ""} — {a.city}{a.state ? `, ${a.state}` : ""} ({a.country}) {a.postalCode ?? ""}
              </span>
              <span className="flex gap-2">
                {!a.isDefault ? (
                  <form action={setDefaultAddress}>
                    <input type="hidden" name="id" value={a.id} />
                    <button className="btn btn-ghost btn-sm" type="submit">Predeterminar</button>
                  </form>
                ) : null}
                <form action={deleteAddress}>
                  <input type="hidden" name="id" value={a.id} />
                  <button className="btn btn-danger btn-sm" type="submit">Eliminar</button>
                </form>
              </span>
            </li>
          ))}
          {addresses.length === 0 ? <li className="text-muted">Sin direcciones de entrega.</li> : null}
        </ul>
        <form action={upsertAddress} className="mt-4 grid gap-2 md:grid-cols-3">
          <input name="label" placeholder="Etiqueta (Depósito central)" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <input name="line1" placeholder="Dirección línea 1 *" required className="rounded-sm border border-line px-2.5 py-2 text-sm md:col-span-2" />
          <input name="city" placeholder="Ciudad *" required className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <input name="state" placeholder="Provincia/Estado" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <input name="postalCode" placeholder="Código postal" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <input name="country" placeholder="País ISO-2 (AR) *" required maxLength={2} className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <input name="phone" placeholder="Teléfono" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isDefault" /> Predeterminada</label>
          <button className="btn btn-primary btn-sm" type="submit">Agregar dirección</button>
        </form>
      </section>
    </>
  );
}
