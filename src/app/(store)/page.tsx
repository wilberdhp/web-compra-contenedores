import Link from "next/link";

const CATEGORIES = [
  { icon: "🔌", name: "Electrodomésticos" },
  { icon: "🍳", name: "Cocina y Hogar" },
  { icon: "🛠️", name: "Herramientas" },
  { icon: "💡", name: "Iluminación" },
  { icon: "👟", name: "Textil y Calzado" },
  { icon: "🧸", name: "Juguetes" },
  { icon: "🧴", name: "Aseo y Limpieza" },
  { icon: "📦", name: "Plásticos y Organización" },
];

const STEPS = [
  ["Explora el catálogo", "Precios por unidad y por bulto, volúmenes y mínimos de compra claros para cada producto."],
  ["Prepara tu contenedor comercial", "Agrupa productos y calcula cuánto espacio ocuparían en un 20 ft, 40 ft o 40 HC."],
  ["Solicita tu cotización", "El equipo comercial revisa tu solicitud y emite una cotización formal con vigencia."],
  ["Importamos y entregamos", "Consolidación, embarque, despacho aduanero y entrega final con seguimiento paso a paso."],
];

export default function HomePage() {
  return (
    <main>
      <section className="hero">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-20">
          <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight md:text-[42px] md:leading-tight">
            Abastecimiento mayorista, de la fábrica a tu comercio
          </h1>
          <p className="mt-4 max-w-2xl text-[#D9E5EF] md:text-lg">
            Explora un catálogo mayorista con precios por bulto, prepara tus compras por volumen en contenedores
            comerciales y sigue cada envío hasta la entrega.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/catalogo" className="btn btn-accent">Explorar catálogo</Link>
            <Link href="/contacto" className="btn btn-ghost text-white" style={{ borderColor: "rgba(255,255,255,.4)" }}>
              Solicitar cotización
            </Link>
          </div>
          <dl className="mt-10 flex flex-wrap gap-10">
            {[
              ["+2.400", "SKUs activos"],
              ["3", "tipos de contenedor"],
              ["45–60 días", "entrega puerta a puerta"],
              ["98,6 %", "pedidos entregados a tiempo"],
            ].map(([value, label]) => (
              <div key={label}>
                <dt className="sr-only">{label}</dt>
                <dd>
                  <b className="block text-2xl md:text-3xl">{value}</b>
                  <span className="text-[13px] text-[#BFD3E3]">{label}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-12">
        <h2 className="text-2xl font-bold">Categorías destacadas</h2>
        <p className="mt-1 max-w-2xl text-muted">Compra por línea de producto con mínimos de venta mayorista.</p>
        <div className="mt-6 grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-8">
          {CATEGORIES.map((c) => (
            <Link
              key={c.name}
              href="/catalogo"
              className="rounded border border-line bg-surface p-4 text-center transition hover:border-primary hover:shadow-card"
            >
              <div className="text-2xl" aria-hidden>{c.icon}</div>
              <b className="mt-2 block text-sm">{c.name}</b>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-12">
        <h2 className="text-2xl font-bold">Cómo funciona el abastecimiento</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([title, text], i) => (
            <div key={title} className="panel">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-primary font-bold text-white">{i + 1}</span>
              <h3 className="mt-3 font-bold">{title}</h3>
              <p className="mt-1 text-sm text-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
