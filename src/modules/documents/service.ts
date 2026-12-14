import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import type { SessionContext } from "@/lib/session";
import { can } from "@/lib/permissions";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { randomUUID as cryptoRandomUUID } from "node:crypto";
import { buildQuotationPdf, type QuotationPdfData } from "./pdf";
import type { DocumentType, DocumentAccess } from "@prisma/client";
import { enqueuePdf, registerPdfHandler } from "@/lib/queue";
import { writeAudit } from "@/modules/audit/service";

/**
 * Documentos generados por el sistema (RN-Q03): el PDF de la cotización se
 * produce en el worker de la cola `pdf`, se guarda en disco y queda registrado
 * como `Document` con acceso controlado (CUSTOMER: solo la empresa dueña;
 * INTERNAL: solo roles internos con `documents.read`).
 */

const STORAGE_ROOT = path.join(process.cwd(), "storage", "documents");
const crypto = { randomUUID: cryptoRandomUUID };

export async function storeQuotationPdf(quotationId: string): Promise<{ documentId: string; storageKey: string } | null> {
  const q = await prisma.quotation.findUnique({
    where: { id: quotationId },
    include: {
      items: { orderBy: { createdAt: "asc" } },
      company: { select: { tradeName: true, legalName: true, taxId: true } },
    },
  });
  if (!q) return null;

  const UNIT: Record<string, string> = { UNIT: "unid", BOX: "caja", PACKAGE: "pack", BULK: "bulto" };
  const data: QuotationPdfData = {
    code: q.code,
    companyName: q.company.tradeName ?? q.company.legalName,
    companyTaxId: q.company.taxId,
    status: q.status,
    currencyCode: q.currencyCode,
    issueDate: new Intl.DateTimeFormat("es", { dateStyle: "medium" }).format(q.sentAt ?? q.createdAt),
    validUntil: q.validUntil ? new Intl.DateTimeFormat("es", { dateStyle: "medium" }).format(q.validUntil) : null,
    conditions: q.conditions,
    subtotal: Number(q.subtotal), discountTotal: Number(q.discountTotal),
    extraCharges: Number(q.extraCharges), taxTotal: Number(q.taxTotal), total: Number(q.total),
    volumeM3: Number(q.volumeM3), weightKg: Number(q.weightKg),
    items: q.items.map((i) => ({
      sku: i.skuSnapshot, name: i.nameSnapshot,
      unit: `${UNIT[i.unitType] ?? i.unitType} x${i.unitsPerPack}`,
      quantity: Number(i.quantity), unitPrice: Number(i.unitPrice),
      discountPct: Number(i.discountPct), taxRatePct: Number(i.taxRatePct),
      lineTotal: Number(i.lineTotal),
    })),
  };

  const bytes = await buildQuotationPdf(data);
  const storageKey = `${q.code}.pdf`;
  const { writeFile, mkdir } = await import("node:fs/promises");
  await mkdir(STORAGE_ROOT, { recursive: true });
  await writeFile(path.join(STORAGE_ROOT, storageKey), bytes);

  const existing = await prisma.document.findFirst({ where: { quotationId, type: "QUOTATION", deletedAt: null } });
  if (existing) {
    const version = existing.version + 1;
    const doc = await prisma.document.update({
      where: { id: existing.id },
      data: { storageKey, sizeBytes: bytes.byteLength, version, updatedAt: new Date() },
    });
    await prisma.documentVersion.create({
      data: { documentId: doc.id, version, storageKey, sizeBytes: bytes.byteLength, note: `Reenvío de propuesta ${q.code}` },
    });
    return { documentId: doc.id, storageKey };
  }
  const doc = await prisma.document.create({
    data: {
      type: "QUOTATION", name: `${q.code}.pdf`, storageKey, mimeType: "application/pdf",
      sizeBytes: bytes.byteLength, accessLevel: "CUSTOMER", companyId: q.companyId,
      quotationId, generatedBySystem: true,
    },
  });
  await prisma.documentVersion.create({
    data: { documentId: doc.id, version: 1, storageKey, sizeBytes: bytes.byteLength, note: `Propuesta ${q.code}` },
  });
  return { documentId: doc.id, storageKey };
}

// Worker de la cola pdf (RN-Q03)
registerPdfHandler("QUOTATION", async (job) => {
  await storeQuotationPdf(job.refId);
});

export function queueQuotationPdf(quotationId: string): Promise<"bullmq" | "inprocess"> {
  return enqueuePdf({ kind: "QUOTATION", refId: quotationId });
}

