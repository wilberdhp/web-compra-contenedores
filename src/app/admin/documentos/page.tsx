import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/session";
import { formatDateTime } from "@/lib/money";
import { listDocuments } from "@/modules/documents/service";
import { softDeleteDocumentAction, uploadDocumentAction } from "@/modules/finance/actions";
import { AdminAlerts } from "@/components/admin/alerts";
import type { DocumentType } from "@prisma/client";

export const metadata: Metadata = { title: "Documentos" };

const DOC_TYPES: DocumentType[] = ["QUOTATION", "INVOICE", "PAYMENT_RECEIPT", "PURCHASE_ORDER", "PACKING_LIST", "BILL_OF_LADING", "CERTIFICATE", "CUSTOMS_DOC", "OTHER"];

/** Centro documental (F9, RN-D01…D03): binarios en storage S3-compatible, metadatos en BD, acceso por nivel y empresa, descarga vía handler firmado (nunca URL pública). */
export default async function AdminDocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string; type?: string; companyId?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requirePermission("documents.read");
  const [docs, companies, shipments, invoices, orders, purchaseOrders] = await Promise.all([
    listDocuments(ctx, { type: sp.type as DocumentType | undefined, companyId: sp.companyId || undefined }),
    prisma.company.findMany({ where: { status: "APPROVED" }, select: { id: true, legalName: true, tradeName: true }, orderBy: { legalName: "asc" } }),
    prisma.shipment.findMany({ select: { id: true, code: true }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.invoice.findMany({ select: { id: true, code: true }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.order.findMany({ select: { id: true, code: true }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.purchaseOrder.findMany({ select: { id: true, code: true }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Documentos</h1>
          <div className="breadcrumb">RN-D01: binarios en storage, metadatos versionados en BD · RN-D02: descarga solo por handler con control de acceso (404 para ajenos) · RN-D03: tipos y asociaciones</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <div className="panel">
        <b className="text-[15px]">Subir documento</b>
        <form action={uploadDocumentAction} className="mt-3 grid gap-2">
          <div className="grid gap-2 md:grid-cols-3 max-md:grid-cols-1">
            <label className="grid gap-1 text-xs text-muted">Tipo (RN-D03)
              <select name="type" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                {DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted">Nivel de acceso (RN-D02)
              <select name="accessLevel" required className="rounded-sm border border-line px-2.5 py-2 text-sm">
                <option value="INTERNAL">INTERNAL — solo interno</option>
                <option value="CUSTOMER">CUSTOMER — visible a la empresa asociada</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted">Empresa asociada
              <select name="companyId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                <option value="">—</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.tradeName ?? c.legalName}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted">Nombre
              <input name="name" placeholder="Packing list SHT-2026-001" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
            </label>
            <label className="grid gap-1 text-xs text-muted">Envío
              <select name="shipmentId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                <option value="">—</option>
                {shipments.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted">Factura
              <select name="invoiceId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                <option value="">—</option>
                {invoices.map((i) => <option key={i.id} value={i.id}>{i.code}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted">Pedido
              <select name="orderId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                <option value="">—</option>
                {orders.map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted">OC
              <select name="purchaseOrderId" className="rounded-sm border border-line px-2.5 py-2 text-sm">
                <option value="">—</option>
                {purchaseOrders.map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted">Archivo (≤ 20 MB)
              <input type="file" name="file" required className="text-xs" />
            </label>
          </div>
          <button className="btn btn-primary w-fit" type="submit">Subir (versiona v1)</button>
        </form>
      </div>

      <div className="panel mt-5 p-0">
        <div className="p-4 pb-0">
          <b className="text-[15px]">Documentos ({docs.length})</b>
          <form method="get" className="mt-2 flex flex-wrap gap-2">
            <select name="type" defaultValue={sp.type ?? ""} className="rounded-sm border border-line px-2.5 py-1.5 text-sm">
              <option value="">Todos los tipos</option>
              {DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select name="companyId" defaultValue={sp.companyId ?? ""} className="rounded-sm border border-line px-2.5 py-1.5 text-sm">
              <option value="">Todas las empresas</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.tradeName ?? c.legalName}</option>)}
            </select>
            <button className="btn btn-ghost btn-sm" type="submit">Filtrar</button>
          </form>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead><tr className="text-left text-xs text-muted"><th className="p-3">Nombre</th><th className="p-3">Tipo</th><th className="p-3">Acceso</th><th className="p-3">Asociado a</th><th className="p-3">v.</th><th className="p-3">Tamaño</th><th className="p-3">Subido</th><th className="p-3">Acciones</th></tr></thead>
            <tbody>
              {docs.length === 0 ? <tr><td colSpan={8} className="p-4 text-sm text-muted">Sin documentos con este filtro.</td></tr> : null}
              {docs.map((d) => (
                <tr key={d.id} className="border-t border-line">
                  <td className="p-3"><b>{d.name}</b><span className="block text-[11px] text-muted">{d.uploader ?? "sistema"}</span></td>
                  <td><span className="badge badge-neutral">{d.type}</span></td>
                  <td><span className={`badge ${d.accessLevel === "CUSTOMER" ? "badge-ok" : "badge-warn"}`}>{d.accessLevel}</span></td>
                  <td className="text-xs text-muted num">{d.companyName ?? "—"}{d.shipmentCode ? ` · ${d.shipmentCode}` : ""}{d.invoiceCode ? ` · ${d.invoiceCode}` : ""}{d.orderCode ? ` · ${d.orderCode}` : ""}{d.purchaseOrderCode ? ` · ${d.purchaseOrderCode}` : ""}</td>
                  <td className="num">v{d.version}</td>
                  <td className="num text-xs">{d.sizeBytes ? `${Math.round(d.sizeBytes / 1024)} KB` : "—"}</td>
                  <td className="text-xs text-muted whitespace-nowrap">{formatDateTime(d.createdAt)}</td>
                  <td className="p-3">
                    <div className="flex gap-1.5">
                      <a className="btn btn-ghost btn-sm" href={`/api/documents/${d.id}/download`}>Descargar</a>
                      <form action={softDeleteDocumentAction}><input type="hidden" name="id" value={d.id} /><button className="btn btn-danger btn-sm" type="submit">Archivar</button></form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
