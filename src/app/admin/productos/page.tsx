import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Productos" };

export default function AdminProductsPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Productos</h1>
          <div className="breadcrumb">CRUD con unidades comerciales, volúmenes y mínimos — Fase 3</div>
        </div>
      </div>
      <EmptyState icon="🏷️" title="Catálogo en construcción" text="El CRUD de productos (unidades comerciales, equivalencias, imágenes, variantes y listas de precios) llega con la Fase 3." />
    </>
  );
}
