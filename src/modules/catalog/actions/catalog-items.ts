"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/session";
import { slugify } from "@/lib/slug";

function err(backPath: string, message: string): never {
  redirect(`${backPath}?err=${encodeURIComponent(message)}`);
}
function ok(backPath: string, message: string): never {
  redirect(`${backPath}?ok=${encodeURIComponent(message)}`);
}

async function guard(permission: Parameters<typeof requirePermission>[0], backPath: string): Promise<void> {
  try {
    await requirePermission(permission);
  } catch {
    redirect(`${backPath}?err=${encodeURIComponent("403 — No tienes permiso para realizar esta acción.")}`);
  }
}

// ─────────────────────────── Proveedores ───────────────────────────

const supplierSchema = z.object({
  id: z.string().optional(),
  code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9-]+$/, "Código sin espacios (p. ej. SUP-GZ-001)"),
  legalName: z.string().trim().min(3).max(200),
  country: z.string().trim().min(2).max(60),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  contactName: z.string().trim().max(120).optional().or(z.literal("")),
  email: z.string().trim().email("Correo inválido").optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  currencyCode: z.string().trim().length(3),
  paymentTerms: z.string().trim().max(120).optional().or(z.literal("")),
  leadTimeDays: z.coerce.number().int().min(1).max(365),
  status: z.enum(["ACTIVE", "INACTIVE", "BLACKLISTED"]),
  internalNotes: z.string().trim().max(1000).optional().or(z.literal("")),
});

export async function upsertSupplier(formData: FormData): Promise<void> {
  const back = "/admin/proveedores";
  await guard("suppliers.manage", back);
  const parsed = supplierSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  const d = parsed.data;
  const data = {
    code: d.code.toUpperCase(), legalName: d.legalName, country: d.country, city: d.city || null,
    contactName: d.contactName || null, email: d.email || null, phone: d.phone || null,
    currencyCode: d.currencyCode.toUpperCase(), paymentTerms: d.paymentTerms || null,
    leadTimeDays: d.leadTimeDays, status: d.status, internalNotes: d.internalNotes || null,
  };
  try {
    if (d.id) await prisma.supplier.update({ where: { id: d.id }, data });
    else await prisma.supplier.create({ data });
  } catch {
    err(back, "Ya existe un proveedor con ese código.");
  }
  revalidatePath("/admin/proveedores");
  ok(back, `Proveedor ${d.id ? "actualizado" : "creado"}.`);
}

export async function deleteSupplier(formData: FormData): Promise<void> {
  const back = "/admin/proveedores";
  await guard("suppliers.manage", back);
  const id = String(formData.get("id") ?? "");
  if (!id) err(back, "Falta el identificador");
  const po = await prisma.purchaseOrder.count({ where: { supplierId: id } });
  if (po > 0) {
    await prisma.supplier.update({ where: { id }, data: { status: "INACTIVE" } });
    ok(back, `Proveedor desactivado (tiene ${po} órdenes de compra en historial).`);
  } else {
    await prisma.supplier.delete({ where: { id } });
    ok(back, "Proveedor eliminado.");
  }
}

// ─────────────────────────── Productos (RF-05) ───────────────────────────

const productSchema = z.object({
  id: z.string().optional(),
  sku: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9-]+$/, "SKU sin espacios"),
  name: z.string().trim().min(3).max(200),
  slug: z.string().trim().max(200).optional().or(z.literal("")),
  description: z.string().trim().max(4000).optional().or(z.literal("")),
  categoryId: z.string().min(1, "Selecciona una categoría"),
  brandId: z.string().optional().or(z.literal("")),
  supplierId: z.string().optional().or(z.literal("")),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED", "DISCONTINUED"]),
  currencyCode: z.string().trim().length(3),
  basePrice: z.coerce.number().min(0),
  unitsPerBulk: z.coerce.number().int().min(1).max(10000),
  bulkPrice: z.coerce.number().min(0).optional(),
  volumePerBulkM3: z.coerce.number().min(0),
  weightPerBulkKg: z.coerce.number().min(0),
  lengthCm: z.coerce.number().min(0).optional(),
  widthCm: z.coerce.number().min(0).optional(),
  heightCm: z.coerce.number().min(0).optional(),
  minOrderQty: z.coerce.number().min(0.001),
  minOrderUnit: z.enum(["UNIT", "BOX", "PACKAGE", "BULK"]),
  availableForOrder: z.coerce.boolean().default(true),
  taxRatePct: z.coerce.number().min(0).max(100),
  supplierLeadTimeDays: z.coerce.number().int().min(1).max(365).optional(),
});

