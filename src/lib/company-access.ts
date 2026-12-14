import { AppError } from "@/lib/errors";
import type { SessionContext } from "@/lib/session";

/**
 * Aislamiento por empresa (criterio Fase 4 / pruebas de IDOR).
 * Todo acceso a recursos con `companyId` pasa por estos guardias puros:
 *  - Roles internos (SUPER_ADMIN, ADMIN, ventas, etc.) pueden operar cualquier empresa.
 *  - Un usuario de empresa solo accede a recursos de SU empresa.
 *  - Un usuario sin empresa no accede a recursos empresariales.
 */

const INTERNAL_ROLES = new Set(["SUPER_ADMIN", "ADMIN", "SALES", "SALES_ADMIN", "LOGISTICS", "FINANCE", "AUDITOR", "PURCHASING"]);

// F10: extiende AppError (código FORBIDDEN) para que las páginas que ya
// uniformizan NOT_FOUND/FORBIDDEN a 404 (anti-IDOR) lo capturen sin 500.
export class ForbiddenError extends AppError {
  constructor(message = "403 — Recurso de otra empresa") {
    super("FORBIDDEN", message);
    this.name = "ForbiddenError";
  }
}

export function isInternalUserRole(roles: string[]): boolean {
  return roles.some((r) => INTERNAL_ROLES.has(r));
}

/** ¿El contexto puede leer/escribir recursos de `companyId`? */
export function canAccessCompany(ctx: SessionContext | null, companyId: string): boolean {
  if (!ctx) return false;
  if (isInternalUserRole(ctx.roles)) return true;
  if (!ctx.companyId) return false;
  return ctx.companyId === companyId;
}

/** Igual que canAccessCompany pero lanza ForbiddenError (usar en servicios). */
export function assertCompanyAccess(ctx: SessionContext | null, companyId: string): void {
  if (!canAccessCompany(ctx, companyId)) throw new ForbiddenError();
}

/** Recursos ligados al usuario (carrito): solo su dueño. */
export function assertOwnUser(ctx: SessionContext | null, userId: string): void {
  if (!ctx || ctx.user.id !== userId) throw new ForbiddenError();
}

/** Resuelve el companyId sobre el que operar: el de la sesión (nunca desde el formulario). */
export function resolveCompanyId(ctx: SessionContext): string | null {
  return isInternalUserRole(ctx.roles) ? ctx.companyId : ctx.companyId;
}
