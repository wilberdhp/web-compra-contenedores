import type { UnitType } from "@prisma/client";
import { formatMoney, formatNumber } from "@/lib/money";

/**
 * RF-05: tabla de unidades comerciales (RF-05) con equivalencias, precio
 * resuelto en servidor para la cantidad de la unidad (RN-C06), volumen y peso.
 */
export interface UnitRow {
  id: string;
  unitType: UnitType;
  label: string;
  unitsPerUnit: number;
  price: string; // Decimal serializado
  volumeM3: string;
  weightKg: string;
  isDefault: boolean;
  resolved: { amount: number; currencyCode: string } | null;
}

const UNIT_LABEL: Record<UnitType, string> = { UNIT: "Unidad", BOX: "Caja", PACKAGE: "Paquete", BULK: "Bulto" };

export function UnitsTable({ rows, canSee }: { rows: UnitRow[]; canSee: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-muted">
            <th className="pb-2 pr-3">Unidad de venta</th>
            <th className="pb-2 pr-3">Equivalencia</th>
            <th className="pb-2 pr-3 text-right">{canSee ? "Precio" : "Precio"}</th>
            <th className="pb-2 pr-3 text-right">Volumen</th>
            <th className="pb-2 text-right">Peso</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id} className="border-t border-line">
              <td className="py-2 pr-3">
                <b>{u.label || UNIT_LABEL[u.unitType]}</b>
                {u.isDefault ? <span className="badge badge-ok ml-2">Base</span> : null}
              </td>
              <td className="py-2 pr-3 text-muted">
                {u.unitsPerUnit} {u.unitsPerUnit === 1 ? "unidad" : "unidades"}
              </td>
              <td className="py-2 pr-3 text-right num">
                {canSee && u.resolved ? (
                  <b>{formatMoney(u.resolved.amount, u.resolved.currencyCode)}</b>
                ) : (
                  <span className="text-muted">A consultar</span>
                )}
              </td>
              <td className="py-2 pr-3 text-right num text-muted">{formatNumber(u.volumeM3, 4)} m³</td>
              <td className="py-2 text-right num text-muted">{formatNumber(u.weightKg, 2)} kg</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
