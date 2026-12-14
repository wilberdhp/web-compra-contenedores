import { describe, expect, test } from "vitest";
import { evaluateLoadPlan } from "../src/modules/logistics/service";

/**
 * RN-L04 con umbrales de RN-B04: ≥90 % "casi completo", >100 % exceso
 * (se guarda pero se marca), peso > payload advertido; siempre se recuerda
 * que la capacidad nominal no es garantía.
 */

const base = { planningCapacityM3: 60, maxPayloadKg: 26000 };

describe("logística — evaluateLoadPlan (RN-L04/RN-B04)", () => {
  test("carga normal sin advertencias de capacidad", () => {
    const r = evaluateLoadPlan({ ...base, plannedVolumeM3: 30, plannedWeightKg: 10000 });
    expect(r.occupancyPct).toBe(50);
    expect(r.warnings.some((w) => w.level === "EXCESS")).toBe(false);
    expect(r.warnings.some((w) => w.level === "WARNING")).toBe(false);
    expect(r.warnings.some((w) => w.level === "INFO")).toBe(true);
  });

  test("≥90 % → advertencia de casi completo", () => {
    const r = evaluateLoadPlan({ ...base, plannedVolumeM3: 55, plannedWeightKg: 10000 });
    expect(r.occupancyPct).toBeCloseTo(91.7, 1);
    expect(r.warnings.some((w) => w.level === "WARNING" && w.message.includes("Casi completo"))).toBe(true);
  });

  test(">100 % → advertencia de exceso", () => {
    const r = evaluateLoadPlan({ ...base, plannedVolumeM3: 65, plannedWeightKg: 10000 });
    expect(r.occupancyPct).toBeCloseTo(108.3, 1);
    expect(r.warnings.some((w) => w.level === "EXCESS" && w.message.includes("Exceso"))).toBe(true);
  });

  test("peso sobre payload → advertencia por peso", () => {
    const r = evaluateLoadPlan({ ...base, plannedVolumeM3: 20, plannedWeightKg: 27000 });
    expect(r.weightPct).toBeCloseTo(103.8, 1);
    expect(r.warnings.some((w) => w.level === "EXCESS" && w.message.includes("payload"))).toBe(true);
  });

  test("capacidad cero no divide por cero", () => {
    const r = evaluateLoadPlan({ ...base, planningCapacityM3: 0, maxPayloadKg: 0, plannedVolumeM3: 10, plannedWeightKg: 500 });
    expect(r.occupancyPct).toBe(0);
    expect(r.weightPct).toBe(0);
  });
});