/** Lectura con control de acceso: cliente → solo documentos CUSTOMER de su empresa. */
export async function readDocumentFile(ctx: SessionContext, documentId: string): Promise<{ name: string; mime: string; bytes: Buffer }> {
  const doc = await prisma.document.findUnique({ where: { id: documentId } });
  if (!doc || doc.deletedAt) throw new AppError("NOT_FOUND", "El documento no existe.");
  const internal = ctx.companyId === null;
  if (doc.accessLevel === "INTERNAL") {
    if (!internal || !can(ctx.roles, "documents.read")) {
      throw new AppError("FORBIDDEN", "El documento es de uso interno.");
    }
  } else {
    const allowed = (internal && can(ctx.roles, "documents.read")) || (ctx.companyId !== null && doc.companyId === ctx.companyId);
    if (!allowed) throw new AppError("FORBIDDEN", "No tenés acceso a este documento.");
  }
  const safeName = path.basename(doc.storageKey); // sin path traversal
  const bytes = await readFile(path.join(STORAGE_ROOT, safeName));
  return { name: doc.name, mime: doc.mimeType ?? "application/octet-stream", bytes };
}

/** Centro documental (RN-D01/D03): subida manual con metadatos y primera versión. */
export async function saveUploadedDocument(
  ctx: SessionContext,
  input: {
    file: File;
    type: DocumentType;
    name?: string;
    accessLevel?: DocumentAccess;
    companyId?: string | null;
    orderId?: string | null;
    quotationId?: string | null;
    shipmentId?: string | null;
    invoiceId?: string | null;
    purchaseOrderId?: string | null;
  },
): Promise<{ documentId: string; storageKey: string }> {
  if (!can(ctx.roles, "documents.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite subir documentos.");
  if (!input.file || input.file.size === 0) throw new AppError("BUSINESS_RULE", "Adjunta un archivo válido.");
  if (input.file.size > 20 * 1024 * 1024) throw new AppError("BUSINESS_RULE", "El archivo supera 20 MB.");
  await mkdir(STORAGE_ROOT, { recursive: true });
  const ext = path.extname(input.file.name).slice(0, 10).replace(/[^.a-zA-Z0-9]/g, "");
  const storageKey = `${crypto.randomUUID()}${ext}`;
  const bytes = Buffer.from(await input.file.arrayBuffer());
  await writeFile(path.join(STORAGE_ROOT, path.basename(storageKey)), bytes);
  const doc = await prisma.document.create({
    data: {
      type: input.type,
      name: input.name?.trim() || input.file.name,
      storageKey, mimeType: input.file.type || "application/octet-stream",
      sizeBytes: bytes.length, version: 1,
      accessLevel: input.accessLevel ?? "INTERNAL",
      companyId: input.companyId ?? null, orderId: input.orderId ?? null,
      quotationId: input.quotationId ?? null, shipmentId: input.shipmentId ?? null,
      invoiceId: input.invoiceId ?? null, purchaseOrderId: input.purchaseOrderId ?? null,
      uploadedById: ctx.user.id, generatedBySystem: false,
    },
  });
  await prisma.documentVersion.create({
    data: { documentId: doc.id, version: 1, storageKey, sizeBytes: bytes.length, note: "Carga inicial" },
  });
  await writeAudit(ctx, {
    action: "documents.uploaded", entityType: "document", entityId: doc.id,
    after: { type: input.type, name: doc.name, sizeBytes: bytes.length, accessLevel: doc.accessLevel, companyId: input.companyId ?? null },
  });
  return { documentId: doc.id, storageKey };
}

/** Listado del centro documental con filtros (RN-D03). Cliente: solo lo suyo. */
export async function listDocuments(
  ctx: SessionContext,
  filters?: { type?: DocumentType; companyId?: string; shipmentId?: string; invoiceId?: string },
): Promise<Array<{ id: string; type: string; name: string; accessLevel: string; sizeBytes: number | null; version: number; createdAt: Date; companyName: string | null; shipmentCode: string | null; invoiceCode: string | null; orderCode: string | null; purchaseOrderCode: string | null; uploader: string | null }>> {
  const isCustomer = ctx.companyId !== null;
  if (!isCustomer && !can(ctx.roles, "documents.read")) throw new AppError("FORBIDDEN", "Tu rol no permite ver documentos.");
  const rows = await prisma.document.findMany({
    where: {
      deletedAt: null,
      ...(isCustomer ? { companyId: ctx.companyId } : {}),
      ...(filters?.type ? { type: filters.type } : {}),
      ...(filters?.companyId && !isCustomer ? { companyId: filters.companyId } : {}),
      ...(filters?.shipmentId ? { shipmentId: filters.shipmentId } : {}),
      ...(filters?.invoiceId ? { invoiceId: filters.invoiceId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 120,
    include: {
      company: { select: { legalName: true, tradeName: true } },
      shipment: { select: { code: true } },
      invoice: { select: { code: true } },
      order: { select: { code: true } },
      purchaseOrder: { select: { code: true } },
      uploadedBy: { select: { name: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id, type: r.type, name: r.name, accessLevel: r.accessLevel,
    sizeBytes: r.sizeBytes, version: r.version, createdAt: r.createdAt,
    companyName: r.company?.tradeName ?? r.company?.legalName ?? null,
    shipmentCode: r.shipment?.code ?? null, invoiceCode: r.invoice?.code ?? null,
    orderCode: r.order?.code ?? null, purchaseOrderCode: r.purchaseOrder?.code ?? null,
    uploader: r.uploadedBy?.name ?? null,
  }));
}
