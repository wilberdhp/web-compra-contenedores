import Link from "next/link";
import { formatMoney } from "@/lib/money";
import type { CatalogListItem } from "@/modules/catalog/queries";

/** Visual determinista sin imágenes externas: gradiente por categoría. */
const CATEGORY_ART: Record<string, { icon: string; gradient: string }> = {
  electrodomesticos: { icon: "🔌", gradient: "linear-gradient(135deg,#0B3B5C,#1A6FA8)" },
  cocina: { icon: "🍳", gradient: "linear-gradient(135deg,#7A4A21,#C67B3C)" },
  herramientas: { icon: "🛠️", gradient: "linear-gradient(135deg,#37474F,#78909C)" },
  iluminacion: { icon: "💡", gradient: "linear-gradient(135deg,#B9770E,#E8A33D)" },
  textil: { icon: "👟", gradient: "linear-gradient(135deg,#4A148C,#7E57C2)" },
  juguetes: { icon: "🧸", gradient: "linear-gradient(135deg,#AD1457,#E91E63)" },
  aseo: { icon: "🧴", gradient: "linear-gradient(135deg,#00695C,#26A69A)" },
  plasticos: { icon: "📦", gradient: "linear-gradient(135deg,#0B3B5C,#4A7A9B)" },
};

function artFor(slug: string | null): { icon: string; gradient: string } {
  if (!slug) return { icon: "📦", gradient: "linear-gradient(135deg,#0B3B5C,#4A7A9B)" };
  const key = Object.keys(CATEGORY_ART).find((k) => slug.includes(k.split("").slice(0, 5).join("")));
  return CATEGORY_ART[key ?? ""] ?? { icon: "📦", gradient: "linear-gradient(135deg,#0B3B5C,#4A7A9B)" };
}

export function ProductThumb({ slug, className }: { slug: string | null; className?: string }) {
  const art = artFor(slug);
  return (
    <div className={`grid place-items-center text-5xl text-white ${className ?? ""}`} style={{ background: art.gradient }}>
      <span aria-hidden>{art.icon}</span>
    </div>
  );
}

interface ProductCardProps {
  product: CatalogListItem;
  price: { amount: number; currencyCode: string } | null;
}

export function ProductCard({ product, price }: ProductCardProps) {
  return (
    <Link href={`/catalogo/${product.slug}`} className="rounded border border-line bg-surface transition hover:border-primary hover:shadow-card">
      <ProductThumb slug={product.category?.slug ?? null} className="h-36 w-full rounded-t" />
      <div className="p-3.5">
        <div className="flex items-center gap-1.5 text-[11.5px] text-muted">
          <span>{product.brand?.name ?? "Sin marca"}</span>
          <span aria-hidden>·</span>
          <span>{product.category?.name}</span>
        </div>
        <b className="mt-1 block text-sm leading-snug">{product.name}</b>
        <div className="mt-1 text-xs text-muted">SKU {product.sku}</div>
        {price ? (
          <div className="mt-2.5">
            <b className="text-[15px]">{formatMoney(price.amount, price.currencyCode)}</b>
            <span className="text-xs text-muted"> / unidad</span>
          </div>
        ) : (
          <div className="mt-2.5 text-[14px] font-semibold text-muted">Precio a consultar</div>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className="badge badge-primary">
            Mín. {String(product.minOrderQty)} {product.minOrderUnit === "BULK" ? `bulto(s) ×${product.unitsPerBulk}` : product.minOrderUnit.toLowerCase()}
          </span>
          {product.supplierLeadTimeDays ? <span className="badge badge-neutral">Entrega ~{product.supplierLeadTimeDays} días</span> : null}
        </div>
      </div>
    </Link>
  );
}
