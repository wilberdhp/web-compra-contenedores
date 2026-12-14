/**
 * Prueba HTTP F9 (criterio: descarga de documento ajeno → 404):
 * 1) sube un doc CUSTOMER asociado a la empresa B (no la del cliente demo),
 * 2) pide ese documento con la cookie del cliente de la empresa A → 404,
 * 3) pide un documento de su propia empresa → 200.
 * bun scripts/test-f9-doc404.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const BASE = "http://localhost:3000";

async function cookieOf(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  return setCookie.map((c) => c.split(";")[0]).join("; ");
}

async function main() {
  const companies = await prisma.company.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, legalName: true } });
  const own = companies[0]!;
  const foreign = companies[1]!;
  console.log(`Empresa propia: ${own.legalName} · ajena: ${foreign.legalName}`);

  const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@andinex.demo" } });
  const ctx = {
    user: { id: admin.id, name: admin.name ?? "", email: admin.email },
    roles: ["SUPER_ADMIN", "ADMIN"], companyId: null, companyName: null, companyStatus: null,
  } as never;

  const { saveUploadedDocument } = await import("../src/modules/documents/service");
  const foreignDoc = await saveUploadedDocument(ctx, {
    file: new File(["contenido de prueba empresa ajena"], "bl-ajeno.txt", { type: "text/plain" }),
    type: "BILL_OF_LADING", name: "BL empresa ajena (prueba F9)",
    accessLevel: "CUSTOMER", companyId: foreign.id,
  });
  const ownDoc = await saveUploadedDocument(ctx, {
    file: new File(["contenido de prueba empresa propia"], "bl-propio.txt", { type: "text/plain" }),
    type: "BILL_OF_LADING", name: "BL empresa propia (prueba F9)",
    accessLevel: "CUSTOMER", companyId: own.id,
  });

  const customerCookie = await cookieOf("cliente@andinex.demo", "Andinex#2026");
  const rForeign = await fetch(`${BASE}/api/documents/${foreignDoc.documentId}/download`, { headers: { cookie: customerCookie } });
  console.log(`✓/✗ documento ajeno: HTTP ${rForeign.status} (esperado 404)`);
  const rOwn = await fetch(`${BASE}/api/documents/${ownDoc.documentId}/download`, { headers: { cookie: customerCookie } });
  const body = await rOwn.text();
  console.log(`✓/✗ documento propio: HTTP ${rOwn.status} (esperado 200, contenido "${body}")`);

  // limpieza
  await prisma.documentVersion.deleteMany({ where: { documentId: { in: [foreignDoc.documentId, ownDoc.documentId] } } });
  await prisma.document.deleteMany({ where: { id: { in: [foreignDoc.documentId, ownDoc.documentId] } } });

  const pass = rForeign.status === 404 && rOwn.status === 200 && body.includes("propia");
  console.log(pass ? "F9 HTTP 404 — PASÓ" : "F9 HTTP 404 — FALLÓ");
  await prisma.$disconnect();
  process.exit(pass ? 0 : 1);
}

main();
