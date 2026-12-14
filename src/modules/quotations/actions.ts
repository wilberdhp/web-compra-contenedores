"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getSessionContext } from "@/lib/session";
import { AppError } from "@/lib/errors";
import {
  acceptQuotation, addQuotationLine, cancelQuotation, createQuotationDraft,
  issueProposal, rejectQuotation, removeQuotationLine, updateQuotationLine,
} from "@/modules/quotations/service";

/**
 * Server Actions de cotizaciones (RN-Q01…Q05). Los permisos internos y la
 * pertenencia de la empresa se validan en el servicio.
 */

function back(base: string, id: string, ok?: string, err?: string): never {
  const qs = new URLSearchParams({ ...(ok ? { ok } : {}), ...(err ? { err } : {}) });
  redirect(`${base}${id ? `/${id}` : ""}?${qs.toString()}`);
}

function handle(e: unknown, base: string, id: string): never {
  if (e instanceof AppError) back(base, id, undefined, `${e.code} — ${e.message}`);
  throw e;
}

async function requirePortalCtx(next: string) {
  const ctx = await getSessionContext();
  if (!ctx) redirect(`/login?next=${encodeURIComponent(next)}`);
  return ctx;
}

const itemSchema = z.object({
  productId: z.string().min(1),
  unitType: z.enum(["UNIT", "BOX", "PACKAGE", "BULK"]),
  quantity: z.coerce.number().positive("Cantidad inválida"),
});

// ── Portal del cliente (RN-Q05) ──

export async function acceptQuotationAction(formData: FormData): Promise<void> {
  const id = String(formData.get("quotationId") ?? "");
  const base = "/portal/cotizaciones";
  const ctx = await requirePortalCtx(`${base}/${id}`);
  try {
    const r = await acceptQuotation(ctx, id);
    back(base, id, `Propuesta aceptada — se generó el pedido ${r.orderCode} pendiente de tu confirmación (snapshot congelado RN-Q04).`);
  } catch (e) {
    handle(e, base, id);
  }
}

export async function rejectQuotationAction(formData: FormData): Promise<void> {
  const id = String(formData.get("quotationId") ?? "");
  const base = "/portal/cotizaciones";
  const ctx = await requirePortalCtx(`${base}/${id}`);
  try {
    await rejectQuotation(ctx, id, String(formData.get("reason") ?? ""));
    back(base, id, "Propuesta rechazada (auditada y notificada al equipo comercial).");
  } catch (e) {
    handle(e, base, id);
  }
}

// ── Panel administrativo (RN-Q01/Q02/Q03) ──

const draftSchema = z.object({
  companyId: z.string().min(1, "Elegí la empresa cliente"),
  orderId: z.string().optional().or(z.literal("")),
  conditions: z.string().trim().max(500).optional().or(z.literal("")),
  validUntilDays: z.coerce.number().int().min(0).max(180).optional(),
  itemsJson: z.string().min(2, "Agregá al menos una línea"),
});

export async function createQuotationDraftAction(formData: FormData): Promise<void> {
  const base = "/admin/cotizaciones";
  const ctx = await requirePortalCtx(base);
  const parsed = draftSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) back(base, "", undefined, parsed.error.issues[0]?.message ?? "Datos inválidos");
  let items: Array<{ productId: string; unitType: "UNIT" | "BOX" | "PACKAGE" | "BULK"; quantity: number }>;
  try {
    items = JSON.parse(parsed.data.itemsJson) as typeof items;
  } catch {
    back(base, "", undefined, "Formato de líneas inválido.");
  }
  if (!Array.isArray(items) || items.length === 0) back(base, "", undefined, "Agregá al menos una línea.");
  try {
    const id = await createQuotationDraft(ctx, {
      companyId: parsed.data.companyId,
      orderId: parsed.data.orderId || null,
      conditions: parsed.data.conditions || null,
      validUntilDays: parsed.data.validUntilDays ?? null,
      items,
    });
    back(base, id, "Borrador de cotización creado (DRAFT) con precios de la lista asignada (RN-C06).");
  } catch (e) {
    handle(e, base, "");
  }
}

export async function addQuotationLineAction(formData: FormData): Promise<void> {
  const id = String(formData.get("quotationId") ?? "");
  const base = "/admin/cotizaciones";
  const ctx = await requirePortalCtx(`${base}/${id}`);
  const parsed = itemSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) back(base, id, undefined, parsed.error.issues[0]?.message ?? "Datos inválidos");
  try {
    await addQuotationLine(ctx, id, parsed.data.productId, parsed.data.unitType, parsed.data.quantity,
      Number(formData.get("discountPct") ?? 0));
    back(base, id, "Línea agregada (totales recalculados en servidor).");
  } catch (e) {
    handle(e, base, id);
  }
}

export async function updateQuotationLineAction(formData: FormData): Promise<void> {
  const id = String(formData.get("quotationId") ?? "");
  const base = "/admin/cotizaciones";
  const ctx = await requirePortalCtx(`${base}/${id}`);
  const quantity = Number(formData.get("quantity"));
  const discount = formData.get("discountPct");
  if (!Number.isFinite(quantity) || quantity <= 0) back(base, id, undefined, "Cantidad inválida.");
  try {
    await updateQuotationLine(ctx, id, String(formData.get("itemId") ?? ""), quantity,
      discount !== null && discount !== "" && discount !== undefined ? Number(discount) : undefined);
    back(base, id, "Línea actualizada.");
  } catch (e) {
    handle(e, base, id);
  }
}

export async function removeQuotationLineAction(formData: FormData): Promise<void> {
  const id = String(formData.get("quotationId") ?? "");
  const base = "/admin/cotizaciones";
  const ctx = await requirePortalCtx(`${base}/${id}`);
  try {
    await removeQuotationLine(ctx, id, String(formData.get("itemId") ?? ""));
    back(base, id, "Línea eliminada.");
  } catch (e) {
    handle(e, base, id);
  }
}

export async function issueProposalAction(formData: FormData): Promise<void> {
  const id = String(formData.get("quotationId") ?? "");
  const base = "/admin/cotizaciones";
  const ctx = await requirePortalCtx(`${base}/${id}`);
  const days = Number(formData.get("validUntilDays") ?? 15);
  const conditions = String(formData.get("conditions") ?? "").trim();
  try {
    const r = await issueProposal(ctx, id, {
      validUntilDays: Number.isFinite(days) && days > 0 ? days : undefined,
      conditions: conditions || undefined,
    });
    back(base, id, `Propuesta ${r.code} emitida y notificada (PDF en cola ${r.pdfQueued}).`);
  } catch (e) {
    handle(e, base, id);
  }
}

export async function cancelQuotationAction(formData: FormData): Promise<void> {
  const id = String(formData.get("quotationId") ?? "");
  const base = "/admin/cotizaciones";
  const ctx = await requirePortalCtx(`${base}/${id}`);
  try {
    await cancelQuotation(ctx, id, String(formData.get("reason") ?? ""));
    back(base, id, "Cotización cancelada (auditada).");
  } catch (e) {
    handle(e, base, id);
  }
}
