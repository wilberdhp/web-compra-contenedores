"use client";

import { useState } from "react";

/** Constructor de líneas para cotización manual (RN-Q02) — arma el itemsJson. */
export function LinesBuilder({
  products,
  hiddenName = "itemsJson",
}: {
  products: Array<{ id: string; name: string; sku: string }>;
  hiddenName?: string;
}) {
  const empty = { productId: "", unitType: "BULK", quantity: "" };
  const [rows, setRows] = useState<Array<typeof empty>>([{ ...empty }, { ...empty }, { ...empty }]);
  const json = JSON.stringify(
    rows
      .filter((r) => r.productId && Number(r.quantity) > 0)
      .map((r) => ({ productId: r.productId, unitType: r.unitType, quantity: Number(r.quantity) })),
  );
  const set = (i: number, patch: Partial<typeof empty>) =>
    setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  return (
    <div className="grid gap-2">
      <input type="hidden" name={hiddenName} value={json} />
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[2fr_0.8fr_0.7fr] gap-2 max-sm:grid-cols-1">
          <select value={r.productId} onChange={(e) => set(i, { productId: e.target.value })} className="rounded-sm border border-line px-2.5 py-2 text-sm">
            <option value="">Producto {i + 1}…</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
          </select>
          <select value={r.unitType} onChange={(e) => set(i, { unitType: e.target.value })} className="rounded-sm border border-line px-2.5 py-2 text-sm" aria-label="Unidad comercial">
            {["UNIT", "BOX", "PACKAGE", "BULK"].map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
          <input
            type="number" min="1" step="1" placeholder="Cant." value={r.quantity}
            onChange={(e) => set(i, { quantity: e.target.value })}
            className="rounded-sm border border-line px-2.5 py-2 text-sm" aria-label="Cantidad"
          />
        </div>
      ))}
      <button type="button" onClick={() => setRows((rs) => [...rs, { ...empty }])} className="btn btn-ghost btn-sm w-fit">+ Agregar fila</button>
    </div>
  );
}
