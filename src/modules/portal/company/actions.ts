"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionContext, type SessionContext } from "@/lib/session";
import { can } from "@/lib/permissions";
import { assertCompanyAccess, ForbiddenError } from "@/lib/company-access";

/**
 * Perfil de empresa, contactos y direcciones (RF-15/RF-16).
 * El companyId SIEMPRE sale de la sesión (nunca del formulario) — aislamiento
 * anti-IDOR verificado con pruebas en tests/isolation.test.ts.
 */

function err(back: string, message: string): never {
  redirect(`${back}?err=${encodeURIComponent(message)}`);
}
function ok(back: string, message: string): never {
  redirect(`${back}?ok=${encodeURIComponent(message)}`);
}

async function requireCompanySession(back: string): Promise<{ ctx: SessionContext; companyId: string }> {
  const ctx = await getSessionContext();
  if (!ctx) redirect(`/login?next=${encodeURIComponent(back)}`);
  if (!ctx.companyId) err(back, "Tu cuenta aún no está vinculada a una empresa. Completa el registro de empresa.");
  if (!can(ctx.roles, "carts.use") && !can(ctx.roles, "companies.read")) {
    err(back, "403 — Tu rol no permite administrar datos de empresa.");
  }
  return { ctx, companyId: ctx.companyId };
}

// ───────────────────────── Perfil (RF-15) ─────────────────────────

const profileSchema = z.object({
  tradeName: z.string().trim().max(120).optional().or(z.literal("")),
  email: z.string().trim().email("Correo de contacto inválido").optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  website: z.string().trim().max(120).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
});

export async function updateCompanyProfile(formData: FormData): Promise<void> {
  const back = "/portal/empresa";
  const { companyId } = await requireCompanySession(back);
  const parsed = profileSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  const d = parsed.data;
  // Solo campos autogestionables: lo fiscal (taxId, legalName, país) lo administra el equipo comercial.
  await prisma.company.update({
    where: { id: companyId },
    data: {
      tradeName: d.tradeName || null,
      email: d.email || null,
      phone: d.phone || null,
      website: d.website || null,
      city: d.city || null,
    },
  });
  revalidatePath("/portal/empresa");
  ok(back, "Perfil actualizado.");
}

// ───────────────────────── Contactos (RF-15) ─────────────────────────

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  position: z.string().trim().max(80).optional().or(z.literal("")),
  email: z.string().trim().email("Correo inválido").optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  isPrimary: z.coerce.boolean().default(false),
});

export async function upsertContact(formData: FormData): Promise<void> {
  const back = "/portal/empresa";
  const { ctx, companyId } = await requireCompanySession(back);
  const id = String(formData.get("id") ?? "");
  const parsed = contactSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  const d = parsed.data;

  if (id) {
    const existing = await prisma.contact.findUnique({ where: { id } });
    if (!existing) err(back, "El contacto no existe.");
    assertCompanyAccess(ctx, existing.companyId); // anti-IDOR
    if (d.isPrimary) {
      await prisma.contact.updateMany({ where: { companyId: existing.companyId }, data: { isPrimary: false } });
    }
    await prisma.contact.update({
      where: { id },
      data: { name: d.name, position: d.position || null, email: d.email || null, phone: d.phone || null, isPrimary: d.isPrimary },
    });
    ok(back, "Contacto actualizado.");
  }

  if (d.isPrimary) {
    await prisma.contact.updateMany({ where: { companyId }, data: { isPrimary: false } });
  }
  await prisma.contact.create({
    data: { companyId, name: d.name, position: d.position || null, email: d.email || null, phone: d.phone || null, isPrimary: d.isPrimary },
  });
  ok(back, "Contacto agregado.");
}

export async function deleteContact(formData: FormData): Promise<void> {
  const back = "/portal/empresa";
  const { ctx } = await requireCompanySession(back);
  const existing = await prisma.contact.findUnique({ where: { id: String(formData.get("id") ?? "") } });
  if (!existing) err(back, "El contacto no existe.");
  assertCompanyAccess(ctx, existing.companyId);
  await prisma.contact.delete({ where: { id: existing.id } });
  ok(back, "Contacto eliminado.");
}

// ───────────────────────── Direcciones (RF-16) ─────────────────────────

const addressSchema = z.object({
  label: z.string().trim().max(60).optional().or(z.literal("")),
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).optional().or(z.literal("")),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  postalCode: z.string().trim().max(20).optional().or(z.literal("")),
  country: z.string().trim().length(2, "País en formato ISO-2 (AR, CL, PE…)"),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
});

