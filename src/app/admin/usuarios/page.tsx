import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { AppError } from "@/lib/errors";
import { formatDate } from "@/lib/money";
import { listUsersAdmin, rolePermissionMatrix } from "@/modules/users/service";
import { assignRoleAction, revokeRoleAction, setUserActiveAction } from "@/modules/users/actions";
import { AdminAlerts } from "@/components/admin/alerts";

export const metadata: Metadata = { title: "Usuarios y permisos" };

const ROLE_BADGE: Record<string, string> = {
  SUPER_ADMIN: "badge-danger", ADMIN: "badge-warn", SALES: "badge-ok", CUSTOMER: "badge-neutral",
  WAREHOUSE: "badge-neutral", LOGISTICS: "badge-neutral", ACCOUNTING: "badge-neutral",
};

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  const ctx = await requireSession("/admin/usuarios");
  if (ctx.companyId !== null) throw new AppError("FORBIDDEN", "Solo el equipo interno gestiona usuarios.");
  const [users, companies, matrix, canManageRoles] = await Promise.all([
    listUsersAdmin(ctx),
    prisma.company.findMany({ select: { id: true, tradeName: true, legalName: true }, orderBy: { tradeName: "asc" } }),
    Promise.resolve(rolePermissionMatrix()),
    Promise.resolve(can(ctx.roles, "roles.manage")),
  ]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Usuarios y permisos</h1>
          <div className="breadcrumb">Gestión con permisos verificados en servidor — cada cambio queda auditado (RN-U03)</div>
        </div>
      </div>
      <AdminAlerts ok={sp.ok} err={sp.err} />

      <div className="panel">
        <b className="text-[15px]">Usuarios ({users.length})</b>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm min-w-[860px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="pb-2">Usuario</th><th className="pb-2">Roles</th><th className="pb-2">Estado</th><th className="pb-2">Alta</th><th className="pb-2">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-line align-top">
                  <td className="py-2"><b>{u.name ?? "—"}</b><div className="text-xs text-muted">{u.email}</div></td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {u.roles.length === 0 ? <span className="text-xs text-muted">sin roles</span> : null}
                      {u.roles.map((r) => (
                        <span key={`${u.id}:${r.roleId}:${r.companyId ?? ""}`} className={`badge ${ROLE_BADGE[r.roleName] ?? "badge-neutral"}`}>
                          {r.roleName}{r.companyName ? ` · ${r.companyName}` : ""}
                          {canManageRoles ? (
                            <form action={revokeRoleAction} className="ml-1 inline">
                              <input type="hidden" name="userId" value={u.id} />
                              <input type="hidden" name="roleId" value={r.roleId} />
                              <input type="hidden" name="companyId" value={r.companyId ?? ""} />
                              <button className="ml-0.5 font-bold" type="submit" title="Revocar rol (auditado)">✕</button>
                            </form>
                          ) : null}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>{u.isActive ? <span className="badge badge-ok">activo</span> : <span className="badge badge-danger">inactivo</span>}</td>
                  <td className="text-xs text-muted">{formatDate(u.createdAt)}</td>
                  <td>
                    <div className="grid gap-1.5">
                      <form action={setUserActiveAction} className="flex items-center gap-1.5">
                        <input type="hidden" name="userId" value={u.id} />
                        <input type="hidden" name="isActive" value={u.isActive ? "off" : "on"} />
                        <button className={`btn btn-sm ${u.isActive ? "btn-danger" : "btn-primary"}`} type="submit">
                          {u.isActive ? "Desactivar" : "Activar"}
                        </button>
                      </form>
                      {canManageRoles ? (
                        <form action={assignRoleAction} className="flex flex-wrap items-center gap-1">
                          <input type="hidden" name="userId" value={u.id} />
                          <select name="roleName" className="rounded-sm border border-line px-1.5 py-1 text-xs" aria-label="Rol">
                            {["SUPER_ADMIN", "ADMIN", "SALES", "WAREHOUSE", "LOGISTICS", "ACCOUNTING", "CUSTOMER"].map((r) => <option key={r} value={r}>{r}</option>)}
                          </select>
                          <select name="companyId" className="max-w-[150px] rounded-sm border border-line px-1.5 py-1 text-xs" aria-label="Empresa (solo CUSTOMER)">
                            <option value="">— sin empresa</option>
                            {companies.map((c) => <option key={c.id} value={c.id}>{c.tradeName ?? c.legalName}</option>)}
                          </select>
                          <button className="btn btn-ghost btn-sm" type="submit">Asignar</button>
                        </form>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">Guardas en servidor: nadie desactiva su propia cuenta ni se quita su último rol administrativo; CUSTOMER exige empresa.</p>
      </div>

      <div className="panel mt-5">
        <b className="text-[15px]">Matriz rol → permisos (RN-U01)</b>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="pb-2">Rol</th><th className="pb-2">Permisos ({matrix[0]?.permissions.length ?? 0} en el primero)</th>
              </tr>
            </thead>
            <tbody>
              {matrix.map((m) => (
                <tr key={m.role} className="border-t border-line align-top">
                  <td className="py-2 font-bold whitespace-nowrap">{m.role}</td>
                  <td className="py-2 text-xs text-muted">{m.permissions.join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">La matriz es estática (permissions.ts) y SUPER_ADMIN usa comodín; la edición de la matriz por rol llega con la Fase de seguridad avanzada.</p>
      </div>
    </>
  );
}
