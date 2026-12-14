import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { AppError } from "@/lib/errors";
import type { SessionContext } from "@/lib/session";
import type { Prisma } from "@prisma/client";

/**
 * Auditoría operativa (RN-U03): las operaciones críticas (cambios de estado,
 * aprobación de empresas, permisos, precios, configuración) escriben AuditLog
 * con actor y antes/después. Las lecturas requieren permiso `audit.read`.
 */

export interface AuditInput {
  action: string; // p. ej. "orders.status_change"
  entityType: string;
  entityId: string;
  companyId?: string | null;
  before?: Prisma.InputJsonValue | null;
  after?: Prisma.InputJsonValue | null;
}

export async function writeAudit(ctx: SessionContext, input: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      companyId: input.companyId ?? null,
      actorId: ctx.user.id,
      actorEmail: ctx.user.email,
      beforeData: input.before ?? undefined,
      afterData: input.after ?? undefined,
    },
  });
}

/** Helper para acciones sin ctx a mano (mismos datos, actor opcional). */
export async function writeAuditRaw(actor: { id: string; email: string }, input: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      companyId: input.companyId ?? null,
      actorId: actor.id,
      actorEmail: actor.email,
      beforeData: input.before ?? undefined,
      afterData: input.after ?? undefined,
    },
  });
}

export interface AuditView {
  id: string; action: string; entityType: string; entityId: string;
  actorEmail: string | null; actorName: string | null;
  before: unknown; after: unknown;
  createdAt: Date;
}

export async function listAudit(
  ctx: SessionContext,
  filters?: { entityType?: string; actionContains?: string; actorId?: string; companyId?: string; take?: number },
): Promise<AuditView[]> {
  if (ctx.companyId !== null || !can(ctx.roles, "audit.read")) {
    throw new AppError("FORBIDDEN", "Tu rol no permite ver la auditoría del sistema.");
  }
  const rows = await prisma.auditLog.findMany({
    where: {
      ...(filters?.entityType ? { entityType: filters.entityType } : {}),
      ...(filters?.actionContains ? { action: { contains: filters.actionContains } } : {}),
      ...(filters?.actorId ? { actorId: filters.actorId } : {}),
      ...(filters?.companyId ? { companyId: filters.companyId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: filters?.take ?? 100,
    include: { actor: { select: { name: true } } },
  });
  return rows.map((r) => ({
    id: r.id, action: r.action, entityType: r.entityType, entityId: r.entityId,
    actorEmail: r.actorEmail, actorName: r.actor?.name ?? null,
    before: r.beforeData, after: r.afterData, createdAt: r.createdAt,
  }));
}