export async function upsertProduct(formData: FormData): Promise<void> {
  const back = "/admin/productos";
  await guard("products.update", back);
  const parsed = productSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  const d = parsed.data;
  const isNew = !d.id;
  if (isNew) await guard("products.create", back);

  const data = {
    sku: d.sku.toUpperCase(), name: d.name, slug: slugify(d.slug || d.name), description: d.description || null,
    categoryId: d.categoryId, brandId: d.brandId || null, supplierId: d.supplierId || null,
    status: d.status, currencyCode: d.currencyCode.toUpperCase(),
    basePrice: d.basePrice, unitsPerBulk: d.unitsPerBulk, bulkPrice: d.bulkPrice ?? null,
    volumePerBulkM3: d.volumePerBulkM3, weightPerBulkKg: d.weightPerBulkKg,
    lengthCm: d.lengthCm ?? null, widthCm: d.widthCm ?? null, heightCm: d.heightCm ?? null,
    minOrderQty: d.minOrderQty, minOrderUnit: d.minOrderUnit,
    availableForOrder: d.availableForOrder, taxRatePct: d.taxRatePct,
    supplierLeadTimeDays: d.supplierLeadTimeDays ?? null,
  };

  try {
    if (d.id) {
      await prisma.product.update({ where: { id: d.id }, data });
      revalidatePath(`/admin/productos/${d.id}`);
    } else {
      const created = await prisma.product.create({ data });
      // Unidad base UNIT por defecto (equivalencia 1)
      await prisma.productUnit.create({
        data: { productId: created.id, unitType: "UNIT", label: "Unidad", unitsPerUnit: 1, price: d.basePrice, isDefault: true },
      });
    }
  } catch (e) {
    err(back, e instanceof Error && e.message.includes("Unique") ? "SKU o slug ya existente." : "No se pudo guardar el producto.");
  }
  revalidatePath("/admin/productos");
  revalidatePath("/catalogo");
  ok(back, `Producto ${isNew ? "creado" : "actualizado"}.`);
}

/**
 * RN-C09: con historial comercial → borrado lógico (queda en pedidos históricos);
 * sin historial → eliminación física.
 */
export async function deleteProduct(formData: FormData): Promise<void> {
  const back = "/admin/productos";
  await guard("products.delete", back);
  const id = String(formData.get("id") ?? "");
  if (!id) err(back, "Falta el identificador");
  const history = await prisma.orderItem.count({ where: { productId: id } });
  if (history > 0) {
    await prisma.product.update({ where: { id }, data: { deletedAt: new Date(), status: "ARCHIVED", availableForOrder: false } });
    ok(back, `Producto archivado (borrado lógico, ${history} ítems históricos conservan snapshot).`);
  } else {
    await prisma.product.delete({ where: { id } });
    ok(back, "Producto eliminado sin historial.");
  }
  revalidatePath("/admin/productos");
  revalidatePath("/catalogo");
}

// ── Sub-recursos del producto (solo en edición) ──

export async function addProductUnit(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  const back = `/admin/productos/${productId}`;
  await guard("products.update", back);
  const schema = z.object({
    unitType: z.enum(["UNIT", "BOX", "PACKAGE", "BULK"]),
    label: z.string().trim().min(2).max(80),
    unitsPerUnit: z.coerce.number().int().min(1).max(100000),
    price: z.coerce.number().min(0),
    volumeM3: z.coerce.number().min(0).default(0),
    weightKg: z.coerce.number().min(0).default(0),
    isDefault: z.coerce.boolean().default(false),
  });
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  const d = parsed.data;
  try {
    if (d.isDefault) await prisma.productUnit.updateMany({ where: { productId }, data: { isDefault: false } });
    await prisma.productUnit.upsert({
      where: { productId_unitType: { productId, unitType: d.unitType } },
      update: { ...d },
      create: { productId, ...d },
    });
  } catch {
    err(back, `Ya existe la unidad ${d.unitType} para este producto.`);
  }
  revalidatePath(back);
  revalidatePath(`/catalogo`);
  ok(back, "Unidad comercial guardada.");
}

