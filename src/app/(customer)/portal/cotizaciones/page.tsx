import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { formatMoney, formatNumber, formatDate } from "@/lib/money";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Cotizaciones" };

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "badge-neutral", SENT: "badge-warn", ACCEPTED: "badge-ok", REJECTED: "badge-danger", EXPIRED: "badge-neutral", CANCELLED: "badge-danger",
};
const STATUS_TEXT: Record<string, string> = {
  DRAFT: "Borrador interna", SENT: "Enviada — esperando propuesta comercial", ACCEPTED: "Aceptada",
  REJECTED: "Rechazada", EXPIRED: "Vencida", CANCELLED: "Cancelada",
};

export default async function QuotationsPage() {
  const ctx = await requireSession("/portal/cotizaciones");
  const quotations = await prisma.quotation.findMany({
    where: { companyId: ctx.companyId ?? "—" },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { items: true } } },
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Solicitudes de cotización</h1>
          <div className="breadcrumb">Seguimiento del estado (RF-12) — la propuesta comercial se emite en Fase 6</div>
        </div>
        <Link href="/portal/contenedores" className="btn btn-ghost btn-sm">🚢 Contenedores</Link>
      </div>

      {quotations.length === 0 ? (
        <EmptyState
          icon="🧾"
          title="Sin solicitudes de cotización"
          text="Genera una desde tu carrito o desde un contenedor comercial: verás aquí el estado de cada solicitud y, más adelante (Fase 6), la propuesta con vigencia para aceptar o rechazar."
          cta={<Link href="/catalogo" className="btn btn-primary btn-sm">Explorar catálogo</Link>}
        />
      ) : null}

      <div className="grid gap-3">
        {quotations.map((q) => (
          <Link key={q.id} href={`/portal/cotizaciones/${q.id}`} className="panel block transition hover:border-primary">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <b>{q.code}</b> <span className={`badge ${STATUS_BADGE[q.status] ?? "badge-neutral"} ml-1`}>{q.status}</span>
                <div className="mt-0.5 text-xs text-muted">
                  {STATUS_TEXT[q.status]} · {q._count.items} línea(s) · creada {formatDate(q.createdAt)}{q.sentAt ? ` · enviada ${formatDate(q.sentAt)}` : ""}
                </div>
              </div>
              <div className="text-right">
                <b className="num">{formatMoney(q.total, q.currencyCode)}</b>
                <div className="text-xs text-muted num">{formatNumber(q.volumeM3, 3)} m³ · {formatNumber(q.weightKg, 0)} kg</div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
