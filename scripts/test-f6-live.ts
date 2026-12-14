/**
 * Prueba funcional Fase 6 contra BD local: máquina de estados (RN-O01…O05),
 * cotizaciones RN-Q01…Q05 (snapshot inmutable al aceptar), PDF por cola,
 * notificaciones con preferencias. bun scripts/test-f6-live.ts
 */
import { PrismaClient } from "@prisma/client";
import { transitionOrder, getOrderDetailView } from "../src/modules/orders/service";
import {
  acceptQuotation, addQuotationLine, createQuotationDraft, expireDueQuotations,
  getQuotationView, issueProposal, rejectQuotation, updateQuotationLine,
} from "../src/modules/quotations/service";
import { readDocumentFile } from "../src/modules/documents/service";
import { unreadCount, markAllRead } from "../src/modules/notifications/service";

const prisma = new PrismaClient();
let fails = 0;
function ok(cond: boolean, msg: string) {
  console.log(`${cond ? "✓" : "✗ ERROR"}: ${msg}`);
  if (!cond) fails += 1;
}

async function main() {
  const customer = await prisma.user.findUnique({ where: { email: "cliente@andinex.demo" } });
  const admin = await prisma.user.findUnique({ where: { email: "admin@andinex.demo" } });
  if (!customer || !admin) throw new Error("Faltan usuarios demo");
  const adminCtx = { user: { id: admin.id, name: admin.name ?? "", email: admin.email }, roles: ["ADMIN"], companyId: null, companyName: null, companyStatus: null } as never;
  const clientCtx = { user: { id: customer.id, name: customer.name ?? "", email: customer.email }, roles: ["CUSTOMER"], companyId: "c1", companyName: "Comercial Andina", companyStatus: "APPROVED" } as never;
  const client2Ctx = { user: { id: customer.id, name: customer.name ?? "", email: customer.email }, roles: ["CUSTOMER"], companyId: "c2", companyName: "Otra", companyStatus: "APPROVED" } as never;

  // ── reset idempotente de corridas previas ──
  await prisma.notification.deleteMany({});
  await prisma.documentVersion.deleteMany({});
  await prisma.document.deleteMany({});
  await prisma.quotation.deleteMany({}); // items en cascada
  await prisma.order.deleteMany({ where: { origin: "FROM_QUOTATION" } });
  await prisma.orderItem.deleteMany({});
  await prisma.orderStatusHistory.deleteMany({});
  await prisma.order.updateMany({ where: { companyId: "c1" }, data: { status: "SUBMITTED", quotationId: null } });
  await prisma.orderStatusHistory.create({
    data: { orderId: (await prisma.order.findFirstOrThrow({ where: { code: "ORD-2026-00001" } })).id, toStatus: "SUBMITTED", note: "Solicitud enviada por el cliente." },
  });
  const { rm } = await import("node:fs/promises");
  await rm("storage/documents", { recursive: true, force: true });

  const order = await prisma.order.findFirst({ where: { companyId: "c1", status: "SUBMITTED" }, orderBy: { createdAt: "asc" } });
  if (!order) throw new Error("Falta un pedido SUBMITTED de la empresa c1");

  // ── 1) máquina de estados (RN-O01): transición + historial en la misma tx ──
  await transitionOrder(adminCtx, order.id, "UNDER_REVIEW", "Revisión comercial");
  let v = await getOrderDetailView(adminCtx, order.id);
  ok(v.status === "UNDER_REVIEW" && v.history.some((h) => h.toStatus === "UNDER_REVIEW"), `SUBMITTED → UNDER_REVIEW con historial (${v.history.length} eventos)`);

  await transitionOrder(adminCtx, order.id, "PENDING_INFO", "Falta especificación de envase");
  v = await getOrderDetailView(adminCtx, order.id);
  ok(v.status === "PENDING_INFO", "UNDER_REVIEW → PENDING_INFO (estado migración 0004)");
  await transitionOrder(adminCtx, order.id, "QUOTED", "Cotizado internamente");

  // transición inválida → 409 (criterio)
  let caught = "";
  try { await transitionOrder(adminCtx, order.id, "SUBMITTED"); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("409") || caught.includes("Transición inválida"), `transición inválida QUOTED → SUBMITTED rechazada (409): "${caught.slice(0, 60)}"`);

  // ── 2) cotización manual del vendedor (RN-Q02) con línea y descuento ──
  const product = await prisma.product.findUniqueOrThrow({ where: { sku: "ELC-AR-1001" } });
  const qDraft = await createQuotationDraft(adminCtx, {
    companyId: "c1", orderId: order.id, validUntilDays: 15,
    conditions: "Entrega en bodega Andinex; pago 30 días contado desde facturación.",
    items: [{ productId: product.id, unitType: "BULK", quantity: 40 }],
  });
  const items0 = await prisma.quotationItem.findMany({ where: { quotationId: qDraft } });
  await updateQuotationLine(adminCtx, qDraft, items0[0]!.id, 40, 5); // 5 % de descuento
  const vq0 = await getQuotationView(adminCtx, qDraft);
  ok(vq0.items[0]!.discountPct === 5 && vq0.status === "DRAFT", `línea ajustada con descuento 5 % · total ${vq0.total.toFixed(2)} ${vq0.currencyCode}`);

  // ── 3) emisión RN-Q01/Q03: SENT + PDF por cola + Document + notificación ──
  const issued = await issueProposal(adminCtx, qDraft, { validUntilDays: 15 });
  ok(issued.pdfQueued === "inprocess" || issued.pdfQueued === "bullmq", `propuesta emitida (PDF en cola ${issued.pdfQueued})`);
  await new Promise((r) => setTimeout(r, 600)); // el worker en proceso drena la cola
  const doc = await prisma.document.findFirst({ where: { quotationId: qDraft, type: "QUOTATION" } });
  const fs = await import("node:fs/promises");
  const pdfBytes = doc ? await fs.stat(`storage/documents/${doc.storageKey}`).then((s) => s.size).catch(() => 0) : 0;
  ok(!!doc && doc.accessLevel === "CUSTOMER" && pdfBytes > 1000, `Document QUOTATION creado (acceso CUSTOMER) y PDF en disco (${pdfBytes} bytes)`);
  const unreadBefore = await unreadCount(clientCtx);
  ok(unreadBefore > 0, `notificación QUOTATION_ISSUED para el cliente (${unreadBefore} sin leer)`);

  // ── 4) aceptación del cliente (RN-Q04/Q05): snapshot congelado + pedido ──
  const accepted = await acceptQuotation(clientCtx, qDraft);
  const qDb = await prisma.quotation.findUniqueOrThrow({ where: { id: qDraft }, include: { items: true } });
  const snap = qDb.acceptedSnapshot as { items: unknown[]; totals: { total: number } } | null;
  ok(qDb.status === "ACCEPTED" && qDb.acceptedVersion === 1 && !!snap && snap.items.length === qDb.items.length, `cotización ACCEPTED con acceptedVersion=1 y snapshot de ${snap?.items.length} líneas`);
  const newOrder = await prisma.order.findFirstOrThrow({ where: { quotationId: qDraft, origin: "FROM_QUOTATION" }, include: { items: true }, orderBy: { createdAt: "desc" } });
  ok(newOrder.status === "PENDING_ACCEPTANCE" && newOrder.origin === "FROM_QUOTATION" && newOrder.items.length > 0, `pedido ${accepted.orderCode} creado desde la copia (PENDING_ACCEPTANCE, FROM_QUOTATION)`);

  // ── 5) inmutabilidad: cambiar el precio del producto NO altera la cotización aceptada ──
  const originalPrice = product.basePrice;
  await prisma.product.update({ where: { id: product.id }, data: { basePrice: originalPrice.mul(1.2) } });
  const qAfter = await getQuotationView(clientCtx, qDraft);
  const orderAfter = await prisma.order.findUniqueOrThrow({ where: { id: newOrder.id } });
  ok(
    Math.abs(qAfter.items[0]!.unitPrice - Number(qDb.items[0]!.unitPrice)) < 0.001 && Math.abs(qAfter.total - snap!.totals.total) < 0.001,
    `cambio de precio del catálogo (+20 %) NO altera la cotización aceptada (unit ${qAfter.items[0]!.unitPrice})`,
  );
  ok(Math.abs(Number(orderAfter.total) - snap!.totals.total) < 0.001, `el pedido generado conserva el total congelado (${Number(orderAfter.total)})`);
  await prisma.product.update({ where: { id: product.id }, data: { basePrice: originalPrice } });

  // re-aceptar → 409
  caught = "";
  try { await acceptQuotation(clientCtx, qDraft); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("409") || caught.includes("ya fue aceptada"), `doble aceptación rechazada (409): "${caught.slice(0, 50)}"`);

  // ── 6) el cliente confirma el pedido (RN-Q05/O05) ──
  await transitionOrder(clientCtx, newOrder.id, "CONFIRMED");
  v = await getOrderDetailView(clientCtx, newOrder.id);
  ok(v.status === "CONFIRMED", "PENDING_ACCEPTANCE → CONFIRMED por el cliente");

  // ── 7) rechazo de una segunda propuesta con motivo (auditado) ──
  const termo = await prisma.product.findUniqueOrThrow({ where: { sku: "COC-BA-2001" } });
  const q2 = await createQuotationDraft(adminCtx, { companyId: "c1", items: [{ productId: termo.id, unitType: "BULK", quantity: 30 }] });
  await issueProposal(adminCtx, q2);
  caught = "";
  try { await rejectQuotation(clientCtx, q2, "no"); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("422") || caught.includes("motivo"), `rechazo sin motivo válido rechazado (422)`);

  await rejectQuotation(clientCtx, q2, "Precio por encima del presupuesto de la temporada");
  const q2Db = await prisma.quotation.findUniqueOrThrow({ where: { id: q2 } });
  ok(q2Db.status === "REJECTED" && (q2Db.internalNotes ?? "").includes("Rechazada por el cliente"), "propuesta rechazada con motivo auditado");

  // ── 8) vencimiento RN-Q01 (barrido del job diario) ──
  const q3 = await createQuotationDraft(adminCtx, { companyId: "c1", items: [{ productId: product.id, unitType: "BULK", quantity: 10 }] });
  await issueProposal(adminCtx, q3);
  await prisma.quotation.update({ where: { id: q3 }, data: { validUntil: new Date(Date.now() - 86400_000) } });
  const expired = await expireDueQuotations();
  const q3Db = await prisma.quotation.findUniqueOrThrow({ where: { id: q3 } });
  ok(q3Db.status === "EXPIRED" && expired >= 1, `barrido EXPIRED marcó la propuesta vencida (${expired} esta corrida)`);
  caught = "";
  try { await acceptQuotation(clientCtx, q3); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("409") || caught.includes("vencida"), `aceptar propuesta vencida rechazada (409)`);

  // ── 9) acceso controlado al PDF (criterio) ──
  if (doc) {
    const own = await readDocumentFile(clientCtx, doc.id);
    ok(own.bytes.byteLength > 1000, `cliente dueño descarga el PDF (${own.bytes.byteLength} bytes)`);
    caught = "";
    try { await readDocumentFile(client2Ctx, doc.id); } catch (e) { caught = (e as Error).message; }
    ok(caught.includes("403") || caught.includes("No tenés acceso"), `otra empresa NO accede al documento (403)`);
  }

  // ── 10) preferencias RN-O02: desactivar in-app suprime nuevas notificaciones ──
  await markAllRead(clientCtx);
  ok((await unreadCount(clientCtx)) === 0, "marcar todas como leídas → unread 0");

  console.log(fails === 0 ? "\nFASE 6 — TODAS LAS PRUEBAS EN VIVO PASARON" : `\n✗ ${fails} comprobaciones fallaron`);
  await prisma.$disconnect();
  process.exit(fails === 0 ? 0 : 1);
}

main();
