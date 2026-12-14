import type { Metadata } from "next";
import { requireSession } from "@/lib/session";
import { formatDateTime } from "@/lib/money";
import { listSettings } from "@/modules/settings/service";
import { deleteSettingAction, upsertSettingAction } from "@/modules/settings/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Configuración" };

const SUGGESTED_KEYS = [
  "catalog.price_visibility", "currency.base", "tax.defaults", "containers.types",
  "order.statuses", "logistics.statuses", "payments.methods", "documents.templates", "catalog.preferences",
];

/** Configuración general sin despliegue (BUSINESS_RULES §13) — settings.manage + auditoría. */
export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/admin/configuracion");
  const settings = await listSettings(ctx);
  const existingKeys = new Set(settings.map((s) => s.key));
  const suggestions = SUGGESTED_KEYS.filter((k) => !existingKeys.has(k));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Configuración</h1>
          <div className="breadcrumb">Parámetros de negocio en JSON — cambiar catalog.price_visibility no requiere despliegue (RN-K05) · todo cambio auditado</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <div className="panel">
        <b className="text-[15px]">Claves definidas ({settings.length})</b>
        <div className="mt-3 grid gap-3">
          {settings.length === 0 ? <p className="text-sm text-muted">Sin claves todavía: crea la primera abajo (p. ej. catalog.price_visibility con valor &quot;APPROVED_ONLY&quot;).</p> : null}
          {settings.map((s) => (
            <div key={s.key} className="border border-line rounded-sm p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="num text-sm">{s.key}</b>
                <span className="text-xs text-muted">actualizada {formatDateTime(s.updatedAt)}</span>
              </div>
              {s.description ? <p className="mt-0.5 text-xs text-muted">{s.description}</p> : null}
              <div className="mt-2 grid gap-2 md:grid-cols-[1fr_auto_auto] max-md:grid-cols-1">
                <form action={upsertSettingAction} className="grid gap-1.5">
                  <input type="hidden" name="key" value={s.key} />
                  <textarea name="value" rows={2} defaultValue={JSON.stringify(s.value, null, 2)} className="num rounded-sm border border-line px-2.5 py-1.5 text-xs" />
                  <button className="btn btn-ghost btn-sm w-fit" type="submit">Guardar (auditado)</button>
                </form>
                <form action={deleteSettingAction} className="self-end">
                  <input type="hidden" name="key" value={s.key} />
                  <button className="btn btn-danger btn-sm" type="submit">Eliminar</button>
                </form>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="panel mt-5">
        <b className="text-[15px]">Nueva clave</b>
        <form action={upsertSettingAction} className="mt-3 grid gap-2">
          <div className="grid gap-2 md:grid-cols-[1fr_2fr] max-md:grid-cols-1">
            <label className="grid gap-1 text-xs text-muted">Clave
              <input name="key" placeholder="catalog.price_visibility" required pattern="[a-z][a-z0-9_.]{2,60}" className="num rounded-sm border border-line px-2.5 py-2 text-sm" />
            </label>
            <label className="grid gap-1 text-xs text-muted">Valor (JSON)
              <input name="value" placeholder={'"APPROVED_ONLY"'} required className="num rounded-sm border border-line px-2.5 py-2 text-sm" />
            </label>
          </div>
          <label className="grid gap-1 text-xs text-muted">Descripción (opcional)
            <input name="description" placeholder="Para qué sirve esta clave" className="rounded-sm border border-line px-2.5 py-2 text-sm" />
          </label>
          <button className="btn btn-primary w-fit" type="submit">Crear clave</button>
        </form>
        {suggestions.length > 0 ? (
          <p className="mt-2 text-xs text-muted">Claves sugeridas por §13 aún no definidas: <span className="num">{suggestions.join(" · ")}</span></p>
        ) : null}
      </div>
    </>
  );
}
