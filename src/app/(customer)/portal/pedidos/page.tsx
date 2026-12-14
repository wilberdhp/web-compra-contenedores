import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { formatMoney, formatDate, formatNumber } from "@/lib/money";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Pedidos" };

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "badge-neutral", SUBMITTED: "badge-warn", UNDER_REVIEW: "badge-warn", QUOTED: "badge-neutral",
  PENDING_ACCEPTANCE: "badge-warn", CONFIRMED: "badge-ok", PROCESSING: "badge-ok", IN_LOGISTICS: "badge-ok",
  IN_TRANSIT: "badge-ok", DELIVERED: "badge-ok", REJECTED: "badge-danger", CANCELLED: "badge-danger",
};
const ORIGIN_LABEL: Record<string, string> = { DIRECT: "Carrito", FROM_QUOTATION: "Cotización", FROM_CONTAINER: "Contenedor" };

export default async function OrdersPage() {
  const ctx = await requireSession("/portal/pedidos");
  const orders = await prisma.order.findMany({
    where: { companyId: ctx.companyId ?? "—" },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { items: true } } },
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mis pedidos</h1>
          <div className="breadcrumb">Solicitudes enviadas — la revisión comercial y estados avanzan en Fase 6</div>
        </div>
        <Link href="/portal/carrito" className="btn btn-ghost btn-sm">🛒 Carrito</Link>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          icon="📦"
          title="Sin pedidos todavía"
          text="Convertí tu carrito o un contenedor comercial en pedido: quedarán listados aquí con su estado, líneas y origen."
          cta={<Link href="/catalogo" className="btn btn-primary btn-sm">Explorar catálogo</Link>}
        />
      ) : null}

      <div className="grid gap-3">
        {orders.map((o) => (
          <Link key={o.id} href={`/portal/pedidos/${o.id}`} className="panel block transition hover:border-primary">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <b>{o.code}</b> <span className={`badge ${STATUS_BADGE[o.status] ?? "badge-neutral"} ml-1`}>{o.status}</span>
                <div className="mt-0.5 text-xs text-muted">
                  {formatDate(o.createdAt)} · origen {ORIGIN_LABEL[o.origin] ?? o.origin} · {o._count.items} línea(s)
                </div>
              </div>
              <div className="text-right">
                <b className="num">{formatMoney(o.total, o.currencyCode)}</b>
                <div className="text-xs text-muted num">{formatNumber(o.volumeM3, 3)} m³ · {formatNumber(o.weightKg, 0)} kg</div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
