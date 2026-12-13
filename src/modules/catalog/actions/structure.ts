"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/session";
import { slugify } from "@/lib/slug";
import type { PermissionCode } from "@/lib/permissions";

/**
 * Guardia de permisos para Server Actions de administración.
 * Sin permiso → vuelve a la página con err=… (403 real en servidor).
 */
async function guard(permission: PermissionCode, backPath: string): Promise<void> {
  try {
    await requirePermission(permission);
  } catch {
    redirect(`${backPath}?err=${encodeURIComponent("403 — No tienes permiso para realizar esta acción.")}`);
  }
}

function err(backPath: string, message: string): never {
  redirect(`${backPath}?err=${encodeURIComponent(message)}`);
}
function ok(backPath: string, message: string): never {
  redirect(`${backPath}?ok=${encodeURIComponent(message)}`);
}

// ─────────────────────────── Categorías (RF-03) ───────────────────────────

const categorySchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().max(120).optional(),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  parentId: z.string().optional().or(z.literal("")),
  sortOrder: z.coerce.number().int().min(0).max(999),
  isActive: z.coerce.boolean().default(true),
});

export async function upsertCategory(formData: FormData): Promise<void> {
  const back = "/admin/categorias";
  await guard("catalog.manage", back);
  const parsed = categorySchema.safeParse({
    id: formData.get("id") || undefined,
    name: formData.get("name"),
    slug: formData.get("slug") || undefined,
    description: formData.get("description") ?? "",
    parentId: formData.get("parentId") ?? "",
    sortOrder: formData.get("sortOrder") ?? 0,
    isActive: formData.get("isActive") === "on",
  });
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");

  const { id, name, slug, description, parentId, sortOrder, isActive } = parsed.data;
  try {
    if (id) {
      await prisma.category.update({
        where: { id },
        data: { name, slug: slug ? slugify(slug) : undefined, description: description || null, parentId: parentId || null, sortOrder, isActive },
      });
    } else {
      await prisma.category.create({
        data: { name, slug: slugify(slug || name), description: description || null, parentId: parentId || null, sortOrder, isActive },
      });
    }
  } catch (e) {
    err(back, e instanceof Error && e.message.includes("Unique") ? "Ya existe esa categoría (slug duplicado)." : "No se pudo guardar la categoría.");
  }
  revalidatePath("/admin/categorias");
  revalidatePath("/catalogo");
  ok(back, `Categoría ${id ? "actualizada" : "creada"}.`);
}

export async function deleteCategory(formData: FormData): Promise<void> {
  const back = "/admin/categorias";
  await guard("catalog.manage", back);
  const id = String(formData.get("id") ?? "");
  if (!id) err(back, "Falta el identificador");
  try {
    const products = await prisma.product.count({ where: { categoryId: id } });
    if (products > 0) {
      await prisma.category.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } }); // RN-C09
      ok(back, `Categoría archivada (tiene ${products} productos asociados).`);
    } else {
      await prisma.category.delete({ where: { id } });
      ok(back, "Categoría eliminada.");
    }
  } catch {
    err(back, "No se pudo eliminar (tiene subcategorías asociadas).");
  }
}

// ─────────────────────────── Marcas (RF-04) ───────────────────────────

const brandSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().max(120).optional(),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  isActive: z.coerce.boolean().default(true),
});

export async function upsertBrand(formData: FormData): Promise<void> {
  const back = "/admin/marcas";
  await guard("catalog.manage", back);
  const parsed = brandSchema.safeParse({
    id: formData.get("id") || undefined,
    name: formData.get("name"),
    slug: formData.get("slug") || undefined,
    description: formData.get("description") ?? "",
    isActive: formData.get("isActive") === "on",
  });
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");

  const { id, name, slug, description, isActive } = parsed.data;
  try {
    if (id) {
      await prisma.brand.update({ where: { id }, data: { name, slug: slug ? slugify(slug) : undefined, description: description || null, isActive } });
    } else {
      await prisma.brand.create({ data: { name, slug: slugify(slug || name), description: description || null, isActive } });
    }
  } catch {
    err(back, "Ya existe esa marca (slug duplicado).");
  }
  revalidatePath("/admin/marcas");
  ok(back, `Marca ${id ? "actualizada" : "creada"}.`);
}

export async function deleteBrand(formData: FormData): Promise<void> {
  const back = "/admin/marcas";
  await guard("catalog.manage", back);
  const id = String(formData.get("id") ?? "");
  if (!id) err(back, "Falta el identificador");
  const products = await prisma.product.count({ where: { brandId: id } });
  if (products > 0) err(back, `La marca tiene ${products} productos: primero desasócialos.`);
  await prisma.brand.delete({ where: { id } });
  revalidatePath("/admin/marcas");
  ok(back, "Marca eliminada.");
}
