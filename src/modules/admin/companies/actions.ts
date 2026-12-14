"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission, type SessionContext } from "@/lib/session";
import { writeAudit } from "@/modules/audit/service";

/**
 * Aprobación administrativa de empresas (criterio Fase 4).
 * Permiso companies.approve / companies.manage — 403 real en servidor.
 */

function err(back: string, message: string): never {
  redirect(`${back}?err=${encodeURIComponent(message)}`);
}
function ok(back: string, message: string): never {
  redirect(`${back}?ok=${encodeURIComponent(message)}`);
}

async function guard(permission: Parameters<typeof requirePermission>[0], back: string): Promise<SessionContext> {
  try {
    return await requirePermission(permission);
  } catch {
    redirect(`${back}?err=${encodeURIComponent("403 — No tienes permiso para esta acción.")}`);
  }
}

export async function approveCompany(formData: FormData): Promise<void> {
  const back = "/admin/clientes";
  const ctx = await guard("companies.approve", back);
  const id = String(formData.get("id") ?? "");
  if (!id) err(back, "Falta el identificador de la empresa.");
  const before = await prisma.company.findUnique({ where: { id }, select: { status: true, approvedAt: true } });
  await prisma.company.update({ where: { id }, data: { status: "APPROVED", approvedAt: new Date() } });
  await writeAudit(ctx, { action: "companies.approve", entityType: "company", entityId: id, companyId: id, before: { status: before?.status ?? null }, after: { status: "APPROVED" } });
  await prisma.customerProfile.updateMany({ where: { companyId: id }, data: { approvedAt: new Date() } });
  revalidatePath("/admin/clientes");
  revalidatePath("/portal");
  ok(back, "Empresa aprobada: sus usuarios ya ven precios y pueden comprar.");
}

export async function rejectCompany(formData: FormData): Promise<void> {
  const back = "/admin/clientes";
  const ctx = await guard("companies.approve", back);
  const id = String(formData.get("id") ?? "");
  const notes = String(formData.get("internalNotes") ?? "").slice(0, 500);
  if (!id) err(back, "Falta el identificador de la empresa.");
  const before = await prisma.company.findUnique({ where: { id }, select: { status: true } });
  await prisma.company.update({ where: { id }, data: { status: "REJECTED", internalNotes: notes || undefined } });
  await writeAudit(ctx, { action: "companies.reject", entityType: "company", entityId: id, companyId: id, before: { status: before?.status ?? null }, after: { status: "REJECTED", notes } });
  revalidatePath("/admin/clientes");
  ok(back, "Solicitud rechazada.");
}

export async function setCompanyStatus(formData: FormData): Promise<void> {
  const back = "/admin/clientes";
  const ctx = await guard("companies.manage", back);
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!["APPROVED", "SUSPENDED", "PENDING", "REJECTED"].includes(status)) err(back, "Estado inválido.");
  const beforeC = await prisma.company.findUnique({ where: { id }, select: { status: true } });
  await prisma.company.update({
    where: { id },
    data: { status: status as "APPROVED" | "SUSPENDED" | "PENDING" | "REJECTED", approvedAt: status === "APPROVED" ? new Date() : undefined },
  });
  await writeAudit(ctx, { action: "companies.status_change", entityType: "company", entityId: id, companyId: id, before: { status: beforeC?.status ?? null }, after: { status } });
  revalidatePath("/admin/clientes");
  ok(back, `Estado cambiado a ${status}.`);
}
