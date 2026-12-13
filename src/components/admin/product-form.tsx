import { upsertProduct } from "@/modules/catalog/actions/catalog-items";

export interface ProductFormData {
  id?: string;
  sku?: string;
  name?: string;
  slug?: string;
  description?: string | null;
  categoryId?: string;
  brandId?: string | null;
  supplierId?: string | null;
  status?: string;
  currencyCode?: string;
  basePrice?: string;
  unitsPerBulk?: string;
  bulkPrice?: string | null;
  volumePerBulkM3?: string;
  weightPerBulkKg?: string;
  lengthCm?: string | null;
  widthCm?: string | null;
  heightCm?: string | null;
  minOrderQty?: string;
  minOrderUnit?: string;
  availableForOrder?: boolean;
  taxRatePct?: string;
  supplierLeadTimeDays?: string | null;
}

export function ProductForm({
  categories,
  brands,
  suppliers,
  product,
  isNew,
}: {
  categories: Array<{ id: string; name: string; parentName: string | null }>;
  brands: Array<{ id: string; name: string }>;
  suppliers: Array<{ id: string; legalName: string; code: string }>;
  product?: ProductFormData;
  isNew: boolean;
}) {
  return (
    <form action={upsertProduct} className="panel">
      {product?.id ? <input type="hidden" name="id" value={product.id} /> : null}
      <div className="grid gap-x-5 gap-y-0 md:grid-cols-2">
        <div className="field">
          <label htmlFor="sku">SKU *</label>
          <input id="sku" name="sku" required defaultValue={product?.sku} placeholder="ELC-AR-1001" />
        </div>
        <div className="field">
          <label htmlFor="name">Nombre *</label>
          <input id="name" name="name" required defaultValue={product?.name} placeholder="Pava eléctrica acero 1,7 L" />
        </div>
        <div className="field">
          <label htmlFor="slug">Slug (URL)</label>
          <input id="slug" name="slug" defaultValue={product?.slug} placeholder="se genera desde el nombre" />
        </div>
        <div className="field">
          <label htmlFor="status">Estado</label>
          <select id="status" name="status" defaultValue={product?.status ?? "DRAFT"}>
            {["DRAFT", "ACTIVE", "ARCHIVED", "DISCONTINUED"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="categoryId">Categoría *</label>
          <select id="categoryId" name="categoryId" required defaultValue={product?.categoryId}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.parentName ? `${c.parentName} › ${c.name}` : c.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="brandId">Marca</label>
          <select id="brandId" name="brandId" defaultValue={product?.brandId ?? ""}>
            <option value="">— Sin marca —</option>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="supplierId">Proveedor principal</label>
          <select id="supplierId" name="supplierId" defaultValue={product?.supplierId ?? ""}>
            <option value="">— Sin proveedor —</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.legalName}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="currencyCode">Moneda</label>
          <select id="currencyCode" name="currencyCode" defaultValue={product?.currencyCode ?? "USD"}>
            {["USD", "EUR", "ARS", "CLP"].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="basePrice">Precio unitario base *</label>
          <input id="basePrice" name="basePrice" type="number" step="0.0001" min="0" required defaultValue={product?.basePrice ?? "0"} />
        </div>
        <div className="field">
          <label htmlFor="unitsPerBulk">Unidades por bulto *</label>
          <input id="unitsPerBulk" name="unitsPerBulk" type="number" min="1" required defaultValue={product?.unitsPerBulk ?? "12"} />
        </div>
        <div className="field">
          <label htmlFor="bulkPrice">Precio por bulto (opcional)</label>
          <input id="bulkPrice" name="bulkPrice" type="number" step="0.0001" min="0" defaultValue={product?.bulkPrice ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="taxRatePct">IVA %</label>
          <input id="taxRatePct" name="taxRatePct" type="number" step="0.01" min="0" max="100" defaultValue={product?.taxRatePct ?? "0"} />
        </div>
        <div className="field">
          <label htmlFor="volumePerBulkM3">Volumen por bulto (m³) *</label>
          <input id="volumePerBulkM3" name="volumePerBulkM3" type="number" step="0.000001" min="0" required defaultValue={product?.volumePerBulkM3 ?? "0.01"} />
        </div>
        <div className="field">
          <label htmlFor="weightPerBulkKg">Peso por bulto (kg) *</label>
          <input id="weightPerBulkKg" name="weightPerBulkKg" type="number" step="0.001" min="0" required defaultValue={product?.weightPerBulkKg ?? "1"} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="field"><label htmlFor="lengthCm">L (cm)</label><input id="lengthCm" name="lengthCm" type="number" step="0.1" min="0" defaultValue={product?.lengthCm ?? ""} /></div>
          <div className="field"><label htmlFor="widthCm">An (cm)</label><input id="widthCm" name="widthCm" type="number" step="0.1" min="0" defaultValue={product?.widthCm ?? ""} /></div>
          <div className="field"><label htmlFor="heightCm">Al (cm)</label><input id="heightCm" name="heightCm" type="number" step="0.1" min="0" defaultValue={product?.heightCm ?? ""} /></div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="field">
            <label htmlFor="minOrderQty">Mínimo de compra *</label>
            <input id="minOrderQty" name="minOrderQty" type="number" step="0.001" min="0.001" required defaultValue={product?.minOrderQty ?? "1"} />
          </div>
          <div className="field">
            <label htmlFor="minOrderUnit">Unidad del mínimo</label>
            <select id="minOrderUnit" name="minOrderUnit" defaultValue={product?.minOrderUnit ?? "BULK"}>
              {["UNIT", "BOX", "PACKAGE", "BULK"].map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="supplierLeadTimeDays">Lead time del proveedor (días)</label>
          <input id="supplierLeadTimeDays" name="supplierLeadTimeDays" type="number" min="1" max="365" defaultValue={product?.supplierLeadTimeDays ?? ""} />
        </div>
        <div className="field">
          <label>Disponibilidad</label>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" name="availableForOrder" defaultChecked={product?.availableForOrder ?? true} />
            Disponible para pedir
          </label>
        </div>
        <div className="field md:col-span-2">
          <label htmlFor="description">Descripción</label>
          <textarea id="description" name="description" rows={3} defaultValue={product?.description ?? ""} />
        </div>
      </div>
      <button className="btn btn-primary" type="submit">{isNew ? "Crear producto" : "Guardar cambios"}</button>
    </form>
  );
}