export async function upsertAddress(formData: FormData): Promise<void> {
  const back = "/portal/empresa";
  const { ctx, companyId } = await requireCompanySession(back);
  const id = String(formData.get("id") ?? "");
  const makeDefault = formData.get("isDefault") === "on";
  const parsed = addressSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  const d = { ...parsed.data, label: parsed.data.label || null, line2: parsed.data.line2 || null, state: parsed.data.state || null, postalCode: parsed.data.postalCode || null, phone: parsed.data.phone || null };

  if (id) {
    const existing = await prisma.address.findUnique({ where: { id } });
    if (!existing) err(back, "La dirección no existe.");
    assertCompanyAccess(ctx, existing.companyId);
    if (makeDefault) await prisma.address.updateMany({ where: { companyId: existing.companyId }, data: { isDefault: false } });
    await prisma.address.update({ where: { id }, data: { ...d, isDefault: makeDefault } });
    ok(back, "Dirección actualizada.");
  }

  if (makeDefault) await prisma.address.updateMany({ where: { companyId }, data: { isDefault: false } });
  await prisma.address.create({ data: { companyId, ...d, isDefault: makeDefault } });
  ok(back, "Dirección agregada.");
}

export async function setDefaultAddress(formData: FormData): Promise<void> {
  const back = "/portal/empresa";
  const { ctx } = await requireCompanySession(back);
  const existing = await prisma.address.findUnique({ where: { id: String(formData.get("id") ?? "") } });
  if (!existing) err(back, "La dirección no existe.");
  assertCompanyAccess(ctx, existing.companyId);
  await prisma.address.updateMany({ where: { companyId: existing.companyId }, data: { isDefault: false } });
  await prisma.address.update({ where: { id: existing.id }, data: { isDefault: true } });
  ok(back, "Dirección predeterminada actualizada.");
}

export async function deleteAddress(formData: FormData): Promise<void> {
  const back = "/portal/empresa";
  const { ctx } = await requireCompanySession(back);
  const existing = await prisma.address.findUnique({ where: { id: String(formData.get("id") ?? "") } });
  if (!existing) err(back, "La dirección no existe.");
  assertCompanyAccess(ctx, existing.companyId);
  await prisma.address.delete({ where: { id: existing.id } });
  ok(back, "Dirección eliminada.");
}

// ─────────────── Registro de empresa (RF-08, estado PENDING) ───────────────

const companyRegSchema = z.object({
  legalName: z.string().trim().min(3).max(200),
  tradeName: z.string().trim().max(120).optional().or(z.literal("")),
  taxId: z.string().trim().min(6).max(30),
  country: z.string().trim().length(2, "País en formato ISO-2 (AR, CL, PE…)"),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  email: z.string().trim().email("Correo inválido").optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  preferredCurrency: z.string().trim().length(3),
});

/**
 * Vincula la empresa fiscal al usuario recién registrado (o a su sesión actual).
 * La empresa queda PENDING hasta aprobación administrativa (criterio Fase 4).
 */
export async function registerCompany(formData: FormData): Promise<void> {
  const back = "/registro";
  const ctx = await getSessionContext();
  if (!ctx) redirect(`/login?next=${encodeURIComponent("/registro")}`);

  if (ctx.companyId) ok("/portal", "Tu cuenta ya está vinculada a una empresa.");
  const parsed = companyRegSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) err(back, parsed.error.issues[0]?.message ?? "Datos inválidos");
  const d = parsed.data;

  let companyId: string;
  try {
    const company = await prisma.company.create({
      data: {
        legalName: d.legalName, tradeName: d.tradeName || null, taxId: d.taxId.toUpperCase(),
        country: d.country.toUpperCase(), city: d.city || null, email: d.email || null, phone: d.phone || null,
        preferredCurrency: d.preferredCurrency.toUpperCase(), status: "PENDING", createdById: ctx.user.id,
      },
    });
    companyId = company.id;
  } catch {
    err(back, "Ya existe una empresa registrada con ese CUIT/RUT/taxId.");
  }

  // Vincula el rol CUSTOMER del usuario a la empresa + perfil de contacto primario.
  await prisma.userRole.updateMany({ where: { userId: ctx.user.id, role: { name: "CUSTOMER" } }, data: { companyId } });
  const existingProfile = await prisma.customerProfile.findUnique({ where: { userId: ctx.user.id } });
  if (!existingProfile) {
    await prisma.customerProfile.create({ data: { userId: ctx.user.id, companyId, isPrimaryContact: true } });
  }

  revalidatePath("/portal");
  revalidatePath("/admin/clientes");
  ok("/portal", `Solicitud enviada: la empresa queda en revisión (PENDING) hasta su aprobación.`);
}

export { ForbiddenError };
