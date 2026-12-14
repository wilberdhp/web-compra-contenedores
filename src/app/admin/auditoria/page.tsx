import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { formatDateTime } from "@/lib/money";
import { listAudit } from "@/modules/audit/service";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Auditoría operativa" };

const ENTITY_TYPES = ["company", "user", "order", "quotation", "priceList", "setting"] as const;

/** Visor de auditoría operativa (RN-U03) — actor / antes / después con filtros. */
export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ entityType?: string; action?: string; actor?: string; ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/admin/auditoria");
  const rows = await listAudit(ctx, {
    entityType: ENTITY_TYPES.includes(sp.entityType as never) ? sp.entityType : undefined,
    actionContains: sp.action?.trim() || undefined,
    actorId: sp.actor?.trim() || undefined,
    take: 120,
  });
  const actors = await prisma.user.findMany({ select: { id: true, name: true, email: true }, orderBy: { email: "asc" }, take: 100 });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Auditoría operativa</h1>
          <div className="breadcrumb">Cada operación crítica registra actor, antes y después (RN-U03) — permiso audit.read verificado en servidor</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <form className="panel grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto] max-md:grid-cols-1" method="get">
        <label className="grid gap-1 text-xs text-muted">
          Tipo de entidad
          <select name="entityType" defaultValue={sp.entityType ?? ""} className="rounded-sm border border-line px-2.5 py-2 text-sm">
            <option value="">Todas</option>
            {ENTITY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Acción contiene
          <input name="action" defaultValue={sp.action ?? ""} placeholder="p. ej. status_change" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          Actor
          <select name="actor" defaultValue={sp.actor ?? ""} className="rounded-sm border border-line px-2.5 py-2 text-sm">
            <option value="">Todos</option>
            {actors.map((a) => <option key={a.id} value={a.id}>{a.name ?? a.email}</option>)}
          </select>
        </label>
        <div className="flex items-end"><button className="btn btn-primary" type="submit">Filtrar</button></div>
      </form>

      <div className="panel mt-5 p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[860px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="p-3">Fecha</th><th className="p-3">Acción</th><th className="p-3">Entidad</th>
                <th className="p-3">Actor</th><th className="p-3">Antes → Después</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={5} className="p-4 text-sm text-muted">Sin registros con este filtro. Las operaciones críticas (aprobación de empresas, transiciones de pedidos, emisión/aceptación de cotizaciones, permisos, precios, configuración) aparecen aquí.</td></tr>
              ) : null}
              {rows.map((a) => (
                <tr key={a.id} className="border-t border-line">
                  <td className="p-3 text-xs text-muted whitespace-nowrap">{formatDateTime(a.createdAt)}</td>
                  <td className="p-3 font-bold whitespace-nowrap">{a.action}</td>
                  <td className="p-3 text-xs text-muted">{a.entityType}<div className="num">{a.entityId.slice(0, 8)}…</div></td>
                  <td className="p-3 text-xs">{a.actorName ?? "—"}<div className="text-muted">{a.actorEmail ?? ""}</div></td>
                  <td className="p-3 text-xs text-muted num break-all">{JSON.stringify(a.before) ?? "—"} → {JSON.stringify(a.after) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
