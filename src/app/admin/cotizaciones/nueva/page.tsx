import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { createQuotationDraftAction } from "@/modules/quotations/actions";
import { LinesBuilder } from "@/components/admin/lines-builder";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Nueva cotización — administración" };

export default async function NewQuotationPage({
  searchParams,
}: {
  searchParams: Promise<{ companyId?: string; orderId?: string; ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/admin/cotizaciones/nueva");
  if (!can(ctx.roles, "quotations.manage")) {
    throw new AppError("FORBIDDEN", "Tu rol no permite crear cotizaciones.");
  }
  const companies = await prisma.company.findMany({
    where: { status: { in: ["APPROVED", "PENDING"] } },
    select: { id: true, tradeName: true, legalName: true, taxId: true, preferredCurrency: true },
    orderBy: { tradeName: "asc" },
  });
  const products = await prisma.product.findMany({
    where: { deletedAt: null, status: "ACTIVE" },
    select: { id: true, name: true, sku: true },
    orderBy: { name: "asc" },
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Nueva cotización manual</h1>
          <div className="breadcrumb">RN-Q02: el vendedor crea y ajusta precios con la lista asignada de la empresa (RN-C06)</div>
        </div>
        <Link href="/admin/cotizaciones" className="btn btn-ghost btn-sm">← Volver</Link>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <form action={createQuotationDraftAction} className="panel grid gap-4">
        <div className="grid gap-2 md:grid-cols-3 max-md:grid-cols-1">
          <label className="grid gap-1 text-sm">
            <span className="text-muted">Empresa cliente</span>
            <select name="companyId" required defaultValue={sp.companyId ?? ""} className="rounded-sm border border-line px-2.5 py-2 text-sm">
              <option value="">Elegir…</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.tradeName ?? c.legalName} ({c.taxId}) · {c.preferredCurrency}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-muted">Pedido de origen (opcional)</span>
            {sp.orderId ? (
              <input readOnly value={`Vinculado desde pedido (${sp.orderId.slice(0, 8)}…)`} className="rounded-sm border border-line px-2.5 py-2 text-sm" />
            ) : (
              <input name="orderId" placeholder="ID del pedido que originó la solicitud" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
            )}
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-muted">Vigencia (días)</span>
            <input name="validUntilDays" type="number" min="0" max="180" defaultValue={15} className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          </label>
        </div>

        <div>
          <b className="text-[15px]">Líneas</b>
          <div className="mt-2">
            <LinesBuilder products={products} />
          </div>
          <p className="mt-1 text-xs text-muted">Mínimos RN-C04 y precios por tramo resueltos en servidor con la lista de la empresa.</p>
        </div>

        <label className="grid gap-1 text-sm">
          <span className="text-muted">Condiciones</span>
          <textarea name="conditions" rows={3} placeholder="Condiciones comerciales, plazos de entrega, validez…" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
        </label>

        <div><button className="btn btn-primary" type="submit">Crear borrador (DRAFT)</button></div>
      </form>
    </>
  );
}
