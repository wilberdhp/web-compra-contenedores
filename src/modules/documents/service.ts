import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import type { SessionContext } from "@/lib/session";
import { can } from "@/lib/permissions";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { buildQuotationPdf, type QuotationPdfData } from "./pdf";
import { enqueuePdf, registerPdfHandler } from "@/lib/queue";

/**
 * Documentos generados por el sistema (RN-Q03): el PDF de la cotización se
 * produce en el worker de la cola `pdf`, se guarda en disco y queda registrado
 * como `Document` con acceso controlado (CUSTOMER: solo la empresa dueña;
 * INTERNAL: solo roles internos con `documents.read`).
 */

const STORAGE_ROOT = path.join(process.cwd(), "storage", "documents");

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
