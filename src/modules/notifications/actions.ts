"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/session";
import type { NotificationType } from "@prisma/client";
import { getPreferences, markAllRead, markRead, setPreference } from "@/modules/notifications/service";

/** Lectura de notificaciones (propias o de la empresa) y preferencias RN-O02. */

export async function markNotificationReadAction(formData: FormData): Promise<void> {
  const ctx = await getSessionContext();
  if (!ctx) return;
  await markRead(ctx, String(formData.get("notificationId") ?? ""));
  revalidatePath("/portal/notificaciones");
  revalidatePath("/admin/notificaciones");
}

export async function markAllNotificationsReadAction(): Promise<void> {
  const ctx = await getSessionContext();
  if (!ctx) return;
  await markAllRead(ctx);
  revalidatePath("/portal/notificaciones");
  revalidatePath("/admin/notificaciones");
}

export async function updateNotificationPreferenceAction(formData: FormData): Promise<void> {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login?next=/portal/notificaciones");
  const type = String(formData.get("type") ?? "") as NotificationType;
  if (!type) return;
  await setPreference(ctx, type, {
    inApp: formData.get("inApp") === "on",
    email: formData.get("email") === "on",
    whatsapp: formData.get("whatsapp") === "on",
  });
  revalidatePath("/portal/notificaciones");
  revalidatePath("/admin/notificaciones");
}
