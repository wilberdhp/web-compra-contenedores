import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Facturas y pagos" };

export default function InvoicesPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Facturas y pagos</h1>
          <div className="breadcrumb">Pagos por transferencia con comprobante — saldos recalculados (Fase 9)</div>
        </div>
      </div>
      <EmptyState icon="💳" title="Sin facturas" text="Las facturas aparecerán cuando se emitan para tus pedidos." />
    </>
  );
}
