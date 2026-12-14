"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/session";
import { writeAudit } from "@/modules/audit/service";

function err(backPath: string, message: string): never {
  redirect(`${backPath}?err=${encodeURIComponent(message)}`);
}
function ok(backPath: string, message: string): never {
  redirect(`${backPath}?ok=${encodeURIComponent(message)}`);
}

async function guard(permission: Parameters<typeof requirePermission>[0], backPath: string) {
  try {
    return await requirePermission(permission);
  } catch {
    redirect(`${backPath}?err=${encodeURIComponent("403 — No tienes permiso para realizar esta acción.")}`);
  }
}

// ─────────────────────────── Listas de precios (RN-C06) ───────────────────────────

const priceListSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(3).max(120),
  type: z.enum(["DEFAULT", "GROUP", "CUSTOMER"]),
  currencyCode: z.string().trim().length(3),
  validFrom: z.string().optional().or(z.literal("")),
  validTo: z.string().optional().or(z.literal("")),
  isActive: z.coerce.boolean().default(true),
});

export async function upsertPriceList(formData: FormData): Promise<void> {
  const back = "/admin/precios";
  const ctx = await guard("price_lists.manage", back);
  const parsed = priceListSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  const d = parsed.data;
  const data = {
    name: d.name, type: d.type, currencyCode: d.currencyCode.toUpperCase(),
    validFrom: d.validFrom ? new Date(d.validFrom) : null,
    validTo: d.validTo ? new Date(d.validTo) : null,
    isActive: d.isActive,
  };
  if (d.id) {
    const before = await prisma.priceList.findUnique({ where: { id: d.id } });
    await prisma.priceList.update({ where: { id: d.id }, data });
    await writeAudit(ctx, { action: "pricing.list_update", entityType: "priceList", entityId: d.id, before: before ? { name: before.name, type: before.type, currencyCode: before.currencyCode, isActive: before.isActive } : null, after: data });
  }
  else {
    const created = await prisma.priceList.create({ data });
    await writeAudit(ctx, { action: "pricing.list_create", entityType: "priceList", entityId: created.id, after: data });
  }
  revalidatePath("/admin/precios");
  ok(back, `Lista ${d.id ? "actualizada" : "creada"}.`);
}

export async function deletePriceList(formData: FormData): Promise<void> {
  const back = "/admin/precios";
  await guard("price_lists.manage", back);
  await prisma.priceList.delete({ where: { id: String(formData.get("id") ?? "") } });
  revalidatePath("/admin/precios");
  ok(back, "Lista eliminada junto a sus tramos.");
}

export async function addPriceTier(formData: FormData): Promise<void> {
  const priceListId = String(formData.get("priceListId") ?? "");
  const back = `/admin/precios/${priceListId}`;
  await guard("price_lists.manage", back);
  const schema = z.object({
    productId: z.string().min(1, "Selecciona un producto"),
    minQty: z.coerce.number().min(0.001),
    price: z.coerce.number().min(0),
    discountPct: z.coerce.number().min(0).max(100).default(0),
  });
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  const d = parsed.data;
  try {
    await prisma.productPrice.upsert({
      where: { priceListId_productId_minQty: { priceListId, productId: d.productId, minQty: d.minQty } },
      update: { price: d.price, discountPct: d.discountPct },
      create: { priceListId, productId: d.productId, minQty: d.minQty, price: d.price, discountPct: d.discountPct },
    });
  } catch {
    err(back, "No se pudo guardar el tramo.");
  }
  revalidatePath(back);
  ok(back, "Tramo de precio guardado.");
}

export async function removePriceTier(formData: FormData): Promise<void> {
  const priceListId = String(formData.get("priceListId") ?? "");
  const back = `/admin/precios/${priceListId}`;
  await guard("price_lists.manage", back);
  await prisma.productPrice.delete({ where: { id: String(formData.get("tierId") ?? "") } });
  revalidatePath(back);
  ok(back, "Tramo eliminado.");
}

export async function assignPriceListCompany(formData: FormData): Promise<void> {
  const priceListId = String(formData.get("priceListId") ?? "");
  const back = `/admin/precios/${priceListId}`;
  await guard("price_lists.manage", back);
  const companyId = String(formData.get("companyId") ?? "");
  if (!companyId) err(back, "Selecciona una empresa");
  await prisma.priceListCompany.upsert({
    where: { priceListId_companyId: { priceListId, companyId } },
    update: {},
    create: { priceListId, companyId },
  });
  revalidatePath(back);
  ok(back, "Empresa asignada a la lista.");
}

export async function unassignPriceListCompany(formData: FormData): Promise<void> {
  const priceListId = String(formData.get("priceListId") ?? "");
  const back = `/admin/precios/${priceListId}`;
  await guard("price_lists.manage", back);
  await prisma.priceListCompany.delete({
    where: { priceListId_companyId: { priceListId, companyId: String(formData.get("companyId") ?? "") } },
  });
  revalidatePath(back);
  ok(back, "Asignación retirada.");
}

// ─────────────────── Visibilidad de precios (RN-C08, settings.manage) ───────────────────

export async function setPriceVisibility(formData: FormData): Promise<void> {
  const back = "/admin/precios";
  await guard("settings.manage", back);
  const value = String(formData.get("priceVisibility") ?? "");
  if (value !== "PUBLIC" && value !== "REGISTERED" && value !== "APPROVED_ONLY") {
    err(back, "Valor de visibilidad inválido.");
  }
  await prisma.setting.update({
    where: { key: "catalog.price_visibility" },
    data: { value },
  });
  revalidatePath("/admin/precios");
  revalidatePath("/catalogo");
  ok(back, "Visibilidad de precios actualizada.");
}