export async function removeProductUnit(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  const unitId = String(formData.get("unitId") ?? "");
  const back = `/admin/productos/${productId}`;
  await guard("products.update", back);
  await prisma.productUnit.delete({ where: { id: unitId } });
  revalidatePath(back);
  ok(back, "Unidad eliminada.");
}

export async function addProductImage(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  const back = `/admin/productos/${productId}`;
  await guard("products.update", back);
  const schema = z.object({
    storageKey: z.string().trim().min(1).max(300),
    alt: z.string().trim().max(200).optional().or(z.literal("")),
    isPrimary: z.coerce.boolean().default(false),
  });
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  const d = parsed.data;
  if (d.isPrimary) await prisma.productImage.updateMany({ where: { productId }, data: { isPrimary: false } });
  await prisma.productImage.create({
    data: { productId, storageKey: d.storageKey, alt: d.alt || null, isPrimary: d.isPrimary, sortOrder: 99 },
  });
  revalidatePath(back);
  ok(back, "Imagen agregada.");
}

export async function removeProductImage(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  const back = `/admin/productos/${productId}`;
  await guard("products.update", back);
  await prisma.productImage.delete({ where: { id: String(formData.get("imageId") ?? "") } });
  revalidatePath(back);
  ok(back, "Imagen eliminada.");
}

export async function addProductFeature(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  const back = `/admin/productos/${productId}`;
  await guard("products.update", back);
  const schema = z.object({ key: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(300) });
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  try {
    await prisma.productFeature.upsert({
      where: { productId_key: { productId, key: parsed.data.key.toLowerCase() } },
      update: { value: parsed.data.value },
      create: { productId, key: parsed.data.key.toLowerCase(), value: parsed.data.value },
    });
  } catch {
    err(back, "No se pudo guardar la característica.");
  }
  revalidatePath(back);
  ok(back, "Característica guardada.");
}

export async function removeProductFeature(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  const back = `/admin/productos/${productId}`;
  await guard("products.update", back);
  await prisma.productFeature.delete({ where: { id: String(formData.get("featureId") ?? "") } });
  revalidatePath(back);
  ok(back, "Característica eliminada.");
}

export async function addProductVariant(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  const back = `/admin/productos/${productId}`;
  await guard("products.update", back);
  const schema = z.object({
    sku: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9-]+$/, "SKU de variante sin espacios"),
    name: z.string().trim().min(2).max(120),
    attributes: z.string().trim().max(500).optional().or(z.literal("")),
    priceDelta: z.coerce.number().default(0),
    barcode: z.string().trim().max(60).optional().or(z.literal("")),
  });
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  const d = parsed.data;
  let attributes: Prisma.InputJsonValue | undefined;
  if (d.attributes) {
    try {
      attributes = JSON.parse(d.attributes) as Prisma.InputJsonValue;
    } catch {
      err(back, "Atributos debe ser JSON válido, p. ej. {\"color\":\"Rojo\"}");
    }
  }
  try {
    await prisma.productVariant.create({
      data: { productId, sku: d.sku.toUpperCase(), name: d.name, attributes, priceDelta: d.priceDelta, barcode: d.barcode || null },
    });
  } catch {
    err(back, "SKU de variante duplicado.");
  }
  revalidatePath(back);
  ok(back, "Variante creada.");
}

export async function removeProductVariant(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  const back = `/admin/productos/${productId}`;
  await guard("products.update", back);
  await prisma.productVariant.delete({ where: { id: String(formData.get("variantId") ?? "") } });
  revalidatePath(back);
  ok(back, "Variante eliminada.");
}
