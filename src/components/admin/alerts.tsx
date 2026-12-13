/** Banners de resultado para páginas admin (patrón redirect ?ok= / ?err=). */
export function AdminAlerts({ ok, err }: { ok?: string; err?: string }) {
  if (!ok && !err) return null;
  return (
    <>
      {ok ? <p className="form-ok mb-4">✅ {ok}</p> : null}
      {err ? <p className="form-error mb-4">⚠️ {err}</p> : null}
    </>
  );
}
