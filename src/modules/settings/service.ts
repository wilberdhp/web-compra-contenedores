import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { writeAudit } from "@/modules/audit/service";
import type { SessionContext } from "@/lib/session";
import type { Prisma } from "@prisma/client";

/**
 * Configuración general sin cambios de código (BUSINESS_RULES §13): claves
 * JSON editables con `settings.manage`, cada cambio auditado (RN-U03).
 * Cambiar `catalog.price_visibility` no requiere despliegue (RN-K05).
 */

export interface SettingView {
  key: string;
  value: unknown;
  description: string | null;
  updatedAt: Date;
}

const SETTING_DESCRIPTIONS: Record<string, string> = {
  "catalog.price_visibility": "Visibilidad de precios: APPROVED_ONLY (solo aprobadas) o PUBLIC (todos)",
  "currency.base": "Moneda base de la operación (ISO-4217)",
  "tax.defaults": "Impuestos por defecto aplicables cuando el producto no define tasa",
  "containers.types": "Tipos de contenedor comercial de referencia (tabla ContainerType)",
  "order.statuses": "Máquina de estados de pedidos de referencia (orders.service)",
  "logistics.statuses": "Estados logísticos de referencia (Fase 9)",
  "payments.methods": "Métodos de pago habilitados (Fase 9)",
  "documents.templates": "Plantillas de documentos generados (Fase 6+)",
  "catalog.preferences": "Preferencias del catálogo público (orden, destacados)",
};

export async function listSettings(ctx: SessionContext): Promise<SettingView[]> {
  if (ctx.companyId !== null || !can(ctx.roles, "settings.manage")) {
    throw new AppError("FORBIDDEN", "Tu rol no permite ver la configuración.");
  }
  const rows = await prisma.setting.findMany({ orderBy: { key: "asc" } });
  return rows.map((r) => ({ key: r.key, value: r.value, description: r.description ?? SETTING_DESCRIPTIONS[r.key] ?? null, updatedAt: r.updatedAt }));
}

export async function upsertSetting(
  ctx: SessionContext, key: string, value: unknown, description?: string,
): Promise<void> {
  if (ctx.companyId !== null || !can(ctx.roles, "settings.manage")) {
    throw new AppError("FORBIDDEN", "Tu rol no permite editar la configuración.");
  }
  if (!/^[a-z][a-z0-9_.]{2,60}$/.test(key)) {
    throw new AppError("BUSINESS_RULE", "Clave inválida: minúsculas, dígitos, punto y guion bajo (3-60 caracteres).");
  }
  const before = await prisma.setting.findUnique({ where: { key } });
  await prisma.setting.upsert({
    where: { key },
    update: { value: value as Prisma.InputJsonValue, ...(description ? { description } : {}) },
    create: { key, value: value as Prisma.InputJsonValue, description: description ?? SETTING_DESCRIPTIONS[key] ?? null },
  });
  await writeAudit(ctx, {
    action: "settings.update", entityType: "setting", entityId: key,
    before: before ? { value: before.value } : null,
    after: { value: value as Prisma.InputJsonValue },
  });
}

export async function deleteSetting(ctx: SessionContext, key: string): Promise<void> {
  if (ctx.companyId !== null || !can(ctx.roles, "settings.manage")) {
    throw new AppError("FORBIDDEN", "Tu rol no permite editar la configuración.");
  }
  const before = await prisma.setting.findUnique({ where: { key } });
  if (!before) throw new AppError("NOT_FOUND", "La clave no existe.");
  await prisma.setting.delete({ where: { key } });
  await writeAudit(ctx, { action: "settings.delete", entityType: "setting", entityId: key, before: { value: before.value } });
}

/** Lectura pública de una clave (p. ej. visibilidad de precios en RN-C08). */
export async function getSettingValue<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.setting.findUnique({ where: { key } });
  if (!row) return fallback;
  return row.value as T;
}
