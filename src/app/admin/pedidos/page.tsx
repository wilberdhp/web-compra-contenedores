import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { AppError } from "@/lib/errors";
import { formatMoney, formatDate } from "@/lib/money";
import { listOrdersAdmin } from "@/modules/orders/service";
import type { OrderStatus } from "@prisma/client";
import { AdminAlerts } from "@/components/admin/alerts";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Pedidos — administración" };

const STATUSES = ["SUBMITTED", "UNDER_REVIEW", "PENDING_INFO", "QUOTED", "PENDING_ACCEPTANCE", "CONFIRMED", "PROCESSING", "IN_LOGISTICS", "IN_TRANSIT", "DELIVERED", "REJECTED", "CANCELLED"] as const;

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/admin/pedidos");
  if (!can(ctx.roles, "orders.read")) {
    throw new AppError("FORBIDDEN", "Tu rol no permite ver pedidos.");
  }
  const status = STATUSES.includes(sp.status as never) ? sp.status : undefined;
  const orders = await listOrdersAdmin(ctx, { status: status as OrderStatus | undefined });
  const companies = await prisma.company.findMany({ select: { id: true, tradeName: true, legalName: true }, orderBy: { tradeName: "asc" } });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Pedidos</h1>
          <div className="breadcrumb">Máquina de estados (RN-O01…O05) — transiciones inválidas rechazadas con 409</div>
        </div>
        <Link href="/admin/cotizaciones" className="btn btn-ghost btn-sm">🧾 Cotizaciones</Link>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <div className="panel">
        <div className="flex flex-wrap gap-1.5">
          <Link href="/admin/pedidos" className={`btn btn-sm ${!status ? "btn-primary" : "btn-ghost"}`}>Todos</Link>
          {STATUSES.map((s) => (
            <Link key={s} href={`/admin/pedidos?status=${s}`} className={`btn btn-sm ${status === s ? "btn-primary" : "btn-ghost"}`}>{s}</Link>
          ))}
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="mt-5"><EmptyState icon="📦" title="Sin pedidos" text="No hay pedidos con este filtro. Las solicitudes de los clientes aparecen al enviar el carrito o un contenedor comercial." /></div>
      ) : (
        <div className="mt-5 overflow-x-auto panel p-0">
          <table className="w-full text-sm min-w-[760px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="p-3">Código</th><th className="p-3">Empresa</th><th className="p-3">Estado</th>
                <th className="p-3">Origen</th><th className="p-3 text-right">Total</th><th className="p-3">Creado</th><th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-t border-line hover:bg-surface/60">
                  <td className="p-3 font-bold">{o.code}</td>
                  <td className="p-3">{o.companyName}</td>
                  <td className="p-3"><span className="badge badge-neutral">{o.status}</span></td>
                  <td className="p-3 text-xs text-muted">{o.origin}</td>
                  <td className="p-3 text-right num font-bold">{formatMoney(o.total, o.currencyCode)}</td>
                  <td className="p-3 text-xs text-muted">{formatDate(o.createdAt)}</td>
                  <td className="p-3 text-right"><Link className="btn btn-ghost btn-sm" href={`/admin/pedidos/${o.id}`}>Abrir</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted">{companies.length} empresa(s) registradas — las cotizaciones manuales se crean desde el detalle del pedido o desde el módulo de cotizaciones.</p>
    </>
  );
}
