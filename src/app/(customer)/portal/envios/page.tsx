import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Seguimiento de envíos" };

export default function ShipmentsPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Seguimiento de envíos</h1>
          <div className="breadcrumb">Solo la información de tus pedidos — aislamiento por empresa (Fase 9)</div>
        </div>
      </div>
      <EmptyState icon="🚚" title="Sin envíos" text="Cuando un pedido entre en logística aparecerá aquí con su línea de tiempo de eventos." />
    </>
  );
}
