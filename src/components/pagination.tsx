import Link from "next/link";

/** Paginación por links (sin JS) preservando los filtros actuales. */
export function Pagination({
  basePath,
  params,
  page,
  pages,
}: {
  basePath: string;
  params: Record<string, string | undefined>;
  page: number;
  pages: number;
}) {
  if (pages <= 1) return null;
  const buildUrl = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
    if (p > 1) sp.set("pagina", String(p));
    const qs = sp.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((p) => Math.abs(p - page) <= 2 || p === 1 || p === pages);

  return (
    <nav className="mt-6 flex items-center justify-center gap-1.5" aria-label="Paginación">
      {page > 1 ? (
        <Link href={buildUrl(page - 1)} className="btn btn-ghost btn-sm">← Anterior</Link>
      ) : null}
      {nums.map((p, i) => (
        <span key={p} className="flex items-center gap-1.5">
          {i > 0 && p - nums[i - 1]! > 1 ? <span className="text-muted">…</span> : null}
          <Link
            href={buildUrl(p)}
            className={`btn btn-sm ${p === page ? "btn-primary" : "btn-ghost"}`}
            aria-current={p === page ? "page" : undefined}
          >
            {p}
          </Link>
        </span>
      ))}
      {page < pages ? (
        <Link href={buildUrl(page + 1)} className="btn btn-ghost btn-sm">Siguiente →</Link>
      ) : null}
    </nav>
  );
}
