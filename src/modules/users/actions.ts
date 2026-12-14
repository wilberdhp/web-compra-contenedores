"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission, type SessionContext } from "@/lib/session";
import { AppError } from "@/lib/errors";
import type { RoleName } from "@prisma/client";
import { assignRole, revokeRole, setUserActive } from "@/modules/users/service";

/**
 * Server Actions de gestión de usuarios/roles (criterio Fase 7): cada una
 * verifica el permiso EN SERVIDOR (requirePermission → 403 real) y escribe
 * auditoría en el servicio.
 */

const BACK = "/admin/usuarios";

function errBack(message: string): never {
  redirect(`${BACK}?err=${encodeURIComponent(message)}`);
}
function okBack(message: string): never {
  redirect(`${BACK}?ok=${encodeURIComponent(message)}`);
}

function handle(e: unknown): void {
  if (e instanceof AppError) errBack(`${e.code} — ${e.message}`);
  throw e;
}

async function guard(permission: Parameters<typeof requirePermission>[0]): Promise<SessionContext> {
  try {
    return await requirePermission(permission);
  } catch {
    errBack("403 — No tienes permiso para esta acción.");
  }
}

export async function setUserActiveAction(formData: FormData): Promise<void> {
  const ctx = await guard("users.manage");
  const parsed = z.object({ userId: z.string().min(1), isActive: z.enum(["on", "off"]) }).safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack("Datos inválidos.");
  try {
    await setUserActive(ctx, parsed.data.userId, parsed.data.isActive === "on");
    revalidatePath(BACK);
    okBack(parsed.data.isActive === "on" ? "Usuario activado." : "Usuario desactivado (no puede iniciar sesión).");
  } catch (e) {
    handle(e);
  }
}

export async function assignRoleAction(formData: FormData): Promise<void> {
  const ctx = await guard("roles.manage");
  const parsed = z.object({
    userId: z.string().min(1),
    roleName: z.enum(["SUPER_ADMIN", "ADMIN", "SALES", "WAREHOUSE", "LOGISTICS", "ACCOUNTING", "CUSTOMER"]),
    companyId: z.string().optional().or(z.literal("")),
  }).safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack("Datos inválidos.");
  try {
    await assignRole(ctx, parsed.data.userId, parsed.data.roleName as RoleName, parsed.data.companyId || null);
    revalidatePath(BACK);
    okBack(`Rol ${parsed.data.roleName} asignado (auditado).`);
  } catch (e) {
    handle(e);
  }
}

export async function revokeRoleAction(formData: FormData): Promise<void> {
  const ctx = await guard("roles.manage");
  const parsed = z.object({
    userId: z.string().min(1),
    roleId: z.string().min(1),
    companyId: z.string().optional().or(z.literal("")),
  }).safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) errBack("Datos inválidos.");
  try {
    await revokeRole(ctx, parsed.data.userId, parsed.data.roleId, parsed.data.companyId || null);
    revalidatePath(BACK);
    okBack("Rol revocado (auditado).");
  } catch (e) {
    handle(e);
  }
}
