import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Pedidos" };

export default function AdminOrdersPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Pedidos</h1>
          <div className="breadcrumb">Máquina de estados con historial y permisos — Fase 6</div>
        </div>
      </div>
      <EmptyState icon="📦" title="Gestión de pedidos en construcción" text="Las transiciones de estado, notas internas e historial completo llegan con la Fase 6." />
    </>
  );
}
