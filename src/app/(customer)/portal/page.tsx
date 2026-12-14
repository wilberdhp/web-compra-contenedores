import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { formatMoney, formatNumber } from "@/lib/money";
import { countCartItems, getCartView } from "@/modules/cart/service";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Portal de clientes" };

export default async function PortalDashboard({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/portal");

  const [cartItems, cart, contacts, addresses, quotations, orders, containers] = await Promise.all([
    countCartItems(ctx.user.id),
    getCartView(ctx),
    prisma.contact.count({ where: { companyId: ctx.companyId ?? "—" } }),
    prisma.address.count({ where: { companyId: ctx.companyId ?? "—" } }),
    prisma.quotation.count({ where: { companyId: ctx.companyId ?? "—" } }),
    prisma.order.count({ where: { companyId: ctx.companyId ?? "—" } }),
    prisma.customerContainer.count({ where: { companyId: ctx.companyId ?? "—", status: { in: ["DRAFT", "SENT"] } } }),
  ]);

  const statusBadge =
    ctx.companyStatus === "APPROVED" ? "badge-ok" : ctx.companyStatus === "PENDING" ? "badge-warn" : "badge-danger";
  const statusText: Record<string, string> = {
    APPROVED: "Cuenta aprobada — precios habilitados",
    PENDING: "Cuenta en revisión — el equipo comercial la aprobará (RN-C08 aplica)",
    REJECTED: "Solicitud rechazada — contactá a tu ejecutivo",
    SUSPENDED: "Cuenta suspendida",
  };

  const KPIS: Array<[string, string, string, string]> = [
    ["🛒", "Unidades en el carrito", String(cartItems), cart.lines.length > 0 ? `/portal/carrito` : "/catalogo"],
    ["🧾", "Cotizaciones", String(quotations), "/portal/cotizaciones"],
    ["📦", "Pedidos", String(orders), "/portal/pedidos"],
    ["🚢", "Contenedores activos", String(containers), "/portal/contenedores"],
    ["🚚", "Envíos", "—", "/portal/envios"],
    ["💳", "Facturas", "—", "/portal/facturas"],
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Hola, {ctx.user.name.split(" ")[0]} 👋</h1>
          <div className="breadcrumb">
            {ctx.companyName ? <>{ctx.companyName} <span className={`badge ${statusBadge}`}>{ctx.companyStatus}</span></> : "Sin empresa vinculada"}
          </div>
        </div>
        <Link href="/catalogo" className="btn btn-primary btn-sm">🛒 Nueva compra</Link>
      </div>

      <AdminAlerts ok={sp.ok} err={sp.err} />

      {ctx.companyId ? (
        <div className="panel mb-5">
          <b>Estado de tu empresa</b>
          <p className="mt-1 text-sm text-muted">{statusText[ctx.companyStatus ?? ""] ?? "—"}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/portal/empresa" className="btn btn-ghost btn-sm">Perfil, contactos y direcciones</Link>
            <Link href="/portal/carrito" className="btn btn-ghost btn-sm">Ver carrito ({cart.lines.length} líneas)</Link>
          </div>
        </div>
      ) : (
        <div className="panel mb-5">
          <b>Completa tu registro de empresa</b>
          <p className="mt-1 text-sm text-muted">Para comprar necesitas vincular los datos fiscales de tu empresa (queda en revisión PENDING).</p>
          <Link href="/registro" className="btn btn-primary btn-sm mt-3">Registrar empresa</Link>
        </div>
      )}

      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        {KPIS.map(([icon, label, value, href]) => (
          <Link href={href} className="kpi transition hover:border-primary" key={label}>
            <div className="lbl"><span aria-hidden>{icon}</span> {label}</div>
            <b className="num">{value}</b>
            <div className="sub">módulo {value === "—" ? "fase 5–6" : "activo"}</div>
          </Link>
        ))}
      </div>

      {cart.lines.length > 0 ? (
        <div className="panel mt-6">
          <div className="flex items-center justify-between gap-3">
            <b>Tu carrito actual</b>
            <Link href="/portal/carrito" className="btn btn-ghost btn-sm">Editar</Link>
          </div>
          <ul className="mt-2 grid gap-1.5 text-sm">
            {cart.lines.slice(0, 4).map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 border-b border-dashed border-line py-1.5">
                <span>{l.name} <span className="text-muted">· {l.quantity} × {l.unitType}</span></span>
                <span className="num">{formatMoney(l.lineTotal, cart.currencyCode)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex justify-between text-sm">
            <span className="text-muted">Total estimado (IVA incl.)</span>
            <b className="num">{formatMoney(cart.totals.total, cart.currencyCode)}</b>
          </div>
          <div className="mt-1 flex justify-between text-xs text-muted">
            <span>Volumen / peso acumulados</span>
            <span className="num">{formatNumber(cart.totals.volumeM3, 3)} m³ · {formatNumber(cart.totals.weightKg, 2)} kg</span>
          </div>
        </div>
      ) : null}

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="panel">
          <b>Datos de tu empresa</b>
          <ul className="mt-2 grid gap-1 text-sm text-muted">
            <li>🏢 {ctx.companyName ?? "Sin empresa"}</li>
            <li>🏷️ Estado: {ctx.companyStatus ?? "—"}</li>
            <li>👤 Contactos registrados: {contacts}</li>
            <li>📍 Direcciones de entrega: {addresses}</li>
          </ul>
          <Link href="/portal/empresa" className="btn btn-ghost btn-sm mt-3">Administrar</Link>
        </div>
        <div className="panel">
          <b>Próximos módulos</b>
          <p className="mt-1 text-sm text-muted">
            Contenedores comerciales (Fase 5), conversiones carrito→cotización/pedido (Fase 5–6), envíos y facturas (Fase 9).
            El carrito ya es persistente y valida mínimos y precios en servidor.
          </p>
          <Link href="/catalogo" className="btn btn-ghost btn-sm mt-3">Explorar catálogo</Link>
        </div>
      </div>
    </>
  );
}
