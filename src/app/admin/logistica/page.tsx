import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Logística" };

export default function AdminLogisticsPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Logística</h1>
          <div className="breadcrumb">Contenedores físicos, planes de carga y envíos — Fase 9</div>
        </div>
      </div>
      <EmptyState icon="🚢" title="Logística en construcción" text="Contenedores físicos (sello/booking), consolidación multi-cliente y eventos de envío llegan en la Fase 9." />
    </>
  );
}
