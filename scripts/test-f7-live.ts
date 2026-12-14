/**
 * Prueba funcional Fase 7: panel administrativo núcleo.
 * - Cada acción verifica permiso EN SERVIDOR (403 sin rol).
 * - Auditoría registra actor/antes/después (RN-U03).
 * - Guardas de usuarios/roles y Settings JSON.
 * bun scripts/test-f7-live.ts
 */
import { PrismaClient } from "@prisma/client";
import { transitionOrder, getOrderDetailView } from "../src/modules/orders/service";
import { assignRole, listUsersAdmin, revokeRole, setUserActive } from "../src/modules/users/service";
import { getSettingValue, listSettings, upsertSetting } from "../src/modules/settings/service";
import { listAudit } from "../src/modules/audit/service";

const prisma = new PrismaClient();
let fails = 0;
function ok(cond: boolean, msg: string) {
  console.log(`${cond ? "✓" : "✗ ERROR"}: ${msg}`);
  if (!cond) fails += 1;
}

async function ctxOf(email: string, roles: string[], companyId: string | null) {
  const u = await prisma.user.findUnique({ where: { email } });
  if (!u) throw new Error(`Falta usuario ${email}`);
  return {
    user: { id: u.id, name: u.name ?? "", email: u.email },
    roles, companyId, companyName: null, companyStatus: null,
  } as never;
}

