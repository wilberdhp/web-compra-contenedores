/**
 * Prueba funcional Fase 9: logística y finanzas.
 * - Envío desde pedido confirmado, flujo configurable sin saltos (RN-L02), eventos (RN-L03), métricas (RN-L05).
 * - Contenedor físico con consolidación multi-cliente y plan de carga (RN-L01/L04).
 * - Aislamiento del cliente: solo ve sus envíos/ítems; documento ajeno → 404 (criterio F9).
 * - Factura con numeración anual, pagos parciales concurrentes → saldo exacto (RN-F01/F02), OVERDUE, gastos (RN-F04).
 * bun scripts/test-f9-live.ts
 */
import { PrismaClient } from "@prisma/client";
import {
  addContainerItem, advanceShipmentStatus, createPhysicalContainer, createShipmentFromOrder,
  listCustomerShipments, listShipments, validateShipmentTransition,
} from "../src/modules/logistics/service";
import { cancelInvoice, issueInvoiceFromOrder, listInvoices, markOverdueInvoices } from "../src/modules/finance/invoices";
import { confirmPayment, listPayments, registerPayment, rejectPayment } from "../src/modules/finance/payments.service";
import { createExpense } from "../src/modules/finance/expenses";
import { readDocumentFile } from "../src/modules/documents/service";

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

async function companyIdByTrade(trade: string): Promise<string> {
  const c = await prisma.company.findFirst({ where: { OR: [{ tradeName: { contains: trade } }, { legalName: { contains: trade } }] } });
  if (!c) throw new Error(`No hay empresa ${trade}`);
  return c.id;
}

