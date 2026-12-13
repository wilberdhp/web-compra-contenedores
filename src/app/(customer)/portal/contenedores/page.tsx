import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Contenedores comerciales" };

export default function ContainersPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Contenedores comerciales</h1>
          <div className="breadcrumb">Borradores de compra por volumen — no son contenedores marítimos (Fase 5)</div>
        </div>
      </div>
      <EmptyState icon="🚢" title="Sin contenedores comerciales" text="Crea un borrador, agrupa productos y calcula la ocupación del contenedor." />
    </>
  );
}
