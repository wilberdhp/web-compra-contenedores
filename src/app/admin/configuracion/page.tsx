import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Configuración" };

export default function AdminSettingsPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Configuración</h1>
          <div className="breadcrumb">Parámetros de negocio sin cambios de código — Fase 7</div>
        </div>
      </div>
      <EmptyState icon="⚙️" title="Configuración en construcción" text="Visibilidad de precios, monedas, impuestos, tipos de contenedor y estados configurables llegan en la Fase 7." />
    </>
  );
}