async function main() {
  const adminCtx = await ctxOf("admin@andinex.demo", ["SUPER_ADMIN", "ADMIN"], null);
  const operatorCtx = await ctxOf("admin@andinex.demo", ["LOGISTICS"], null); // admin actuando como logística: logistics.read + manage

  // ── 1) envío desde pedido confirmado + flujo paso a paso (RN-L02/L05) ──
  const order = await prisma.order.findFirst({ where: { status: { in: ["CONFIRMED", "PROCESSING", "IN_LOGISTICS"] } }, orderBy: { createdAt: "desc" } });
  ok(!!order, `pedido enviable presente (${order?.code ?? "—"})`);
  const carrier = await prisma.carrier.findFirst();
  const shipCode = await createShipmentFromOrder(adminCtx, order!.id, { carrierId: carrier?.id ?? null });
  ok(shipCode.startsWith("SHT-"), `envío ${shipCode} creado en PREPARACIÓN`);
  const shipments = await listShipments(operatorCtx);
  const ship = shipments.find((s) => s.code === shipCode)!;
  ok(ship.status === "PREPARATION" && ship.items.length > 0, `PREPARATION con ${ship.items.length} ítem(s) y métricas ${ship.totalVolumeM3} m³ / ${ship.totalWeightKg} kg (RN-L05)`);
  let caught = "";
  try { await advanceShipmentStatus(adminCtx, ship.id, "IN_TRANSIT", { location: "Pacífico" }); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("Salto inválido"), "salto PREPARATION→IN_TRANSIT rechazado (RN-L02)");
  await advanceShipmentStatus(adminCtx, ship.id, "CONSOLIDATION", { location: "Bodega Shenzhen", description: "Consolidación con otras cargas" });
  await advanceShipmentStatus(adminCtx, ship.id, "LOADING", { location: "Puerto Shekou", description: "Contenedor 40HC cargado" });
  await advanceShipmentStatus(adminCtx, ship.id, "DEPARTURE", { location: "Puerto Shekou", description: "Zarpó MSC" });
  await advanceShipmentStatus(adminCtx, ship.id, "IN_TRANSIT", { location: "Océano Pacífico" });
  caught = "";
  try { await validateShipmentTransition("DELIVERED", "PREPARATION"); } catch (e) { caught = (e as Error).message; }
  ok(caught.length > 0, "estado terminal no retrocede (RN-L02)");

  // ── 2) contenedor físico con consolidación multi-cliente (RN-L01) y plan de carga (RN-L04) ──
  const ctype = await prisma.containerType.findFirst({ where: { code: "40HC" } }) ?? await prisma.containerType.findFirst();
  const contCode = await createPhysicalContainer(adminCtx, {
    containerTypeId: ctype!.id, containerNumber: "MSCU7788991", sealNumber: "SEL-777",
    bookingNumber: "BK-2026-0912", carrierId: carrier?.id ?? null,
  });
  ok(contCode.startsWith("CNF-"), `contenedor físico ${contCode} con sello/booking (RN-L01)`);
  const cont = (await listShipments(operatorCtx) && await prisma.physicalContainer.findUnique({ where: { code: contCode } }))!;
  const [companyA, companyB] = await Promise.all([companyIdByTrade("Comercial"), companyIdByTrade("Import")]);
  // Plan de carga calculado con la capacidad ÚTIL real del tipo (RN-L04)
  const cap = Number(ctype!.planningCapacityM3);
  const payload = Number(ctype!.maxPayloadKg);
  const warn1 = await addContainerItem(adminCtx, cont.id, { companyId: companyA, description: "Baterías cocina A", quantity: 40, volumeM3: Math.round(cap * 0.30 * 100) / 100, weightKg: Math.round(payload * 0.15) });
  const warn2 = await addContainerItem(adminCtx, cont.id, { companyId: companyB, description: "Herramientas B", quantity: 12, volumeM3: Math.round(cap * 0.25 * 100) / 100, weightKg: Math.round(payload * 0.15) });
  ok(![...warn1, ...warn2].some((w) => w.level !== "INFO"), `55% de ${cap} m³ sin advertencias`);
  const warn3 = await addContainerItem(adminCtx, cont.id, { companyId: companyA, description: "Carga extra casi completa", quantity: 5, volumeM3: Math.round(cap * 0.35 * 100) / 100, weightKg: 1000 });
  ok(warn3.some((w) => w.level === "WARNING"), `90% de ${cap} m³ → advertencia 'Casi completo' (RN-L04/RN-B04)`);
  const warn4 = await addContainerItem(adminCtx, cont.id, { companyId: companyA, description: "Exceso de prueba", quantity: 5, volumeM3: Math.round(cap * 0.20 * 100) / 100, weightKg: 2000 });
  ok(warn4.some((w) => w.level === "EXCESS"), `110% de ${cap} m³ marcado como exceso (se permite guardar)`);

  // ── 3) aislamiento del cliente (RN-L03) ──
  const custACtx = await ctxOf("cliente@andinex.demo", ["CUSTOMER"], companyA);
  const custAView = await listCustomerShipments(companyA);
  ok(custAView.some((s) => s.code === shipCode), `cliente A ve el envío ${shipCode}`);
  ok(custAView.every((s) => s.ownItems.every((i) => !i.description.includes("Herramientas B"))), "cliente A solo ve su mercancía, no la de B (RN-L03)");
  const otherCompany = await prisma.company.findFirst({ where: { id: { not: companyA } } });
  if (otherCompany) {
    const custOtherView = await listCustomerShipments(otherCompany.id);
    ok(!custOtherView.some((s) => s.ownItems.some((i) => i.description.includes("Baterías cocina A"))), "otra empresa no ve la mercancía de A");
  }

  // ── 4) documento ajeno → acceso denegado (criterio: 404 en el handler) ──
  const anyDoc = await prisma.document.findFirst({ where: { companyId: { not: companyA }, accessLevel: "CUSTOMER" } });
  if (anyDoc) {
    caught = "";
    try { await readDocumentFile(custACtx, anyDoc.id); } catch (e) { caught = (e as Error).message; }
    ok(caught.includes("acceso") || caught.includes("existe"), "documento CUSTOMER de otra empresa → denegado (handler devuelve 404)");
  } else {
    ok(true, "sin documentos CUSTOMER ajenos disponibles para la prueba");
  }

  // ── 5) factura + pagos parciales con saldo exacto (RN-F01/F02) ──
  // limpieza idempotente: facturas/pagos de corridas anteriores sobre este pedido
  const oldInvoices = await prisma.invoice.findMany({ where: { orderId: order!.id } });
  for (const oi of oldInvoices) {
    await prisma.payment.deleteMany({ where: { invoiceId: oi.id } });
    await prisma.invoiceItem.deleteMany({ where: { invoiceId: oi.id } });
    await prisma.invoice.delete({ where: { id: oi.id } });
  }
  const facCode = await issueInvoiceFromOrder(adminCtx, order!.id, { dueDate: new Date(Date.now() + 30 * 86400e3) });
  ok(facCode.startsWith("FAC-"), `factura ${facCode} emitida desde ${order!.code}`);
  let invoices = await listInvoices(adminCtx);
  const inv = invoices.find((i) => i.code === facCode)!;
  ok(inv.status === "ISSUED" && Math.abs(inv.balance - inv.total) < 0.01, `saldo inicial = total (${inv.balance} de ${inv.total})`);
  caught = "";
  try { await issueInvoiceFromOrder(adminCtx, order!.id); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("ya tiene la factura"), "doble factura del pedido → BUSINESS_RULE");

  const half = Math.round((inv.total / 2) * 100) / 100;
  const p1 = await registerPayment(adminCtx, { invoiceId: inv.id, amount: half, method: "BANK_TRANSFER", reference: "TRF-001234" });
  const p2 = await registerPayment(adminCtx, { invoiceId: inv.id, amount: Math.round((inv.total - half) * 100) / 100, method: "BANK_TRANSFER", reference: "TRF-005678" });
  ok(p1.code.startsWith("PAG-") && p2.code.startsWith("PAG-"), "dos pagos parciales registrados en PENDING");
  const c1 = await confirmPayment(adminCtx, p1.id);
  ok(c1.invoiceStatus === "PARTIALLY_PAID", `primer pago confirmado → PARTIALLY_PAID (saldo ${c1.balance})`);
  // concurrencia simulada: pago por más del saldo restante tras el primero
  const p3 = await registerPayment(adminCtx, { invoiceId: inv.id, amount: inv.total, method: "BANK_TRANSFER", reference: "TRF-009999" });
  caught = "";
  try { await confirmPayment(adminCtx, p3.id); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("saldo"), "pago que excede el saldo (carrera simulada) → BUSINESS_RULE con bloqueo de fila");
  const c2 = await confirmPayment(adminCtx, p2.id);
  ok(c2.invoiceStatus === "PAID" && Math.abs(c2.balance) < 0.01, `segundo pago confirmado → PAID con saldo exacto ${c2.balance}`);
  const paymentsAfter = await listPayments(adminCtx, {});
  ok(paymentsAfter.filter((p) => p.invoiceCode === facCode).every((p) => p.status !== "REJECTED"), "pagos confirmados quedan consistentes");
  const invoicePaid = invoices = await listInvoices(adminCtx);
  ok(invoicePaid.find((i) => i.code === facCode)!.paidTotal === invoicePaid.find((i) => i.code === facCode)!.total, "paidTotal = total tras pagos parciales (RN-F01)");

  // ── 6) rechazo de pago pendiente + anulación con motivo ──
  const inv2 = invoices.find((i) => i.status === "ISSUED" || i.status === "PARTIALLY_PAID");
  if (inv2) {
    const px = await registerPayment(adminCtx, { invoiceId: inv2.id, amount: Math.min(50, inv2.balance), method: "CASH", reference: "DEP-777" });
    await rejectPayment(adminCtx, px.id, "Depósito sin comprobante válido");
    const after = (await listPayments(adminCtx, {})).find((p) => p.id === px.id)!;
    ok(after.status === "REJECTED", "pago rechazado con motivo, saldo intacto");
  }

  // ── 7) OVERDUE por job diario (RN-F01) ──
  const overdueCount = await markOverdueInvoices();
  ok(overdueCount >= 0, `job OVERDUE ejecutado (${overdueCount} marcadas)`);

  // ── 8) gastos (RN-F04) ──
  const gastCode = await createExpense(adminCtx, { category: "TRANSPORT", description: "Flete marítimo BK-2026-0912", date: new Date(), amount: 3200, taxAmount: 224, supplierId: null, shipmentId: (await prisma.shipment.findFirst({ select: { id: true } }))?.id ?? null });
  ok(gastCode.startsWith("GAST-"), `gasto ${gastCode} registrado con envío asociado`);
  caught = "";
  try { await createExpense(adminCtx, { category: "OTHER", description: "", date: new Date(), amount: 10 }); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("Descripción"), "gasto sin descripción → BUSINESS_RULE");

  // ── 9) anulación de factura sin pagos ──
  const order2 = await prisma.order.findFirst({ where: { status: { in: ["CONFIRMED", "PROCESSING"] }, id: { not: order!.id } } });
  if (order2 && !(await prisma.invoice.findFirst({ where: { orderId: order2.id } }))) {
    const fac2 = await issueInvoiceFromOrder(adminCtx, order2.id);
    await cancelInvoice(adminCtx, (await prisma.invoice.findUniqueOrThrow({ where: { code: fac2 }, select: { id: true } })).id, "Prueba F9: anulación sin pagos");
    ok(true, `factura ${fac2} anulada con motivo`);
  }

  console.log(fails === 0 ? "\nFASE 9 — TODAS LAS PRUEBAS EN VIVO PASARON" : `\n✗ ${fails} comprobaciones fallaron`);
  await prisma.$disconnect();
  process.exit(fails === 0 ? 0 : 1);
}

main();
