"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getSessionContext } from "@/lib/session";
import { can } from "@/lib/permissions";
import {
  addContainerItem, archiveContainer, createContainer, duplicateContainer,
  removeContainerItem, renameContainer, updateContainerItem, ContainerError,
} from "@/modules/containers/service";

/**
 * Server Actions del constructor de contenedores comerciales (RN-B06).
 * La pertenencia se verifica en el servicio (assertContainerAccess → anti-IDOR).
 */

function errBack(back: string, message: string): never {
  redirect(`${back}?err=${encodeURIComponent(message)}`);
}
function okBack(back: string, message: string): never {
  redirect(`${back}?ok=${encodeURIComponent(message)}`);
}

async function requireContainerSession(back: string) {
  const ctx = await getSessionContext();
  if (!ctx) redirect(`/login?next=${encodeURIComponent(back)}`);
  if (!can(ctx.roles, "containers.use")) {
    errBack(back, "403 — Tu rol no permite usar contenedores comerciales.");
  }
  return ctx;
}

function handle(e: unknown, back: string): never {
  if (e instanceof ContainerError) errBack(back, e.message);
  throw e;
}

const createSchema = z.object({
  name: z.string().trim().min(3, "Nombre del borrador: mínimo 3 caracteres").max(120),
  containerTypeId: z.string().min(1, "Elegí un tipo de contenedor"),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

export async function createContainerAction(formData: FormData): Promise<void> {
  const back = "/portal/contenedores";
  const ctx = await requireContainerSession(back);
  const parsed = createSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  try {
    const id = await createContainer(ctx, parsed.data.name, parsed.data.containerTypeId, parsed.data.notes || undefined);
    okBack(`/portal/contenedores/${id}`, "Contenedor comercial creado (DRAFT).");
  } catch (e) {
    handle(e, back);
  }
}

export async function renameContainerAction(formData: FormData): Promise<void> {
  const containerId = String(formData.get("containerId") ?? "");
  const back = `/portal/contenedores/${containerId}`;
  const ctx = await requireContainerSession(back);
  const parsed = createSchema.pick({ name: true, notes: true }).safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  try {
    await renameContainer(ctx, containerId, parsed.data.name, parsed.data.notes || undefined);
    okBack(back, "Borrador actualizado.");
  } catch (e) {
    handle(e, back);
  }
}

const itemSchema = z.object({
  productId: z.string().min(1, "Elegí un producto"),
  unitType: z.enum(["UNIT", "BOX", "PACKAGE", "BULK"]),
  quantity: z.coerce.number().positive("Cantidad inválida"),
});

export async function addContainerItemAction(formData: FormData): Promise<void> {
  const containerId = String(formData.get("containerId") ?? "");
  const back = `/portal/contenedores/${containerId}`;
  const ctx = await requireContainerSession(back);
  const parsed = itemSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  try {
    await addContainerItem(ctx, containerId, parsed.data.productId, parsed.data.unitType, parsed.data.quantity);
    okBack(back, "Línea agregada y métricas recalculadas en servidor (RN-B03/B05).");
  } catch (e) {
    handle(e, back);
  }
}

export async function updateContainerItemAction(formData: FormData): Promise<void> {
  const containerId = String(formData.get("containerId") ?? "");
  const back = `/portal/contenedores/${containerId}`;
  const ctx = await requireContainerSession(back);
  const quantity = Number(formData.get("quantity"));
  if (!Number.isFinite(quantity) || quantity <= 0) errBack(back, "Cantidad inválida.");
  try {
    await updateContainerItem(ctx, containerId, String(formData.get("itemId") ?? ""), quantity);
    okBack(back, "Cantidad actualizada.");
  } catch (e) {
    handle(e, back);
  }
}

export async function removeContainerItemAction(formData: FormData): Promise<void> {
  const containerId = String(formData.get("containerId") ?? "");
  const back = `/portal/contenedores/${containerId}`;
  const ctx = await requireContainerSession(back);
  try {
    await removeContainerItem(ctx, containerId, String(formData.get("itemId") ?? ""));
    okBack(back, "Línea eliminada.");
  } catch (e) {
    handle(e, back);
  }
}

export async function duplicateContainerAction(formData: FormData): Promise<void> {
  const back = "/portal/contenedores";
  const ctx = await requireContainerSession(back);
  try {
    const id = await duplicateContainer(ctx, String(formData.get("containerId") ?? ""));
    okBack(`/portal/contenedores/${id}`, "Copia creada en estado DRAFT (RN-B06).");
  } catch (e) {
    handle(e, back);
  }
}

export async function archiveContainerAction(formData: FormData): Promise<void> {
  const back = "/portal/contenedores";
  const ctx = await requireContainerSession(back);
  try {
    await archiveContainer(ctx, String(formData.get("containerId") ?? ""));
    okBack(back, "Contenedor archivado.");
  } catch (e) {
    handle(e, back);
  }
}
