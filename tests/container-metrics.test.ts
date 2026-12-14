import { describe, expect, it } from "vitest";
import { computeContainerMetrics } from "@/modules/containers/metrics";

/**
 * RN-B03 ocupación (igual en servidor y prototipo, ±0,01 m³),
 * RN-B04 advertencias (≥90 % / >100 % / peso), RN-B05 métricas mostradas.
 * Tipo de referencia RN-B02: 40 ft HC — plan 68,0 m³, payload 28.600 kg, nominal 76,4 m³.
 */
const HC = { plan: 68.0, payload: 28600, nominal: 76.4 };

describe("RN-B03 — ocupación del contenedor comercial", () => {
  it("ocupación % = volumen / capacidad útil × 100 (±0,01)", () => {
    // 1 bulto de 0,48 m³ y 2 bultos de 0,36 m³ → 1,20 m³ de 68 → 1,7647… ≈ 1,76 %
    const m = computeContainerMetrics(
      [ { lineTotal: 1140.72, volumeM3: 0.48, weightKg: 400 }, { lineTotal: 900, volumeM3: 0.72, weightKg: 600 } ],
      HC.plan, HC.payload, HC.nominal,
    );
    expect(m.volumeM3).toBeCloseTo(1.2, 6);
    expect(m.occupancyPct).toBeCloseTo(1.76, 2);
    expect(m.remainingM3).toBeCloseTo(66.8, 6);
    expect(m.occupancyLevel).toBe("ok");
  });

  it("redondeo a 2 decimales coincide con el prototipo (caso exacto)", () => {
    // 61.2 m³ de 68 → 90 % exacto
    const m = computeContainerMetrics([{ lineTotal: 5000, volumeM3: 61.2, weightKg: 9000 }], HC.plan, HC.payload, HC.nominal);
    expect(m.occupancyPct).toBe(90);
    expect(m.occupancyLevel).toBe("near");
  });
});

describe("RN-B04 — advertencias", () => {
  it("≥ 90 % → 'casi completo'", () => {
    const m = computeContainerMetrics([{ lineTotal: 100, volumeM3: 65, weightKg: 1000 }], HC.plan, HC.payload, HC.nominal);
    expect(m.warnings.some((w) => w.includes("casi completo"))).toBe(true);
    expect(m.warnings.some((w) => w.includes("Exceso"))).toBe(false);
  });

  it("> 100 % → advertencia de exceso (se permite guardar)", () => {
    const m = computeContainerMetrics([{ lineTotal: 100, volumeM3: 70, weightKg: 1000 }], HC.plan, HC.payload, HC.nominal);
    expect(m.occupancyLevel).toBe("over");
    expect(m.warnings.some((w) => w.includes("Exceso de ocupación"))).toBe(true);
  });

  it("peso > payload → advertencia por peso", () => {
    const m = computeContainerMetrics([{ lineTotal: 100, volumeM3: 10, weightKg: 29000 }], HC.plan, HC.payload, HC.nominal);
    expect(m.warnings.some((w) => w.includes("payload máximo"))).toBe(true);
  });

  it("siempre recuerda que lo nominal no es garantía", () => {
    const m = computeContainerMetrics([], HC.plan, HC.payload, HC.nominal);
    expect(m.warnings.some((w) => w.includes("nominales"))).toBe(true);
  });
});

describe("RN-B05 — métricas mostradas", () => {
  it("volumen, capacidad, ocupado, restante, %, peso y valor comercial", () => {
    const m = computeContainerMetrics(
      [ { lineTotal: 1140.72, volumeM3: 0.48, weightKg: 400 }, { lineTotal: 2256.9, volumeM3: 0.9, weightKg: 800 } ],
      HC.plan, HC.payload, HC.nominal,
    );
    expect(m.totalValue).toBeCloseTo(3397.62, 2);
    expect(m.weightKg).toBeCloseTo(1200, 3);
    expect(m.planningCapacityM3).toBe(68);
    expect(m.nominalCapacityM3).toBe(76.4);
    expect(m.maxPayloadKg).toBe(28600);
    expect(m.payloadPct).toBeCloseTo(4.2, 1);
  });

  it("contenedor vacío → ceros sin advertencia de exceso", () => {
    const m = computeContainerMetrics([], HC.plan, HC.payload, HC.nominal);
    expect(m).toMatchObject({ volumeM3: 0, weightKg: 0, totalValue: 0, occupancyPct: 0, occupancyLevel: "ok" });
  });
});
