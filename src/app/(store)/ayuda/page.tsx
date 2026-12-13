import type { Metadata } from "next";

export const metadata: Metadata = { title: "Centro de ayuda" };

const FAQS = [
  ["Registro y aprobación", "Registra tu empresa con datos fiscales. El equipo comercial la aprueba (En revisión → Aprobada) y entonces se habilitan los precios y la compra."],
  ["Carrito mayorista", "El carrito guarda tus productos con unidad de venta (unidad o bulto) y valida mínimos. Llega con la Fase 4 (Portal B2B)."],
  ["Contenedores comerciales", "Son borradores de compra por volumen: elige el tipo, agrega productos y el sistema calcula ocupación, peso y valor. Fase 5."],
  ["Cotizaciones y pedidos", "Tu solicitud llega al equipo comercial, que emite una cotización con vigencia. Al aceptarla se crea el pedido con precios congelados. Fase 6."],
  ["Seguimiento logístico", "Los envíos muestran eventos: preparación, consolidación, carga, salida, tránsito, puerto, aduana, liberado, entrega local y entregado. Fase 9."],
  ["Pagos", "Pagos por transferencia bancaria con comprobante y saldo recalculado automáticamente. Fase 9."],
];

export default function HelpPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <h1 className="text-2xl font-bold">Centro de ayuda</h1>
      <p className="mt-1 text-muted">Guías rápidas sobre el flujo completo de abastecimiento.</p>
      <div className="mt-6 space-y-2.5">
        {FAQS.map(([q, a]) => (
          <details key={q} className="rounded border border-line bg-surface">
            <summary className="cursor-pointer list-none px-4 py-3 font-semibold">
              {q}
            </summary>
            <p className="px-4 pb-4 text-sm text-muted">{a}</p>
          </details>
        ))}
      </div>
    </main>
  );
}
