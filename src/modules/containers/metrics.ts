/**
 * RN-B03/B04/B05 — métricas y advertencias del contenedor COMERCIAL.
 * Funciones puras: ocupación y advertencias idénticas en servidor y UI.
 * El volumen llega ya normalizado a m³ (las líneas calculan con la
 * equivalencia del producto; conversión ft³→m³ implícita en los datos).
 */

export interface ContainerLineMetrics {
  lineTotal: number;
  volumeM3: number;
  weightKg: number;
}

export interface ContainerMetrics {
  /** Capacidad útil de planificación del tipo (m³) — RN-B02. */
  planningCapacityM3: number;
  /** Capacidad nominal (referencia, no garantía) — RN-B01/B02. */
  nominalCapacityM3: number;
  maxPayloadKg: number;
  volumeM3: number;
  weightKg: number;
  totalValue: number;
  remainingM3: number;
  occupancyPct: number;
  payloadPct: number;
  warnings: string[];
  /** Nivel de ocupación para estilos: ok (<90), near (≥90), over (>100). */
  occupancyLevel: "ok" | "near" | "over";
}

const num = (v: number | string | null | undefined): number => Number(v ?? 0);
export const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export function computeContainerMetrics(
  lines: ContainerLineMetrics[],
  planningCapacityM3: number,
  maxPayloadKg: number,
  nominalCapacityM3: number,
): ContainerMetrics {
  const volumeM3 = round(lines.reduce((s, l) => s + num(l.volumeM3), 0), 6);
  const weightKg = round(lines.reduce((s, l) => s + num(l.weightKg), 0), 3);
  const totalValue = round(lines.reduce((s, l) => s + num(l.lineTotal), 0), 2);
  const capacity = num(planningCapacityM3);
  const occupancyPct = capacity > 0 ? round((volumeM3 / capacity) * 100, 2) : 0;
  const remainingM3 = round(Math.max(0, capacity - volumeM3), 6);
  const payload = num(maxPayloadKg);
  const payloadPct = payload > 0 ? round((weightKg / payload) * 100, 2) : 0;

  const warnings: string[] = [];
  // RN-B04: ≥ 90 % → "casi completo"; > 100 % → exceso (se permite guardar, marcado);
  // peso > payload → advertencia por peso; siempre el aviso de que nominal ≠ garantía.
  if (occupancyPct > 100) {
    warnings.push(
      `⚠️ Exceso de ocupación: ${occupancyPct.toFixed(1)} % de la capacidad útil (${volumeM3.toFixed(3)} m³ de ${capacity.toFixed(1)} m³). Podés guardarlo, pero revisá las líneas antes de solicitar cotización.`,
    );
  } else if (occupancyPct >= 90) {
    warnings.push(
      `📦 Contenedor casi completo: ${occupancyPct.toFixed(1)} % de ocupación (${remainingM3.toFixed(3)} m³ restantes).`,
    );
  }
  if (payload > 0 && weightKg > payload) {
    warnings.push(
      `⚖️ Peso estimado ${weightKg.toFixed(0)} kg supera el payload máximo del tipo (${payload.toFixed(0)} kg).`,
    );
  }
  warnings.push(
    "ℹ️ Las capacidades nominales son de referencia: la distribución, dimensiones y restricciones logísticas se evalúan en el área de logística (Fase 9).",
  );

  return {
    planningCapacityM3: capacity,
    nominalCapacityM3: num(nominalCapacityM3),
    maxPayloadKg: payload,
    volumeM3,
    weightKg,
    totalValue,
    remainingM3,
    occupancyPct,
    payloadPct,
    warnings,
    occupancyLevel: occupancyPct > 100 ? "over" : occupancyPct >= 90 ? "near" : "ok",
  };
}
