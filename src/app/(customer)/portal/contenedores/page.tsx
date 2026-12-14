import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { formatMoney, formatNumber } from "@/lib/money";
import { listContainers, ContainerError } from "@/modules/containers/service";
import { createContainerAction, duplicateContainerAction, archiveContainerAction } from "@/modules/containers/actions";
import { AdminAlerts } from "@/components/admin/alerts";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Contenedores comerciales" };

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "badge-neutral", SENT: "badge-warn", CONVERTED: "badge-ok", ARCHIVED: "badge-danger",
};

export default async function ContainersPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/portal/contenedores");
  let containers: Awaited<ReturnType<typeof listContainers>> = [];
  let loadError: string | null = null;
  try {
    containers = await listContainers(ctx);
  } catch (e) {
    loadError = e instanceof ContainerError ? e.message : "No se pudieron cargar los contenedores.";
  }
  const types = await prisma.containerType.findMany({ where: { isActive: true }, orderBy: { planningCapacityM3: "asc" } });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Contenedores comerciales</h1>
          <div className="breadcrumb">Borradores de compra por volumen (RN-B01) — no garantizan espacio de carga</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />
      {loadError ? <p className="form-error">{loadError}</p> : null}

      <section className="panel">
        <b className="text-[15px]">Nuevo borrador</b>
        <form action={createContainerAction} className="mt-3 grid gap-2 md:grid-cols-[1.4fr_1fr_1fr_auto]">
          <input name="name" placeholder="Nombre (Reposición verano 2026)" required className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <select name="containerTypeId" required className="rounded-sm border border-line px-2.5 py-2 text-sm" defaultValue={types[0]?.id ?? ""}>
            {types.map((t) => (
              <option key={t.id} value={t.id}>{t.name} · plan {formatNumber(Number(t.planningCapacityM3), 1)} m³ · {formatNumber(Number(t.maxPayloadKg), 0)} kg</option>
            ))}
          </select>
          <input name="notes" placeholder="Notas (opcional)" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          <button className="btn btn-primary" type="submit">Crear borrador</button>
        </form>
        <p className="mt-2 text-xs text-muted">Tipos con capacidades configurables en administración (RN-B02): 20FT 28 m³/28.200 kg · 40FT 60 m³/26.700 kg · 40HC 68 m³/28.600 kg.</p>
      </section>

      {containers.length === 0 && !loadError ? (
        <div className="mt-5">
          <EmptyState icon="🚢" title="Sin contenedores comerciales" text="Crea un borrador, agregá productos por bulto y mirá cómo se llena el contenedor con la ocupación estimada (RN-B03)." />
        </div>
      ) : null}

      <div className="mt-5 grid gap-3">
        {containers.map((c) => (
          <div key={c.id} className="panel">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Link href={`/portal/contenedores/${c.id}`} className="font-bold text-primary">{c.name}</Link>
                <span className={`badge ${STATUS_BADGE[c.status] ?? "badge-neutral"} ml-2`}>{c.status}</span>
                <div className="mt-0.5 text-xs text-muted">{c.code} · {c.typeName} · {c.lineCount} línea(s)</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <form action={duplicateContainerAction}>
                  <input type="hidden" name="containerId" value={c.id} />
                  <button className="btn btn-ghost btn-sm" type="submit">Duplicar</button>
                </form>
                {c.status !== "ARCHIVED" && c.status !== "CONVERTED" ? (
                  <form action={archiveContainerAction}>
                    <input type="hidden" name="containerId" value={c.id} />
                    <button className="btn btn-danger btn-sm" type="submit">Archivar</button>
                  </form>
                ) : null}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span className="text-muted">Ocupación <b className={c.metrics.occupancyLevel === "over" ? "text-danger" : c.metrics.occupancyLevel === "near" ? "text-warn" : "text-ink num"}>{c.metrics.occupancyPct.toFixed(1)} %</b></span>
              <span className="text-muted">Volumen <b className="num">{formatNumber(c.metrics.volumeM3, 3)} m³</b></span>
              <span className="text-muted">Peso <b className="num">{formatNumber(c.metrics.weightKg, 0)} kg</b></span>
              <span className="text-muted">Valor <b className="num">{formatMoney(c.metrics.totalValue, c.currencyCode)}</b></span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-line">
              <div
                className={`h-full ${c.metrics.occupancyLevel === "over" ? "bg-danger" : c.metrics.occupancyLevel === "near" ? "bg-warn" : "bg-primary"}`}
                style={{ width: `${Math.min(100, c.metrics.occupancyPct)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
