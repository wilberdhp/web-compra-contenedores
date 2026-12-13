import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Cotizaciones" };

export default function QuotationsPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Cotizaciones</h1>
          <div className="breadcrumb">Propuestas del equipo comercial con vigencia y condiciones (Fase 6)</div>
        </div>
      </div>
      <EmptyState icon="🧾" title="Sin cotizaciones" text="Solicita una cotización desde tu carrito o contenedor comercial." />
    </>
  );
}
