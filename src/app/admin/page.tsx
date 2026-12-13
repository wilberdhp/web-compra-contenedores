import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { getSessionContext } from "@/lib/session";
import { PERMISSIONS, ROLE_PERMISSIONS } from "@/lib/permissions";
import { EmptyState, } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";

export const metadata: Metadata = { title: "Panel administrativo" };

/**
 * Dashboard de la Fase 2: indicadores reales del modelo RBAC (roles, permisos,
 * usuarios y empresas en PostgreSQL). Los KPIs comerciales llegan en la Fase 7.
 */
export default async function AdminDashboard() {
  const ctx = await getSessionContext();
  let counts = { roles: 0, permissions: 0, users: 0, companies: 0, assignments: 0 };
  let dbOk = true;
  try {
    const [roles, permissions, users, companies, assignments] = await Promise.all([
      prisma.role.count(),
      prisma.permission.count(),
      prisma.user.count(),
      prisma.company.count(),
      prisma.userRole.count(),
    ]);
    counts = { roles, permissions, users, companies, assignments };
  } catch (error) {
    console.error("dashboard: consultas RBAC no disponibles", error);
    dbOk = false;
  }

  const kpis: Array<[string, string, string]> = [
    ["🛡️", "Roles definidos", String(dbOk ? counts.roles : Object.keys(ROLE_PERMISSIONS).length)],
    ["🔑", "Permisos en BD", String(dbOk ? counts.permissions : PERMISSIONS.length)],
    ["👥", "Usuarios", String(dbOk ? counts.users : "—")],
    ["🏢", "Empresas", String(dbOk ? counts.companies : "—")],
    ["🔗", "Asignaciones rol-usuario", String(dbOk ? counts.assignments : "—")],
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <div className="breadcrumb">
            {ctx ? `Sesión: ${ctx.user.email} · roles: ${ctx.roles.join(", ") || "sin roles"}` : ""}
          </div>
        </div>
      </div>

      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]">
        {kpis.map(([icon, label, value]) => (
          <div className="kpi" key={label}>
            <div className="lbl">
              <span aria-hidden>{icon}</span> {label}
            </div>
            <b className="num">{value}</b>
          </div>
        ))}
      </div>

      {!dbOk ? (
        <p className="form-error mt-4">
          PostgreSQL no está accesible desde este entorno. Levanta la base de datos con
          <code className="mx-1 rounded bg-white px-1.5 py-0.5">docker compose up -d postgres</code>
          y ejecuta <code className="rounded bg-white px-1.5 py-0.5">bun run db:migrate && bun run db:seed</code>.
        </p>
      ) : null}

      <div className="mt-6">
        <Panel title="Criterios de la Fase 2 (según docs/DEVELOPMENT_ROADMAP.md)">
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Registro e inicio de sesión funcionales sobre PostgreSQL (Better Auth).</li>
            <li>RBAC con wildcard para SUPER_ADMIN y matriz por rol — verificado en tests/permissions.test.ts.</li>
            <li>403 real en servidor: un usuario solo-CUSTOMER que abre /admin no ve el panel.</li>
            <li>Middleware con comprobación barata de cookie; la autorización real vive en el servidor.</li>
            <li>Layouts de las tres áreas con estados vacíos y navegación.</li>
          </ul>
        </Panel>
      </div>

      <div className="mt-6">
        <EmptyState
          icon="🏗️"
          title="Módulos comerciales en construcción"
          text="Productos, clientes, pedidos, cotizaciones, compras, inventario, logística y finanzas se activan en las fases 3–9 según el roadmap."
        />
      </div>
    </>
  );
}
