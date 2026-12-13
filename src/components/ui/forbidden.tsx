export function Forbidden({ message }: { message?: string }) {
  return (
    <div className="mx-auto max-w-lg px-6 py-16 text-center">
      <div className="text-5xl" aria-hidden>🛡️</div>
      <h1 className="mt-4 text-2xl font-bold">403 — Acceso denegado</h1>
      <p className="mt-2 text-muted">
        {message ?? "Tu cuenta no tiene permisos para acceder a esta área. Si crees que es un error, contacta al administrador."}
      </p>
      <p className="mt-4 text-xs text-muted">
        La autorización se aplica en el servidor con RBAC (docs/BUSINESS_RULES.md §11); ocultar el enlace no concede acceso.
      </p>
    </div>
  );
}
