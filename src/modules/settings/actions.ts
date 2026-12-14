"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePermission, type SessionContext } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { deleteSetting, upsertSetting } from "@/modules/settings/service";

/** Edición de Settings (§13) — permiso settings.manage en servidor + auditoría. */

const BACK = "/admin/configuracion";

function errBack(message: string): never {
  redirect(`${BACK}?err=${encodeURIComponent(message)}`);
}
function okBack(message: string): never {
  redirect(`${BACK}?ok=${encodeURIComponent(message)}`);
}

async function guard(back: string): Promise<SessionContext> {
  try {
    return await requirePermission("settings.manage");
  } catch {
    redirect(`${back}?err=${encodeURIComponent("403 — No tienes permiso para esta acción.")}`);
  }
}

function handle(e: unknown, back: string): void {
  if (e instanceof AppError) redirect(`${back}?err=${encodeURIComponent(`${e.code} — ${e.message}`)}`);
  throw e;
}

/** El valor llega como JSON en un textarea: se valida con JSON.parse. */
export async function upsertSettingAction(formData: FormData): Promise<void> {
  const back = BACK;
  const ctx = await guard(back);
  const key = String(formData.get("key") ?? "").trim();
  const raw = String(formData.get("value") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || undefined;
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    errBack("El valor no es JSON válido (p. ej. \"APPROVED_ONLY\", true, 15 o {\"a\":1}).");
  }
  try {
    await upsertSetting(ctx, key, value, description);
    revalidatePath(back);
    okBack(`Clave ${key} guardada (auditada).`);
  } catch (e) {
    handle(e, back);
  }
}

export async function deleteSettingAction(formData: FormData): Promise<void> {
  const back = BACK;
  const ctx = await guard(back);
  const key = String(formData.get("key") ?? "").trim();
  try {
    await deleteSetting(ctx, key);
    revalidatePath(back);
    okBack(`Clave ${key} eliminada (auditada).`);
  } catch (e) {
    handle(e, back);
  }
}
