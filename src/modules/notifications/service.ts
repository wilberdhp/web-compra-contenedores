import { prisma } from "@/lib/prisma";
import type { SessionContext } from "@/lib/session";
import { assertOwnUser } from "@/lib/company-access";
import type { Notification, NotificationType } from "@prisma/client";

/**
 * Notificaciones internas (Fase 6): se crean por usuario respetando sus
 * preferencias (RN-O02 — "según preferencias"; sin preferencia → in-app ON).
 * El envío por email/WhatsApp queda preparado (RN pref rows) para fases futuras.
 */

export interface NotifyPayload {
  type: NotificationType;
  title: string;
  body?: string;
  entityType?: string;
  entityId?: string;
}

async function usersWithInApp(userIds: string[], type: NotificationType): Promise<string[]> {
  if (userIds.length === 0) return [];
  const prefs = await prisma.notificationPreference.findMany({
    where: { userId: { in: userIds }, type },
    select: { userId: true, inApp: true },
  });
  const prefMap = new Map(prefs.map((p) => [p.userId, p.inApp]));
  // sin fila de preferencia → in-app habilitado por defecto
  return userIds.filter((id) => prefMap.get(id) ?? true);
}

export async function notifyUsers(userIds: string[], payload: NotifyPayload): Promise<void> {
  const targets = await usersWithInApp(userIds, payload.type);
  if (targets.length === 0) return;
  await prisma.notification.createMany({
    data: targets.map((userId) => ({ userId, ...payload })),
  });
}

/** Fan-out a los usuarios CLIENTE de una empresa (p. ej. pedido confirmado). */
export async function notifyCompany(companyId: string, payload: NotifyPayload): Promise<void> {
  const roles = await prisma.userRole.findMany({
    where: { companyId, role: { name: "CUSTOMER" } },
    select: { userId: true },
  });
  await notifyUsers([...new Set(roles.map((r) => r.userId))], payload);
}

/** Fan-out a administradores internos (p. ej. nueva solicitud de pedido). */
export async function notifyAdmins(payload: NotifyPayload): Promise<void> {
  const roles = await prisma.userRole.findMany({
    where: { role: { name: "ADMIN" }, companyId: null },
    select: { userId: true },
  });
  await notifyUsers([...new Set(roles.map((r) => r.userId))], payload);
}

export async function listNotifications(ctx: SessionContext, opts?: { unreadOnly?: boolean; limit?: number }): Promise<Notification[]> {
  return prisma.notification.findMany({
    where: {
      OR: [{ userId: ctx.user.id }, ...(ctx.companyId ? [{ companyId: ctx.companyId }] : [])],
      ...(opts?.unreadOnly ? { isRead: false } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: opts?.limit ?? 50,
  });
}

export async function unreadCount(ctx: SessionContext): Promise<number> {
  return prisma.notification.count({
    where: {
      OR: [{ userId: ctx.user.id }, ...(ctx.companyId ? [{ companyId: ctx.companyId }] : [])],
      isRead: false,
    },
  });
}

/** Marca una notificación como leída (propiedad por usuario/empresa). */
export async function markRead(ctx: SessionContext, id: string): Promise<void> {
  const n = await prisma.notification.findUnique({ where: { id } });
  if (!n) return;
  const own = n.userId === ctx.user.id || (ctx.companyId && n.companyId === ctx.companyId);
  if (!own) return; // anti-IDOR: silencioso, sin revelar existencia
  await prisma.notification.update({ where: { id }, data: { isRead: true, readAt: new Date() } });
}

export async function markAllRead(ctx: SessionContext): Promise<void> {
  await prisma.notification.updateMany({
    where: {
      OR: [{ userId: ctx.user.id }, ...(ctx.companyId ? [{ companyId: ctx.companyId }] : [])],
      isRead: false,
    },
    data: { isRead: true, readAt: new Date() },
  });
}

export interface PreferenceView {
  type: NotificationType;
  inApp: boolean;
  email: boolean;
  whatsapp: boolean;
}

const ALL_TYPES: NotificationType[] = [
  "ORDER_RECEIVED", "ORDER_UPDATED", "QUOTATION_ISSUED", "QUOTATION_ACCEPTED",
  "ORDER_CONFIRMED", "PAYMENT_REGISTERED", "INVOICE_ISSUED", "SHIPMENT_UPDATED",
  "DELIVERY_COMPLETED", "SYSTEM",
];

/** Preferencias del usuario; crea las filas faltantes con valores por defecto. */
export async function getPreferences(ctx: SessionContext): Promise<PreferenceView[]> {
  const rows = await prisma.notificationPreference.findMany({ where: { userId: ctx.user.id } });
  const map = new Map(rows.map((r) => [r.type, r]));
  return ALL_TYPES.map((type) => {
    const row = map.get(type);
    return {
      type,
      inApp: row?.inApp ?? true,
      email: row?.email ?? false,
      whatsapp: row?.whatsapp ?? false,
    };
  });
}

export async function setPreference(
  ctx: SessionContext,
  type: NotificationType,
  values: { inApp: boolean; email: boolean; whatsapp: boolean },
): Promise<void> {
  await prisma.notificationPreference.upsert({
    where: { userId_type: { userId: ctx.user.id, type } },
    update: values,
    create: { userId: ctx.user.id, type, ...values },
  });
}

/** Guardia simple para acciones de lectura propias. */
export function assertNotificationAccess(ctx: SessionContext, n: Notification): void {
  const own = n.userId === ctx.user.id || (ctx.companyId && n.companyId === ctx.companyId);
  if (!own) assertOwnUser(ctx, "__forbidden__");
}
