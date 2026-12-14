"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission, type SessionContext } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { adjustStock } from "@/modules/inventory/service";
import type { MovementReferenceType, StockMovementType } from "@prisma/client";

/** Server Actions de inventario (F8): inventory.manage / warehouses.manage en servidor + auditoría. */

const BACK = "/admin/inventario";

function errBack(message: string): never {
  redirect(`${BACK}?err=${encodeURIComponent(message)}`);
}
function okBack(message: string): never {
  redirect(`${BACK}?ok=${encodeURIComponent(message)}`);
}

async function guard(permission: "inventory.manage" | "warehouses.manage"): Promise<SessionContext> {
  try {
    return await requirePermission(permission);
  } catch {
    errBack("403 — No tienes permiso para esta acción.");
  }
}

function handle(e: unknown): void {
  if (e instanceof AppError) errBack(`${e.code} — ${e.message}`);
  throw e;
}

const movementSchema = z.object({
  type: z.enum(["IN", "OUT", "TRANSFER", "ADJUSTMENT", "DAMAGE"]),
  productId: z.string().min(1, "Elegí el producto."),
  warehouseId: z.string().min(1, "Elegí el almacén."),
  toWarehouseId: z.string().optional().or(z.literal("")),
  locationId: z.string().optional().or(z.literal("")),
  quantity: z.coerce.number().positive("La cantidad debe ser positiva."),
  unitCost: z.coerce.number().nonnegative().optional().or(z.literal("")),
  reason: z.string().optional().or(z.literal("")),
});

export async function recordMovementAction(formData: FormData): Promise<void> {
  const ctx = await guard("inventory.manage");
  const parsed = movementSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  const d = parsed.data;
  const isTransfer = d.type === "TRANSFER";
  if (isTransfer && !d.toWarehouseId) errBack("La transferencia exige almacén destino.");
  if (["ADJUSTMENT", "OUT", "DAMAGE"].includes(d.type) && !d.reason?.trim()) {
    errBack("Salidas, daños y ajustes exigen motivo (RN-I02).");
  }
  const refType: MovementReferenceType = d.type === "ADJUSTMENT" ? "ADJUSTMENT" : "MANUAL";
  try {
    await adjustStock(ctx, {
      type: d.type as StockMovementType,
      productId: d.productId,
      warehouseId: d.warehouseId,
      toWarehouseId: isTransfer ? d.toWarehouseId : null,
      fromLocationId: ["IN", "ADJUSTMENT"].includes(d.type) ? null : d.locationId || null,
      toLocationId: ["IN", "ADJUSTMENT"].includes(d.type) ? d.locationId || null : null,
      quantity: d.quantity,
      unitCost: d.unitCost ? Number(d.unitCost) : null,
      reason: d.reason || null,
      referenceType: refType,
      referenceId: null,
    });
    revalidatePath(BACK);
    okBack(`Movimiento ${d.type} de ${d.quantity} unit. registrado (libro mayor + auditoría).`);
  } catch (e) {
    handle(e);
  }
}

const warehouseSchema = z.object({
  code: z.string().trim().min(2, "Código de almacén requerido.").max(12),
  name: z.string().trim().min(3, "Nombre requerido."),
  country: z.string().trim().min(2, "País requerido."),
  city: z.string().trim().optional().or(z.literal("")),
  address: z.string().trim().optional().or(z.literal("")),
});

export async function createWarehouseAction(formData: FormData): Promise<void> {
  await guard("warehouses.manage");
  const parsed = warehouseSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  try {
    await prisma.warehouse.create({ data: { ...parsed.data, city: parsed.data.city || null, address: parsed.data.address || null } });
    revalidatePath(BACK);
    okBack("Almacén creado.");
  } catch (e) {
    if (e instanceof Error && e.message.includes("Unique")) errBack("Ya existe un almacén con ese código.");
    handle(e);
  }
}

const locationSchema = z.object({
  warehouseId: z.string().min(1, "Elegí el almacén."),
  code: z.string().trim().min(2, "Código de ubicación requerido (p. ej. A-03-B).").max(16),
  capacityM3: z.coerce.number().nonnegative().optional().or(z.literal("")),
});

export async function createLocationAction(formData: FormData): Promise<void> {
  await guard("warehouses.manage");
  const parsed = locationSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  try {
    await prisma.warehouseLocation.create({
      data: {
        warehouseId: parsed.data.warehouseId, code: parsed.data.code,
        capacityM3: parsed.data.capacityM3 ? Number(parsed.data.capacityM3) : null,
      },
    });
    revalidatePath(BACK);
    okBack("Ubicación creada.");
  } catch (e) {
    if (e instanceof Error && e.message.includes("Unique")) errBack("Ya existe esa ubicación en el almacén.");
    handle(e);
  }
}
