"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission, type SessionContext } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  addContainerItem, advanceShipmentStatus, createPhysicalContainer, createShipmentFromOrder,
  setContainerStatus, upsertShipmentStatusType,
} from "@/modules/logistics/service";
import type { ShipmentStatus } from "@prisma/client";

/** Server Actions de logística (F9): logistics.manage en servidor + auditoría en el servicio. */

const BACK = "/admin/logistica";

function errBack(message: string): never {
  redirect(`${BACK}?err=${encodeURIComponent(message)}`);
}
function okBack(message: string): never {
  redirect(`${BACK}?ok=${encodeURIComponent(message)}`);
}

async function guard(): Promise<SessionContext> {
  try {
    return await requirePermission("logistics.manage");
  } catch {
    errBack("403 — No tienes permiso para esta acción.");
  }
}

function handle(e: unknown): void {
  if (e instanceof AppError) errBack(`${e.code} — ${e.message}`);
  throw e;
}

const shipmentSchema = z.object({
  orderId: z.string().optional().or(z.literal("")),
  carrierId: z.string().optional().or(z.literal("")),
  etd: z.string().optional().or(z.literal("")),
  eta: z.string().optional().or(z.literal("")),
  notes: z.string().optional().or(z.literal("")),
});

export async function createShipmentAction(formData: FormData): Promise<void> {
  const ctx = await guard();
  const parsed = shipmentSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  const d = parsed.data;
  if (!d.orderId) errBack("Elegí el pedido a enviar.");
  try {
    const code = await createShipmentFromOrder(ctx, d.orderId, {
      carrierId: d.carrierId || null,
      etd: d.etd ? new Date(d.etd) : null,
      eta: d.eta ? new Date(d.eta) : null,
    });
    revalidatePath(BACK);
    revalidatePath("/portal/envios");
    okBack(`Envío ${code} creado desde el pedido (PREPARACIÓN).`);
  } catch (e) {
    handle(e);
  }
}

export async function advanceStatusAction(formData: FormData): Promise<void> {
  const ctx = await guard();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as ShipmentStatus;
  const description = String(formData.get("description") ?? "");
  const location = String(formData.get("location") ?? "");
  if (!id || !status) errBack("Datos inválidos.");
  try {
    const r = await advanceShipmentStatus(ctx, id, status, { description, location });
    revalidatePath(BACK);
    revalidatePath("/portal/envios");
    okBack(`Envío ${r.code} avanzó a ${r.status} (evento + auditoría).`);
  } catch (e) {
    handle(e);
  }
}

const containerSchema = z.object({
  containerTypeId: z.string().min(1, "Elegí el tipo de contenedor."),
  carrierId: z.string().optional().or(z.literal("")),
  loadingWarehouseId: z.string().optional().or(z.literal("")),
  shipmentId: z.string().optional().or(z.literal("")),
  containerNumber: z.string().optional().or(z.literal("")),
  sealNumber: z.string().optional().or(z.literal("")),
  bookingNumber: z.string().optional().or(z.literal("")),
  notes: z.string().optional().or(z.literal("")),
});

export async function createContainerAction(formData: FormData): Promise<void> {
  const ctx = await guard();
  const parsed = containerSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  const d = parsed.data;
  try {
    const code = await createPhysicalContainer(ctx, {
      containerTypeId: d.containerTypeId, carrierId: d.carrierId || null,
      loadingWarehouseId: d.loadingWarehouseId || null, shipmentId: d.shipmentId || null,
      containerNumber: d.containerNumber || null, sealNumber: d.sealNumber || null,
      bookingNumber: d.bookingNumber || null, notes: d.notes || null,
    });
    revalidatePath(BACK);
    okBack(`Contenedor ${code} creado (PLANNED).`);
  } catch (e) {
    handle(e);
  }
}

const containerItemSchema = z.object({
  containerId: z.string().min(1),
  companyId: z.string().optional().or(z.literal("")),
  orderId: z.string().optional().or(z.literal("")),
  description: z.string().trim().min(3, "Descripción de la carga requerida."),
  quantity: z.coerce.number().positive("Cantidad positiva."),
  volumeM3: z.coerce.number().nonnegative("Volumen no negativo."),
  weightKg: z.coerce.number().nonnegative("Peso no negativo."),
});

export async function addContainerItemAction(formData: FormData): Promise<void> {
  const ctx = await guard();
  const parsed = containerItemSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  const d = parsed.data;
  try {
    const warnings = await addContainerItem(ctx, d.containerId, {
      companyId: d.companyId || null, orderId: d.orderId || null,
      description: d.description, quantity: d.quantity, volumeM3: d.volumeM3, weightKg: d.weightKg,
    });
    revalidatePath(BACK);
    const warn = warnings.filter((w) => w.level !== "INFO").map((w) => w.message).join(" · ");
    okBack(warn ? `Carga añadida con advertencias: ${warn}` : "Carga añadida al contenedor (dentro de capacidad).");
  } catch (e) {
    handle(e);
  }
}

export async function setContainerStatusAction(formData: FormData): Promise<void> {
  const ctx = await guard();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !status) errBack("Datos inválidos.");
  try {
    await setContainerStatus(ctx, id, status);
    revalidatePath(BACK);
    okBack(`Contenedor actualizado a ${status}.`);
  } catch (e) {
    handle(e);
  }
}

const statusTypeSchema = z.object({
  code: z.enum(["PREPARATION", "CONSOLIDATION", "LOADING", "DEPARTURE", "IN_TRANSIT", "PORT_ARRIVAL", "CUSTOMS", "RELEASED", "LOCAL_DELIVERY", "DELIVERED"]),
  label: z.string().trim().min(2, "Etiqueta requerida."),
  sortOrder: z.coerce.number().int().nonnegative(),
  isActive: z.string().optional().or(z.literal("")),
});

export async function saveStatusTypeAction(formData: FormData): Promise<void> {
  const ctx = await guard();
  const parsed = statusTypeSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(parsed.error.issues[0]?.message ?? "Datos inválidos.");
  try {
    await upsertShipmentStatusType(ctx, {
      code: parsed.data.code, label: parsed.data.label,
      sortOrder: parsed.data.sortOrder, isActive: parsed.data.isActive === "on",
    });
    revalidatePath(BACK);
    okBack("Tipo de estado actualizado (flujo configurable RN-L02).");
  } catch (e) {
    handle(e);
  }
}

/** Helper para selects: clientes y pedidos enviables. */
export async function shippableOrderOptions(): Promise<Array<{ id: string; code: string; companyName: string; total: number }>> {
  const rows = await prisma.order.findMany({
    where: { status: { in: ["CONFIRMED", "PROCESSING", "IN_LOGISTICS"] }, deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { company: { select: { legalName: true, tradeName: true } } },
  });
  return rows.map((o) => ({ id: o.id, code: o.code, companyName: o.company.tradeName ?? o.company.legalName, total: Number(o.total) }));
}
