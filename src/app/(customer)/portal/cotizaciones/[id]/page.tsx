import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { assertCompanyAccess } from "@/lib/company-access";
import { ForbiddenError } from "@/lib/company-access";
import { formatMoney, formatNumber, formatDate } from "@/lib/money";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Cotización" };

const UNIT_LABEL: Record<string, string> = { UNIT: "Unidad", BOX: "Caja", PACKAGE: "Paquete", BULK: "Bulto" };

export default async function QuotationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireSession(`/portal/cotizaciones/${id}`);
  const quotation = await prisma.quotation.findUnique({
    where: { id },
    include: { items: { orderBy: { createdAt: "asc" } } },
  });
  if (!quotation) notFound();
  try {
    assertCompanyAccess(ctx, quotation.companyId); // anti-IDOR
  } catch {
    throw new ForbiddenError();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Cotización {quotation.code}</h1>
          <div className="breadcrumb">
            <Link href="/portal/cotizaciones">Cotizaciones</Link> › <span className="badge badge-warn">{quotation.status}</span> · creada {formatDate(quotation.createdAt)}
            {quotation.validUntil ? ` · vigente hasta ${formatDate(quotation.validUntil)}` : ""}
          </div>
        </div>
        <Link href="/portal/cotizaciones" className="btn btn-ghost btn-sm">← Volver</Link>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      {quotation.status === "SENT" ? (
        <p className="panel text-sm text-muted">📨 Solicitud enviada {quotation.sentAt ? formatDate(quotation.sentAt) : ""} — el equipo comercial revisará las líneas y emitirá la propuesta con precios y vigencia (Fase 6). Desde ahí podrás aceptarla o rechazarla.</p>
      ) : null}

      <section className="panel">
        <b className="text-[15px]">Líneas solicitadas (snapshot RN-K04)</b>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="pb-2">Producto</th><th className="pb-2">Unidad</th><th className="pb-2 text-right">Cantidad</th>
                <th className="pb-2 text-right">P. unit.</th><th className="pb-2 text-right">IVA</th><th className="pb-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {quotation.items.map((i) => (
                <tr key={i.id} className="border-t border-line">
                  <td className="py-2">{i.nameSnapshot}<div className="text-xs text-muted">{i.skuSnapshot}</div></td>
                  <td>{UNIT_LABEL[i.unitType]} ×{i.unitsPerPack}</td>
                  <td className="text-right num">{Number(i.quantity)} <span className="text-xs text-muted">({Number(i.quantityBaseUnits)} unid. base)</span></td>
                  <td className="text-right num">{formatMoney(i.unitPrice, quotation.currencyCode)}</td>
                  <td className="text-right num">{Number(i.taxRatePct)} %</td>
                  <td className="text-right num font-bold">{formatMoney(i.lineTotal, quotation.currencyCode)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="mt-4 grid gap-1.5 text-sm md:w-72 md:ml-auto">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="num">{formatMoney(quotation.subtotal, quotation.currencyCode)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Impuestos</dt><dd className="num">{formatMoney(quotation.taxTotal, quotation.currencyCode)}</dd></div>
          <div className="flex justify-between border-t border-line pt-2"><dt className="font-bold">Total estimado</dt><dd className="num font-bold">{formatMoney(quotation.total, quotation.currencyCode)}</dd></div>
          <div className="flex justify-between text-xs text-muted"><dt>Volumen / peso</dt><dd className="num">{formatNumber(quotation.volumeM3, 3)} m³ · {formatNumber(quotation.weightKg, 0)} kg</dd></div>
        </dl>
        {quotation.conditions ? <p className="mt-3 text-xs text-muted">Condiciones: {quotation.conditions}</p> : null}
      </section>
    </>
  );
}
