import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Clientes y empresas" };

export default function AdminCustomersPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Clientes y empresas</h1>
          <div className="breadcrumb">Aprobación de empresas y aislamiento por empresa — Fase 4</div>
        </div>
      </div>
      <EmptyState icon="🏢" title="Gestión de clientes en construcción" text="La revisión y aprobación de empresas registradas llega con la Fase 4." />
    </>
  );
}
