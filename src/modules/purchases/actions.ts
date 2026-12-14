"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission, type SessionContext } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { createManualPurchaseOrder, createPurchaseOrderFromOrder, receivePurchaseOrder, setPurchaseOrderStatus } from "@/modules/purchases/service";
import type { PurchaseLineInput } from "@/modules/purchases/service";

/** Server Actions de compras (F8): permiso purchases.manage verificado en servidor + auditoría en el servicio. */

const BACK = "/admin/compras";

function errBack(message: string): never {
  redirect(`${BACK}?err=${encodeURIComponent(message)}`);
}
function okBack(message: string): never {
  redirect(`${BACK}?ok=${encodeURIComponent(message)}`);
}

async function guard(): Promise<SessionContext> {
  try {
    return await requirePermission("purchases.manage");
  } catch {
    errBack("403 — No tienes permiso para esta acción.");
  }
}

function handle(e: unknown): void {
  if (e instanceof AppError) errBack(`${e.code} — ${e.message}`);
  throw e;
}

const fromOrderSchema = z.object({
  orderId: z.string().min(1),
  supplierId: z.string().min(1, "Elegí un proveedor."),
  warehouseId: z.string().optional().or(z.literal("")),
  expectedDate: z.string().optional().or(z.literal("")),
});

export async function createFromOrderAction(formData: FormData): Promise<void> {
  await guard();
  const parsed = fromOrderSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  try {
    const ctx = await requirePermission("purchases.manage");
    const code = await createPurchaseOrderFromOrder(ctx, parsed.data.orderId, parsed.data.supplierId, {
      warehouseId: parsed.data.warehouseId || null,
      expectedDate: parsed.data.expectedDate ? new Date(parsed.data.expectedDate) : null,
    });
    revalidatePath(BACK);
    okBack(`OC ${code} creada desde el pedido (en DRAFT; enviála y confirmála al proveedor).`);
  } catch (e) {
    handle(e);
  }
}

const manualSchema = z.object({
  supplierId: z.string().min(1, "Elegí un proveedor."),
  warehouseId: z.string().optional().or(z.literal("")),
  expectedDate: z.string().optional().or(z.literal("")),
  notes: z.string().optional().or(z.literal("")),
  productId1: z.string().min(1, "La línea 1 exige producto."),
  quantity1: z.coerce.number().positive("La línea 1 exige cantidad positiva."),
  unitCost1: z.coerce.number().nonnegative().optional().or(z.literal("")),
  productId2: z.string().optional().or(z.literal("")),
  quantity2: z.coerce.number().positive().optional(),
  unitCost2: z.coerce.number().nonnegative().optional().or(z.literal("")),
  productId3: z.string().optional().or(z.literal("")),
  quantity3: z.coerce.number().positive().optional(),
  unitCost3: z.coerce.number().nonnegative().optional().or(z.literal("")),
});

export async function createManualAction(formData: FormData): Promise<void> {
  await guard();
  const parsed = manualSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  const d = parsed.data;
  const lines = [1, 2, 3]
    .map((n) => ({
      productId: d[`productId${n}` as "productId1"],
      quantity: d[`quantity${n}` as "quantity1"],
      unitCost: d[`unitCost${n}` as "unitCost1"] === "" || d[`unitCost${n}` as "unitCost1"] === undefined ? undefined : Number(d[`unitCost${n}` as "unitCost1"]),
    }))
    .filter((l) => l.productId && l.quantity);
  try {
    const ctx = await requirePermission("purchases.manage");
    const code = await createManualPurchaseOrder(ctx, d.supplierId, lines as Array<{ productId: string; quantity: number; unitCost?: number }>, {
      warehouseId: d.warehouseId || null,
      expectedDate: d.expectedDate ? new Date(d.expectedDate) : null,
      notes: d.notes || undefined,
    });
    revalidatePath(BACK);
    okBack(`OC manual ${code} creada en DRAFT.`);
  } catch (e) {
    handle(e);
  }
}

export async function setPurchaseStatusAction(formData: FormData): Promise<void> {
  const ctx = await guard();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !["SENT", "CONFIRMED", "CANCELLED", "CLOSED"].includes(status)) errBack("Datos inválidos.");
  try {
    await setPurchaseOrderStatus(ctx, id, status as "SENT" | "CONFIRMED" | "CANCELLED" | "CLOSED");
    revalidatePath(BACK);
    okBack(`OC actualizada a ${status} (auditada).`);
  } catch (e) {
    handle(e);
  }
}

/** Recepción por línea: inputs rec_<itemId> / dam_<itemId> (RN-P03). */
export async function receivePurchaseAction(formData: FormData): Promise<void> {
  const ctx = await guard();
  const id = String(formData.get("id") ?? "");
  if (!id) errBack("Falta el identificador de la OC.");
  const locationId = String(formData.get("locationId") ?? "") || null;
  const lines: PurchaseLineInput[] = [];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("itemId_")) continue;
    const itemId = String(value);
    const received = Number(formData.get(`rec_${itemId}`) ?? 0);
    const damaged = Number(formData.get(`dam_${itemId}`) ?? 0);
    lines.push({ itemId, received, damaged });
  }
  try {
    const result = await receivePurchaseOrder(ctx, id, lines, { locationId });
    revalidatePath(BACK);
    revalidatePath("/admin/inventario");
    okBack(`Recepción registrada: ${result.receivedUnits} unit. a stock, ${result.damagedUnits} dañadas — OC en ${result.status}.`);
  } catch (e) {
    handle(e);
  }
}
