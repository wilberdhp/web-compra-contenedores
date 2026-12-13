import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Finanzas" };

export default function AdminFinancePage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Finanzas</h1>
          <div className="breadcrumb">Facturación, pagos y gastos — Fase 9</div>
        </div>
      </div>
      <EmptyState icon="💰" title="Finanzas en construcción" text="Facturas con numeración, pagos manuales con comprobante y gastos por categoría llegan en la Fase 9." />
    </>
  );
}
