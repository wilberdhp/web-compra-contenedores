import { describe, expect, it } from "vitest";
import { can, requirePermission, ROLE_PERMISSIONS, PERMISSIONS, type RoleName } from "@/lib/permissions";
import { AppError } from "@/lib/errors";

/**
 * Criterio de aceptación de la Fase 2: la matriz de permisos
 * coincide con docs/BUSINESS_RULES.md §11.
 */
describe("RBAC — matriz de permisos", () => {
  it("SUPER_ADMIN tiene wildcard: concede cualquier permiso", () => {
    expect(ROLE_PERMISSIONS.SUPER_ADMIN).toContain("*");
    expect(can(["SUPER_ADMIN"], "audit.read")).toBe(true);
    expect(can(["SUPER_ADMIN"], "roles.manage")).toBe(true);
  });

  it("ADMIN gestiona todo excepto roles.manage", () => {
    expect(can(["ADMIN"], "orders.manage_status")).toBe(true);
    expect(can(["ADMIN"], "settings.manage")).toBe(true);
    expect(can(["ADMIN"], "roles.manage")).toBe(false);
  });

  it("CUSTOMER compra y cotiza, pero no administra", () => {
    expect(can(["CUSTOMER"], "orders.create")).toBe(true);
    expect(can(["CUSTOMER"], "quotations.respond")).toBe(true);
    expect(can(["CUSTOMER"], "orders.update")).toBe(false);
    expect(can(["CUSTOMER"], "settings.manage")).toBe(false);
    expect(can(["CUSTOMER"], "audit.read")).toBe(false);
  });

  it("roles operativos conceden exactamente su área", () => {
    expect(can(["WAREHOUSE"], "inventory.manage")).toBe(true);
    expect(can(["WAREHOUSE"], "invoices.manage")).toBe(false);
    expect(can(["LOGISTICS"], "logistics.manage")).toBe(true);
    expect(can(["LOGISTICS"], "payments.manage")).toBe(false);
    expect(can(["ACCOUNTING"], "payments.register")).toBe(true);
    expect(can(["ACCOUNTING"], "products.create")).toBe(false);
    expect(can(["SALES"], "quotations.manage")).toBe(true);
    expect(can(["SALES"], "inventory.manage")).toBe(false);
  });

  it("todos los roles definidos solo usan permisos del catálogo", () => {
    const catalog = new Set(PERMISSIONS.map((p) => p.code as string));
    catalog.add("*");
    for (const [role, granted] of Object.entries(ROLE_PERMISSIONS)) {
      for (const code of granted) {
        expect(catalog.has(code), `${role} → ${code}`).toBe(true);
      }
    }
  });

  it("requirePermission lanza 403 real (AppError FORBIDDEN) sin permiso", () => {
    expect(() => requirePermission(["CUSTOMER"], "settings.manage")).toThrowError(AppError);
    try {
      requirePermission(["CUSTOMER"], "settings.manage");
    } catch (e) {
      const err = e as AppError;
      expect(err.code).toBe("FORBIDDEN");
      expect(err.status).toBe(403);
    }
  });

  it("requirePermission no lanza con permiso concedido", () => {
    expect(() => requirePermission(["CUSTOMER"], "carts.use")).not.toThrow();
  });

  it("roles desconocidos no conceden nada", () => {
    expect(can(["HACKER_ROLE" as RoleName], "products.read")).toBe(false);
  });
});
