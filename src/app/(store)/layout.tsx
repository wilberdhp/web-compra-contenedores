import Link from "next/link";

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="flex items-center gap-2 text-lg font-extrabold tracking-wide">
            <span className="grid h-8 w-8 place-items-center rounded bg-accent font-black text-[#241703]">A</span>
            Andinex
          </Link>
          <nav className="nav-links flex flex-wrap gap-1">
            <Link href="/">Inicio</Link>
            <Link href="/catalogo">Catálogo</Link>
            <Link href="/catalogo">Categorías</Link>
            <Link href="/ayuda">Ayuda</Link>
            <Link href="/contacto">Contacto</Link>
          </nav>
          <form action="/catalogo" className="searchbar">
            <input type="search" name="q" placeholder="Buscar productos por nombre o SKU…" aria-label="Buscar productos" />
            <button type="submit" aria-label="Buscar">🔍</button>
          </form>
          <div className="flex items-center gap-2">
            <Link href="/login" className="btn btn-ghost btn-sm text-white" style={{ borderColor: "rgba(255,255,255,.25)" }}>
              Ingresar
            </Link>
            <Link href="/registro" className="btn btn-accent btn-sm">
              Registrarse
            </Link>
          </div>
        </div>
      </header>
      {children}
      <footer className="mt-8 py-8 text-sm text-[#BFD3E3]" style={{ background: "var(--primary-700)" }}>
        <div className="mx-auto grid max-w-6xl gap-6 px-5 md:grid-cols-3">
          <div>
            <div className="mb-2 flex items-center gap-2 text-lg font-extrabold text-white">
              <span className="grid h-8 w-8 place-items-center rounded bg-accent font-black text-[#241703]">A</span>
              Andinex
            </div>
            <p>Plataforma B2B de abastecimiento mayorista e importaciones: catálogo por volumen, cotizaciones, consolidación y seguimiento.</p>
          </div>
          <div>
            <h4 className="mb-2 font-bold text-white">Comercial</h4>
            <Link href="/catalogo" className="block py-0.5">Catálogo mayorista</Link>
            <Link href="/contacto" className="block py-0.5">Solicitar cotización</Link>
            <Link href="/portal" className="block py-0.5">Portal de clientes</Link>
          </div>
          <div>
            <h4 className="mb-2 font-bold text-white">Contacto</h4>
            <p>comercial@andinex.demo</p>
            <p>Lun–Vie 9:00–18:00</p>
          </div>
        </div>
        <div className="mx-auto mt-6 max-w-6xl px-5 text-xs opacity-80">
          © 2026 Andinex — proyecto de demostración. Fase 2: infraestructura y autenticación.
        </div>
      </footer>
    </div>
  );
}
