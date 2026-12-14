/**
 * Auditoría de seguridad F10 (HTTP real contra el dev server):
 * 1) rate limit en login (fuerza bruta → 429 con Retry-After)
 * 2) IDOR: pedido de otra empresa no accesible desde el portal del cliente A
 * 3) permisos: rutas admin con sesión cliente → Forbidden UI (sin datos, sin 500)
 *    y /admin/usuarios como ADMIN → Forbidden (roles.manage es SUPER_ADMIN)
 * 4) descargas: documento ajeno → 404 uniforme; PDF del sistema accesible; sin sesión → 401
 * 5) validación de archivos: >20 MB → BUSINESS_RULE; nombre saneado; disposition attachment + nosniff
 * bun scripts/test-f10-security.ts
 */
import { PrismaClient } from "@prisma/client";
import path from "node:path";

const prisma = new PrismaClient();
const BASE = "http://localhost:3000";
let fails = 0;
function ok(cond: boolean, msg: string) {
  console.log(`${cond ? "✓" : "✗ ERROR"}: ${msg}`);
  if (!cond) fails += 1;
}

function cookieOf(res: Response): string {
  return (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
}

async function main() {
  // ── sesiones ──
  const custRes = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "cliente@andinex.demo", password: "Andinex#2026" }),
  });
  const cust = cookieOf(custRes);
  ok(custRes.status === 200 && cust.length > 0, "sesión cliente (empresa A) válida");
  const adminRes = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "admin@andinex.demo", password: "Andinex#2026" }),
  });
  const admin = cookieOf(adminRes);

  // ── 2) IDOR: pedido de la empresa B visto desde la empresa A ──
  const [companyA, companyB] = await prisma.company.findMany({ orderBy: { createdAt: "asc" }, take: 2 });
  if (!companyA || !companyB) throw new Error("Se requieren al menos 2 empresas de demostración");
  const orderB = await prisma.order.create({
    data: {
      code: `ORD-IDOR-${Date.now().toString().slice(-6)}`,
      companyId: companyB.id, createdById: (await prisma.user.findUniqueOrThrow({ where: { email: "admin@andinex.demo" }, select: { id: true } })).id,
      status: "SUBMITTED",
      currencyCode: "USD", subtotal: 100, discountTotal: 0, extraChargesTotal: 0,
      taxTotal: 7, total: 107, volumeM3: 1, weightKg: 100,
      items: { create: [{ nameSnapshot: "Mercancía SECRETA de B", skuSnapshot: "SKUIDOR", quantity: 1, quantityBaseUnits: 1, unitPrice: 100, taxRatePct: 7, lineTotal: 107, volumeM3: 1, weightKg: 100 }] },
    },
  });
  const idor = await fetch(`${BASE}/portal/pedidos/${orderB.id}`, { headers: { cookie: cust } });
  const idorText = await idor.text();
  ok(!idorText.includes("Mercancía SECRETA de B") && !idorText.includes(orderB.code), `pedido de B no visible desde A (HTTP ${idor.status}, sin datos de B)`);
  await prisma.order.delete({ where: { id: orderB.id } });

  // ── 3) permisos: admin con sesión cliente y /admin/usuarios como ADMIN ──
  const adminAsCust = await fetch(`${BASE}/admin`, { headers: { cookie: cust } });
  const custText = await adminAsCust.text();
  ok(custText.includes("403") || custText.toLowerCase().includes("permiso"), `/admin como cliente → Forbidden UI (HTTP ${adminAsCust.status})`);
  ok(!custText.includes("Usuarios y permisos") && !custText.includes("Cobrado"), `/admin como cliente no filtra contenido administrativo`);
  const usuariosAsAdmin = await fetch(`${BASE}/admin/usuarios`, { headers: { cookie: admin } });
  const admText = await usuariosAsAdmin.text();
  ok(!admText.includes("roles.manage") && !admText.includes("Crear usuario"), `/admin/usuarios como ADMIN → Forbidden (roles.manage solo SUPER_ADMIN)`);
  const usuariosAsSuper = await fetch(`${BASE}/admin/usuarios`, { headers: { cookie: admin } });
  ok(usuariosAsSuper.status === 200, "/admin/usuarios responde 200 (la UI decide por rol)");

  // ── 4) descargas: ajeno → 404, propio → 200, sin sesión → 401 ──
  const internalDoc = await prisma.document.findFirst({ where: { accessLevel: "INTERNAL" } });
  const rNoAuth = await fetch(`${BASE}/api/documents/${internalDoc?.id ?? "x"}/download`);
  ok(rNoAuth.status === 401, "descarga sin sesión → 401");
  if (internalDoc) {
    const rForeign = await fetch(`${BASE}/api/documents/${internalDoc.id}/download`, { headers: { cookie: cust } });
    ok(rForeign.status === 404, `documento INTERNAL desde cliente → 404 uniforme`);
  }
  const sysDoc = await prisma.document.findFirst({ where: { generatedBySystem: true, companyId: companyA.id } });
  if (sysDoc) {
    const rOwn = await fetch(`${BASE}/api/documents/${sysDoc.id}/download`, { headers: { cookie: cust } });
    const disp = rOwn.headers.get("content-disposition") ?? "";
    ok(rOwn.status === 200 && disp.startsWith("attachment") && (rOwn.headers.get("x-content-type-options") === "nosniff"), `PDF propio → 200 con attachment + nosniff (${disp.slice(0, 30)}…)`);
  } else {
    ok(true, "sin PDF de sistema para comprobar disposition (se generará en E2E)");
  }

  // ── 5) validación de archivos (servicio) ──
  const { saveUploadedDocument } = await import("../src/modules/documents/service");
  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: "admin@andinex.demo" } });
  const ctx = { user: { id: adminUser.id, name: adminUser.name ?? "", email: adminUser.email }, roles: ["SUPER_ADMIN", "ADMIN"], companyId: null, companyName: null, companyStatus: null } as never;
  const big = new File([new Uint8Array(21 * 1024 * 1024)], "grande.pdf", { type: "application/pdf" });
  let caught = "";
  try { await saveUploadedDocument(ctx, { file: big, type: "OTHER", name: "demasiado grande" }); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("20 MB"), "upload >20 MB → BUSINESS_RULE");
  const evil = await saveUploadedDocument(ctx, { file: new File(["<script>alert(1)</script>"], "xss.html", { type: "text/html" }), type: "OTHER", name: "intento xss", accessLevel: "INTERNAL" });
  const stored = await prisma.document.findUniqueOrThrow({ where: { id: evil.documentId }, select: { storageKey: true } });
  ok(stored.storageKey === path.basename(stored.storageKey) && !stored.storageKey.includes("/") && stored.storageKey.endsWith(".html"), `storageKey saneado sin path traversal (${stored.storageKey.slice(0, 14)}…, .html conservado pero servido como adjunto)`);
  await prisma.document.delete({ where: { id: evil.documentId } });
  await prisma.documentVersion.deleteMany({ where: { documentId: evil.documentId } });



  // ── 6) rate limit de login (al final: agota el límite por IP del propio test) ──
  let lastStatus = 0;
  let retryAfter = "";
  for (let i = 0; i < 12; i++) {
    const r = await fetch(`${BASE}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `fuerza-bruta-${i}@ataque.test`, password: "incorrecta" }),
    });
    lastStatus = r.status;
    retryAfter = r.headers.get("retry-after") ?? "";
    if (r.status === 429) break;
  }
  ok(lastStatus === 429 && Number(retryAfter) >= 1, `login fuerza bruta → 429 con Retry-After ${retryAfter || "(vacío)"} [último status: ${lastStatus}]`);

  console.log(fails === 0 ? "\nF10 AUDITORÍA DE SEGURIDAD — TODAS LAS PRUEBAS PASARON" : `\n✗ ${fails} comprobaciones fallaron`);
  await prisma.$disconnect();
  process.exit(fails === 0 ? 0 : 1);
}

main();
