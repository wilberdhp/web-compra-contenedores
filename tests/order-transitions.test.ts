import { describe, expect, it } from "vitest";
import { ORDER_TRANSITIONS, validateTransition, notificationForStatus } from "@/modules/orders/service";
import type { OrderStatus } from "@prisma/client";

/** Máquina de estados RN-O01…O05 — docs/BUSINESS_RULES.md §4. */

describe("tabla de transiciones de pedidos", () => {
  it("camino feliz completo DRAFT → DELIVERED (interno)", () => {
    const path: Array<[OrderStatus, OrderStatus]> = [
      ["DRAFT", "SUBMITTED"], ["SUBMITTED", "UNDER_REVIEW"], ["UNDER_REVIEW", "QUOTED"],
      ["QUOTED", "PENDING_ACCEPTANCE"], ["PENDING_ACCEPTANCE", "CONFIRMED"],
      ["CONFIRMED", "PROCESSING"], ["PROCESSING", "IN_LOGISTICS"],
      ["IN_LOGISTICS", "IN_TRANSIT"], ["IN_TRANSIT", "DELIVERED"],
    ];
    for (const [from, to] of path) {
      expect(validateTransition(from, to, "internal").ok).toBe(true);
    }
  });

  it("transiciones inválidas rechazadas (criterio 409)", () => {
    expect(validateTransition("DRAFT", "CONFIRMED", "internal").ok).toBe(false);
    expect(validateTransition("SUBMITTED", "DELIVERED", "internal").ok).toBe(false);
    expect(validateTransition("IN_TRANSIT", "CONFIRMED", "internal").ok).toBe(false);
    expect(validateTransition("PENDING_ACCEPTANCE", "PROCESSING", "internal").ok).toBe(false);
    expect(validateTransition("DRAFT", "PROCESSING", "customer").ok).toBe(false);
  });

  it("estados terminales no admiten más transiciones (RN-O04)", () => {
    for (const t of ["REJECTED", "CANCELLED", "DELIVERED"] as OrderStatus[]) {
      expect(validateTransition(t, "SUBMITTED", "internal").ok).toBe(false);
      expect(validateTransition(t, "CANCELLED", "internal").ok).toBe(false);
    }
  });

  it("el cliente solo envía, confirma/rechaza propuesta y cancela borrador", () => {
    expect(validateTransition("DRAFT", "SUBMITTED", "customer").ok).toBe(true);
    expect(validateTransition("PENDING_ACCEPTANCE", "CONFIRMED", "customer").ok).toBe(true);
    expect(validateTransition("PENDING_ACCEPTANCE", "REJECTED", "customer").ok).toBe(true);
    expect(validateTransition("DRAFT", "CANCELLED", "customer").ok).toBe(true);
    // vendedor/admin internals: el cliente NO pasa a revisión ni cotiza
    expect(validateTransition("SUBMITTED", "UNDER_REVIEW", "customer").ok).toBe(false);
    expect(validateTransition("CONFIRMED", "PROCESSING", "customer").ok).toBe(false);
  });

  it("PENDING_INFO existe y sale hacia revisión o cotizado", () => {
    expect(validateTransition("SUBMITTED", "PENDING_INFO", "internal").ok).toBe(true);
    expect(validateTransition("PENDING_INFO", "QUOTED", "internal").ok).toBe(true);
    expect(validateTransition("PENDING_INFO", "UNDER_REVIEW", "internal").ok).toBe(true);
    expect(validateTransition("PENDING_INFO", "DELIVERED", "internal").ok).toBe(false);
  });

  it("cada transición interna del flujo exige permiso; el destino DELIVERED nunca exige motivo", () => {
    const all = Object.values(ORDER_TRANSITIONS).flat();
    expect(all.every((t) => t.actor === "customer" || !!t.permission)).toBe(true);
    expect(all.filter((t) => t.to === "DELIVERED").every((t) => !["REJECTED", "CANCELLED"].includes(t.to))).toBe(true);
  });
});

describe("RN-O02 — notificación por estado destino", () => {
  it("mapea SUBMITTED/CONFIRMED/IN_TRANSIT/DELIVERED a sus tipos", () => {
    expect(notificationForStatus("ORD-1", "SUBMITTED", "ORD-1").type).toBe("ORDER_RECEIVED");
    expect(notificationForStatus("ORD-1", "CONFIRMED", "ORD-1").type).toBe("ORDER_CONFIRMED");
    expect(notificationForStatus("ORD-1", "IN_TRANSIT", "ORD-1").type).toBe("SHIPMENT_UPDATED");
    expect(notificationForStatus("ORD-1", "DELIVERED", "ORD-1").type).toBe("DELIVERY_COMPLETED");
  });

  it("otros estados → ORDER_UPDATED genérico", () => {
    expect(notificationForStatus("ORD-1", "UNDER_REVIEW", "ORD-1").type).toBe("ORDER_UPDATED");
  });
});