async function main() {
  const adminCtx = await ctxOf("admin@andinex.demo", ["SUPER_ADMIN", "ADMIN"], null);
  const customerCtx = await ctxOf("cliente@andinex.demo", ["CUSTOMER"], "c1");

  // usuario fresco SIN roles → todas las acciones administrativas → 403 (idempotente)
  await prisma.user.deleteMany({ where: { email: "auditor-f7@andinex.demo" } });
  let auditor = await prisma.user.findUnique({ where: { email: "auditor-f7@andinex.demo" } });
  if (!auditor) {
    auditor = await prisma.user.create({
      data: { email: "auditor-f7@andinex.demo", name: "Auditor F7", isActive: true },
    });
  }
  const noRolesCtx = { user: { id: auditor.id, name: auditor.name ?? "", email: auditor.email }, roles: [], companyId: null, companyName: null, companyStatus: null } as never;

  // ── 1) permisos verificados en servidor (criterio) ──
  for (const [fn, label] of [
    [() => setUserActive(noRolesCtx, auditor!.id, false), "users.manage"],
    [() => assignRole(noRolesCtx, auditor!.id, "SALES", null), "roles.manage"],
    [() => upsertSetting(noRolesCtx, "currency.base", "USD"), "settings.manage"],
    [() => listAudit(noRolesCtx), "audit.read"],
    [() => setUserActive(customerCtx, auditor!.id, false), "usuario empresa → users.manage"],
    [() => listAudit(customerCtx), "usuario empresa → audit.read"],
    [() => upsertSetting(customerCtx, "x.y", 1), "usuario empresa → settings.manage"],
  ] as Array<[() => Promise<unknown>, string]>) {
    let caught = "";
    try { await fn(); } catch (e) { caught = (e as Error).message; }
    ok(caught.includes("FORBIDDEN") || caught.includes("403") || caught.includes("no permite") || caught.includes("Solo el equipo interno"), `permiso ${label} verificado en servidor → ${caught.slice(0, 48)}`);
  }

  // ── 2) gestión de usuarios con guardas + auditoría ──
  await setUserActive(adminCtx, auditor.id, false);
  await setUserActive(adminCtx, auditor.id, true);
  let auditRows = await listAudit(adminCtx, { actionContains: "users.active_change" });
  const last = auditRows[0];
  ok(auditRows.length >= 2 && !!last && last.actorEmail === "admin@andinex.demo"
    && (last.before as { isActive?: boolean }).isActive === false && (last.after as { isActive?: boolean }).isActive === true,
    "activar/desactivar usuario auditado con antes/después (actor admin)");

  let caught = "";
  try { await setUserActive(adminCtx, (adminCtx as unknown as { user: { id: string } }).user.id, false); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("BUSINESS_RULE") || caught.includes("propia cuenta"), "guarda: admin no desactiva su propia cuenta");

  caught = "";
  try { await assignRole(adminCtx, auditor.id, "CUSTOMER", null); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("BUSINESS_RULE") || caught.includes("acotado a una empresa"), "guarda: CUSTOMER exige empresa");

  await assignRole(adminCtx, auditor.id, "CUSTOMER", "c1");
  caught = "";
  try { await assignRole(adminCtx, auditor.id, "CUSTOMER", "c1"); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("CONFLICT") || caught.includes("ya tiene"), "guarda: asignación duplicada → CONFLICT");
  const users = await listUsersAdmin(adminCtx);
  const auditorView = users.find((u) => u.email === auditor!.email);
  ok(!!auditorView && auditorView.roles.some((r) => r.roleName === "CUSTOMER" && r.companyName !== null), "lista de usuarios muestra rol CUSTOMER con empresa");
  const assign = auditorView!.roles.find((r) => r.roleName === "CUSTOMER");
  await revokeRole(adminCtx, auditor.id, assign!.roleId, assign!.companyId);
  auditRows = await listAudit(adminCtx, { actionContains: "roles.revoked" });
  ok(auditRows.length >= 1 && (auditRows[0]!.before as { role?: string }).role === "CUSTOMER", "revocación de rol auditada con antes (rol CUSTOMER)");

  // ── 3) transición de pedido auditada (antes/después, actor) ──
  const order = await prisma.order.findFirst({ where: { code: "ORD-2026-00001" } });
  if (!order) throw new Error("Falta ORD-2026-00001");
  const beforeStatus = (await getOrderDetailView(adminCtx, order.id)).status;
  if (beforeStatus === "QUOTED") {
    await transitionOrder(adminCtx, order.id, "PENDING_ACCEPTANCE", "Propuesta enviada al cliente");
  } else {
    await transitionOrder(adminCtx, order.id, "CANCELLED", "Prueba de auditoría F7 (cancelación administrativa)");
  }
  const rows = await listAudit(adminCtx, { actionContains: "orders.status_change", take: 3 });
  const top = rows[0]!;
  ok(top.action === "orders.status_change" && top.actorEmail === "admin@andinex.demo" && top.before !== null && top.after !== null,
    `orders.status_change auditado: ${JSON.stringify(top.before)} → ${JSON.stringify(top.after)} por ${top.actorEmail}`);

  // ── 4) Settings JSON con auditoría (RN-U03/§13) ──
  await upsertSetting(adminCtx, "catalog.price_visibility", "APPROVED_ONLY");
  const vis = await getSettingValue<string>("catalog.price_visibility", "PUBLIC");
  ok(vis === "APPROVED_ONLY", `getSettingValue devuelve la clave auditada (${vis})`);
  await upsertSetting(adminCtx, "tax.defaults", { iva: 19, incluido: false });
  caught = "";
  try { await upsertSetting(adminCtx, "Clave Inválida!", true); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("BUSINESS_RULE") || caught.includes("Clave inválida"), "clave de setting inválida rechazada");
  const settings = await listSettings(adminCtx);
  ok(settings.some((s) => s.key === "catalog.price_visibility") && settings.some((s) => s.key === "tax.defaults"),
    `listSettings muestra ${settings.length} clave(s) con descripciones`);

  const settingsAudit = await listAudit(adminCtx, { actionContains: "settings." });
  ok(settingsAudit.length >= 2 && settingsAudit.every((r) => r.actorEmail === "admin@andinex.demo"), "cambios de configuración auditados (actor correcto)");

  // ── 5) filtros de auditoría ──
  const byEntity = await listAudit(adminCtx, { entityType: "order", take: 5 });
  ok(byEntity.length > 0 && byEntity.every((r) => r.entityType === "order"), "filtro por entityType funciona");

  console.log(fails === 0 ? "\nFASE 7 — TODAS LAS PRUEBAS EN VIVO PASARON" : `\n✗ ${fails} comprobaciones fallaron`);
  await prisma.$disconnect();
  process.exit(fails === 0 ? 0 : 1);
}

main();
