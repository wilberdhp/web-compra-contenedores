import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can, type PermissionCode } from "@/lib/permissions";

/**
 * Contexto de sesión resuelto en servidor (RSC / Server Actions / handlers).
 * El companyId SIEMPRE se deriva de la sesión — jamás del cliente (aislamiento por empresa).
 */
export interface SessionContext {
  user: { id: string; name: string; email: string };
  roles: string[];
  companyId: string | null;
  companyName: string | null;
  companyStatus: string | null;
}

export async function getSessionContext(): Promise<SessionContext | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return null;

  const assignments = await prisma.userRole.findMany({
    where: { userId: session.user.id, user: { isActive: true } },
    include: { role: true, company: true },
  });

  const roles = assignments.map((a) => a.role.name);
  // Un usuario cliente pertenece a una empresa (rol CUSTOMER acotado por companyId)
  const customerAssignment = assignments.find((a) => a.role.name === "CUSTOMER" && a.company);

  return {
    user: { id: session.user.id, name: session.user.name, email: session.user.email },
    roles,
    companyId: customerAssignment?.company?.id ?? null,
    companyName: customerAssignment?.company?.tradeName ?? customerAssignment?.company?.legalName ?? null,
    companyStatus: customerAssignment?.company?.status ?? null,
  };
}

/** Exige sesión activa; redirige a login si no la hay (uso en RSC). */
export async function requireSession(nextPath = "/"): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!ctx) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return ctx;
}

/** Exige sesión y permiso; 403 real en servidor si no lo concede el RBAC. */
export async function requirePermission(permission: PermissionCode): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!ctx) throw new AppError("UNAUTHORIZED", "Sesión requerida.");
  if (!can(ctx.roles, permission)) {
    throw new AppError("FORBIDDEN", "No tienes permiso para acceder a este recurso.");
  }
  return ctx;
}

/** ¿El contexto tiene alguno de los roles indicados? */
export function hasAnyRole(ctx: SessionContext, roles: readonly string[]): boolean {
  return ctx.roles.some((r) => roles.includes(r));
}
