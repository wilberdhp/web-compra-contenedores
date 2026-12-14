import { describe, expect, it } from "vitest";
import { canAccessCompany, isInternalUserRole, assertOwnUser, ForbiddenError } from "@/lib/company-access";
import type { SessionContext } from "@/lib/session";

/**
 * Aislamiento por empresa (criterio Fase 4): usuario de la empresa A no puede
 * leer ni escribir recursos de la empresa B (pruebas de IDOR a nivel de guardia).
 */
function ctx(overrides: Partial<SessionContext> = {}): SessionContext {
  return {
    user: { id: "u-a1", name: "Usuario A", email: "a@empresaA.com" },
    roles: ["CUSTOMER"],
    companyId: "company-A",
    companyName: "Empresa A",
    companyStatus: "APPROVED",
    ...overrides,
  } as SessionContext;
}

describe("aislamiento por empresa (IDOR)", () => {
  it("usuario de empresa A accede solo a recursos de empresa A", () => {
    expect(canAccessCompany(ctx(), "company-A")).toBe(true);
    expect(canAccessCompany(ctx(), "company-B")).toBe(false);
  });

  it("un usuario sin empresa no accede a recursos empresariales", () => {
    expect(canAccessCompany(ctx({ companyId: null, companyName: null }), "company-B")).toBe(false);
  });

  it("roles internos operan cualquier empresa; CUSTOMER no", () => {
    expect(canAccessCompany(ctx({ roles: ["ADMIN"] }), "company-B")).toBe(true);
    expect(canAccessCompany(ctx({ roles: ["SUPER_ADMIN"] }), "company-B")).toBe(true);
    expect(isInternalUserRole(["CUSTOMER"])).toBe(false);
    expect(isInternalUserRole(["PURCHASING"])).toBe(true);
  });

  it("sin sesión no hay acceso", () => {
    expect(canAccessCompany(null, "company-A")).toBe(false);
  });

  it("assertOwnUser bloquea el carrito de otro usuario", () => {
    expect(() => assertOwnUser(ctx(), "u-a1")).not.toThrow();
    expect(() => assertOwnUser(ctx(), "u-b1")).toThrow(ForbiddenError);
    expect(() => assertOwnUser(null, "u-a1")).toThrow(ForbiddenError);
  });
});
