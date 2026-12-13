import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Inventario" };

export default function AdminInventoryPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Inventario</h1>
          <div className="breadcrumb">Libro mayor de movimientos — Fase 8</div>
        </div>
      </div>
      <EmptyState icon="📐" title="Inventario en construcción" text="Existencias por almacén/ubicación y movimientos con transacción atómica llegan en la Fase 8." />
    </>
  );
}
