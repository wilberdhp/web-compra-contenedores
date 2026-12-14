import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { approveCompany, rejectCompany, setCompanyStatus } from "@/modules/admin/companies/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Clientes y empresas" };

const STATUS_BADGE: Record<string, string> = {
  APPROVED: "badge-ok", PENDING: "badge-warn", REJECTED: "badge-danger", SUSPENDED: "badge-neutral",
};

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; q?: string; ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const where = {
    deletedAt: null,
    ...(sp.estado ? { status: sp.estado as "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED" } : {}),
    ...(sp.q ? { OR: [{ legalName: { contains: sp.q, mode: "insensitive" as const } }, { taxId: { contains: sp.q } }, { tradeName: { contains: sp.q, mode: "insensitive" as const } }] } : {}),
  };
  const companies = await prisma.company.findMany({
    where,
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    include: { _count: { select: { users: true, contacts: true, addresses: true, orders: true } } },
  });
  const counts = await prisma.company.groupBy({ by: ["status"], _count: true });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Clientes y empresas</h1>
          <div className="breadcrumb">
            {counts.map((c) => `${c.status}: ${c._count}`).join(" · ") || "sin empresas"} — aprobación RF-08 con estado PENDING
          </div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <form className="mb-4 flex flex-wrap gap-2" action="/admin/clientes">
        <input name="q" placeholder="Buscar por nombre o taxId…" defaultValue={sp.q ?? ""} className="rounded-sm border border-line px-3 py-2 text-sm" />
        <select name="estado" defaultValue={sp.estado ?? ""} className="rounded-sm border border-line px-3 py-2 text-sm">
          <option value="">Todos los estados</option>
          {["PENDING", "APPROVED", "REJECTED", "SUSPENDED"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className="btn btn-ghost btn-sm" type="submit">Filtrar</button>
      </form>

      <div className="grid gap-3">
        {companies.map((c) => (
          <div key={c.id} className="panel">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <b className="text-[15px]">{c.tradeName ?? c.legalName}</b>
                <span className={`badge ${STATUS_BADGE[c.status] ?? "badge-neutral"} ml-2`}>{c.status}</span>
                <div className="mt-0.5 text-xs text-muted">
                  {c.legalName} · {c.taxId} · {c.country}{c.city ? `, ${c.city}` : ""} · {c.preferredCurrency}
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  👥 {c._count.users} usuario(s) · 📇 {c._count.contacts} contactos · 📍 {c._count.addresses} direcciones · 📦 {c._count.orders} pedidos
                </div>
                {c.internalNotes ? <div className="mt-1 text-xs text-warn">Nota: {c.internalNotes}</div> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {c.status === "PENDING" ? (
                  <>
                    <form action={approveCompany}>
                      <input type="hidden" name="id" value={c.id} />
                      <button className="btn btn-primary btn-sm" type="submit">✓ Aprobar</button>
                    </form>
                    <form action={rejectCompany} className="flex items-center gap-1.5">
                      <input type="hidden" name="id" value={c.id} />
                      <input name="internalNotes" placeholder="Motivo (opcional)" className="w-44 rounded-sm border border-line px-2 py-1.5 text-xs" />
                      <button className="btn btn-danger btn-sm" type="submit">Rechazar</button>
                    </form>
                  </>
                ) : null}
                {c.status !== "PENDING" ? (
                  <form action={setCompanyStatus} className="flex items-center gap-1.5">
                    <input type="hidden" name="id" value={c.id} />
                    <select name="status" defaultValue={c.status} className="rounded-sm border border-line px-2 py-1.5 text-xs">
                      {["APPROVED", "SUSPENDED", "PENDING", "REJECTED"].map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <button className="btn btn-ghost btn-sm" type="submit">Cambiar</button>
                  </form>
                ) : null}
              </div>
            </div>
          </div>
        ))}
        {companies.length === 0 ? (
          <p className="panel text-muted">Sin empresas para el filtro actual. Las empresas se registran desde <Link href="/registro" className="text-primary">/registro</Link>.</p>
        ) : null}
      </div>
    </>
  );
}
