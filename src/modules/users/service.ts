import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can, ROLE_PERMISSIONS, type PermissionCode } from "@/lib/permissions";
import { writeAudit } from "@/modules/audit/service";
import type { SessionContext } from "@/lib/session";
import type { RoleName } from "@prisma/client";

/**
 * Gestión de usuarios y permisos (criterio Fase 7): activar/desactivar
 * usuarios, asignar/revocar roles (CUSTOMER acotado a empresa) y matriz de
 * permisos. Cada operación exige `users.manage` / `roles.manage` y escribe
 * auditoría con antes/después (RN-U03). Guardas: nadie se desactiva a sí
 * mismo ni se quita a sí mismo su último rol administrativo.
 */

const ADMIN_ROLES: RoleName[] = ["SUPER_ADMIN", "ADMIN"];

export interface AdminUserView {
  id: string; name: string | null; email: string; isActive: boolean;
  createdAt: Date;
  roles: Array<{ roleId: string; roleName: RoleName; companyName: string | null; companyId: string | null }>;
}

export async function listUsersAdmin(ctx: SessionContext): Promise<AdminUserView[]> {
  if (ctx.companyId !== null) throw new AppError("FORBIDDEN", "Solo el equipo interno gestiona usuarios.");
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      roles: { include: { company: { select: { id: true, tradeName: true, legalName: true } } } },
    },
  });
  const roleNames = new Map((await prisma.role.findMany()).map((r) => [r.id, r.name as RoleName]));
  return users.map((u) => ({
    id: u.id, name: u.name, email: u.email, isActive: u.isActive, createdAt: u.createdAt,
    roles: u.roles.map((ur) => ({
      roleId: ur.roleId,
      roleName: roleNames.get(ur.roleId) ?? "CUSTOMER",
      companyId: ur.companyId,
      companyName: ur.company ? (ur.company.tradeName ?? ur.company.legalName) : null,
    })),
  }));
}

export interface UserAssignment {
  assignmentKey: string; // `${roleId}:${companyId ?? "-"}`
  roleName: RoleName;
  companyName: string | null;
}

function assertManageUsers(ctx: SessionContext): void {
  if (ctx.companyId !== null) throw new AppError("FORBIDDEN", "Solo el equipo interno gestiona usuarios.");
  if (!can(ctx.roles, "users.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite gestionar usuarios.");
}

function assertManageRoles(ctx: SessionContext): void {
  if (ctx.companyId !== null) throw new AppError("FORBIDDEN", "Solo el equipo interno gestiona roles.");
  if (!can(ctx.roles, "roles.manage")) throw new AppError("FORBIDDEN", "Tu rol no permite asignar roles.");
}

/** Activa o desactiva un usuario (users.manage). Guarda: no desactivarse a sí mismo. */
export async function setUserActive(ctx: SessionContext, userId: string, isActive: boolean): Promise<void> {
  await assertManageUsers(ctx);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError("NOT_FOUND", "El usuario no existe.");
  if (userId === ctx.user.id && !isActive) {
    throw new AppError("BUSINESS_RULE", "No podés desactivar tu propia cuenta.");
  }
  await prisma.user.update({ where: { id: userId }, data: { isActive } });
  await writeAudit(ctx, {
    action: "users.active_change", entityType: "user", entityId: userId,
    before: { isActive: user.isActive, email: user.email }, after: { isActive, email: user.email },
  });
}

/** Asigna un rol a un usuario; CUSTOMER exige empresa (users/roles.manage). */
export async function assignRole(ctx: SessionContext, userId: string, roleName: RoleName, companyId?: string | null): Promise<void> {
  await assertManageRoles(ctx);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError("NOT_FOUND", "El usuario no existe.");
  const role = await prisma.role.findUnique({ where: { name: roleName } });
  if (!role) throw new AppError("NOT_FOUND", "El rol no existe.");
  if (roleName === "CUSTOMER" && !companyId) {
    throw new AppError("BUSINESS_RULE", "El rol CUSTOMER debe estar acotado a una empresa (UserRole.companyId).");
  }
  if (roleName !== "CUSTOMER" && companyId) {
    throw new AppError("BUSINESS_RULE", "Solo el rol CUSTOMER se acota a una empresa.");
  }
  const existing = await prisma.userRole.findFirst({ where: { userId, roleId: role.id, companyId: companyId ?? null } });
  if (existing) throw new AppError("CONFLICT", "Ese usuario ya tiene ese rol asignado.");
  await prisma.userRole.create({ data: { userId, roleId: role.id, companyId: companyId ?? null } });
  await writeAudit(ctx, {
    action: "roles.assigned", entityType: "user", entityId: userId,
    companyId: companyId ?? null, after: { email: user.email, role: roleName, companyId: companyId ?? null },
  });
}

/** Revoca una asignación de rol. Guarda: no quitarse el último rol admin propio. */
export async function revokeRole(ctx: SessionContext, userId: string, roleId: string, companyId: string | null): Promise<void> {
  await assertManageRoles(ctx);
  const assignment = await prisma.userRole.findFirst({ where: { userId, roleId, companyId } });
  if (!assignment) throw new AppError("NOT_FOUND", "La asignación de rol no existe.");
  const role = await prisma.role.findUniqueOrThrow({ where: { id: roleId } });
  if (userId === ctx.user.id && ADMIN_ROLES.includes(role.name as RoleName)) {
    const ownAdmins = await prisma.userRole.count({
      where: { userId, role: { name: { in: ADMIN_ROLES } } },
    });
    if (ownAdmins <= 1) throw new AppError("BUSINESS_RULE", "No podés quitarte tu último rol administrativo.");
  }
  await prisma.userRole.delete({ where: { userId_roleId: { userId, roleId } } }).catch(async () => {
    // fallback por si existieran asignaciones duplicadas con companyId distinto
    await prisma.userRole.deleteMany({ where: { userId, roleId, companyId } });
  });
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  await writeAudit(ctx, {
    action: "roles.revoked", entityType: "user", entityId: userId,
    companyId, before: { email: user.email, role: role.name, companyId },
  });
}

/** Matriz rol → permisos (estática en permissions.ts, RN-U01). */
export function rolePermissionMatrix(): Array<{ role: string; permissions: PermissionCode[] }> {
  return Object.entries(ROLE_PERMISSIONS).map(([role, perms]) => ({
    role,
    permissions: perms as PermissionCode[],
  }));
}

export async function assignableRoles(ctx: SessionContext): Promise<Array<{ name: RoleName }>> {
  await assertManageRoles(ctx);
  const roles = await prisma.role.findMany({ orderBy: { name: "asc" }, select: { name: true } });
  return roles.map((r) => ({ name: r.name as RoleName }));
}
