import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Pedidos" };

/** Fase 4: listado real con aislamiento por empresa (RN-U02). */
export default function OrdersPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mis pedidos</h1>
          <div className="breadcrumb">Solicitudes formales con historial de estados (Fase 6)</div>
        </div>
      </div>
      <EmptyState icon="📦" title="Sin pedidos todavía" text="Cuando crees tu primer pedido aparecerá aquí con su línea de tiempo de estados." />
    </>
  );
}
