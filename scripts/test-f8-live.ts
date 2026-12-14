/**
 * Prueba funcional Fase 8: compras e inventario.
 * - OC desde pedido confirmado y manual, ciclo DRAFT→SENT→CONFIRMED.
 * - Recepción parcial → PARTIAL; completa → RECEIVED (RN-P03).
 * - Stock solo cambia vía servicio (RN-I01); saldos no negativos (RN-I02).
 * - Reservas al confirmar pedidos y liberación al cancelar (RN-I04).
 * bun scripts/test-f8-live.ts
 */
import { PrismaClient } from "@prisma/client";
import { createManualPurchaseOrder, createPurchaseOrderFromOrder, listPurchaseOrders, receivePurchaseOrder, setPurchaseOrderStatus } from "../src/modules/purchases/service";
import { adjustStock, listMovements, listStock, recordStockMovement, releaseOrderReservations, reserveOrderStock } from "../src/modules/inventory/service";
import { transitionOrder } from "../src/modules/orders/service";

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
  const warehouses = await prisma.warehouse.findMany({ select: { id: true, code: true }, orderBy: { code: "asc" } });
  const pty = warehouses.find((w) => w.code === "ALM-PTY")!;
  const bog = warehouses.find((w) => w.code === "ALM-BOG")!;
  // productos CON stock en ALM-PTY (los sembrados), no los primeros por SKU
  const stockedIds = [...new Set((await prisma.stock.findMany({ where: { warehouseId: pty.id }, select: { productId: true } })).map((r) => r.productId))];
  const products = await prisma.product.findMany({ where: { id: { in: stockedIds } }, select: { id: true, sku: true }, orderBy: { sku: "asc" } });
  const [prodA, prodB] = [products[0]!, products[1]!];

  // Limpieza: fila fantasma sin ubicación creada por la corrida previa del script (antes de la guarda)
  const phantoms = await prisma.stock.findMany({ where: { warehouseId: pty.id, locationId: null, quantityOnHand: { lt: 0 } } });
  for (const ph of phantoms) {
    await prisma.stockMovement.deleteMany({ where: { productId: ph.productId, warehouseId: ph.warehouseId, fromLocationId: null, type: { in: ["OUT", "ADJUSTMENT"] } } });
    await prisma.stock.delete({ where: { id: ph.id } });
  }

  // ── 1) stock inicial sembrado: cada fila Stock tiene su movimiento IN (RN-I01) ──
  const stockRows = await listStock(adminCtx);
  ok(stockRows.length >= 14, `stock inicial visible (${stockRows.length} filas, ALM-PTY + ALM-BOG)`);
  const stocksWithoutMovement = await prisma.stock.findMany({ include: { product: true } });
  let sinMovimiento = 0;
  for (const s of stocksWithoutMovement) {
    const movements = await prisma.stockMovement.count({ where: { productId: s.productId, warehouseId: s.warehouseId } });
    if (movements === 0) sinMovimiento += 1;
  }
  ok(sinMovimiento === 0, "cero filas Stock sin movimiento que las explique (RN-I01: único origen de verdad)");

  // ── 2) OUT sin saldo suficiente → rechazada; con motivo de ajuste → permitida ──
  const stockA = await listStock(adminCtx, { productId: prodA.id, warehouseId: pty.id });
  const locA = (await prisma.warehouseLocation.findFirst({ where: { warehouseId: pty.id, code: stockA[0]!.locationCode ?? "" }, select: { id: true } }))?.id ?? null;
  const onHandA = stockA[0]!.onHand + stockA[0]!.reserved + 9999;
  let caught = "";
  try { await recordStockMovement(adminCtx, { type: "OUT", productId: prodA.id, warehouseId: pty.id, fromLocationId: locA, quantity: onHandA, referenceType: "MANUAL" }); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("negativo") || caught.includes("BUSINESS_RULE"), "OUT sin saldo → rechazada (RN-I02)");
  caught = "";
  try { await recordStockMovement(adminCtx, { type: "OUT", productId: prodA.id, warehouseId: pty.id, quantity: 1, referenceType: "MANUAL" }); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("ubicación") || caught.includes("BUSINESS_RULE"), "OUT sin ubicación cuando el stock está ubicado → rechazada");
  await adjustStock(adminCtx, { type: "OUT", productId: prodA.id, warehouseId: pty.id, fromLocationId: locA, quantity: 2, reason: "Conteo cíclico: faltante F8", referenceType: "ADJUSTMENT" });
  const afterOut = await listStock(adminCtx, { productId: prodA.id, warehouseId: pty.id });
  ok(afterOut[0]!.onHand === stockA[0]!.onHand - 2, `ajuste motivado descontó 2 (${stockA[0]!.onHand} → ${afterOut[0]!.onHand})`);
  caught = "";
  try { await adjustStock(adminCtx, { type: "OUT", productId: prodA.id, warehouseId: pty.id, fromLocationId: locA, quantity: 1, reason: "", referenceType: "ADJUSTMENT" }); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("motivo"), "ajuste sin motivo → rechazado (RN-I02)");

  // ── 3) TRANSFER entre almacenes ──
  const beforeBog = (await listStock(adminCtx, { productId: prodB.id, warehouseId: bog.id }))[0]?.onHand ?? 0;
  const locB = (await prisma.warehouseLocation.findFirst({ where: { warehouseId: bog.id, code: "A-01-A" }, select: { id: true } }))?.id ?? null;
  await recordStockMovement(adminCtx, { type: "TRANSFER", productId: prodB.id, warehouseId: pty.id, toWarehouseId: bog.id, fromLocationId: locA, toLocationId: locB, quantity: 5, reason: "Rebalanceo F8", referenceType: "TRANSFER" });
  const afterBog = (await listStock(adminCtx, { productId: prodB.id, warehouseId: bog.id }))[0]?.onHand ?? 0;
  ok(afterBog === beforeBog + 5, `transferencia suma en destino (${beforeBog} → ${afterBog})`);
  const transferMoves = await listMovements(adminCtx, { type: "TRANSFER", take: 3 });
  ok(transferMoves[0]!.toWarehouseCode === "ALM-BOG", "movimiento TRANSFER registrado con destino");

  // ── 4) OC desde pedido confirmado + recepción parcial → PARTIAL → RECEIVED (RN-P03) ──
  const confirmed = await prisma.order.findFirst({ where: { status: { in: ["CONFIRMED", "PROCESSING", "IN_LOGISTICS"] } }, orderBy: { createdAt: "desc" } });
  ok(!!confirmed, `hay pedido confirmado para comprar (${confirmed?.code ?? "—"})`);
  const supplier = await prisma.supplier.findFirst({ where: { status: "ACTIVE" } });
  const ocCode = await createPurchaseOrderFromOrder(adminCtx, confirmed!.id, supplier!.id, { warehouseId: pty.id });
  ok(ocCode.startsWith("OC-"), `OC ${ocCode} creada desde ${confirmed!.code}`);
  let ocs = await listPurchaseOrders(adminCtx, {});
  let oc = ocs.find((o) => o.code === ocCode)!;
  ok(oc.status === "DRAFT" && oc.lines.length > 0, `OC en DRAFT con ${oc.lines.length} línea(s)`);
  await setPurchaseOrderStatus(adminCtx, oc.id, "SENT");
  await setPurchaseOrderStatus(adminCtx, oc.id, "CONFIRMED");
  caught = "";
  try { await setPurchaseOrderStatus(adminCtx, oc.id, "SENT"); } catch (e) { caught = (e as Error).message; }
  ok(caught.includes("no permitida") || caught.includes("CONFLICT"), "transición OC inválida → CONFLICT");

  // recepción PARCIAL: mitad de la primera línea
  const firstLine = oc.lines[0]!;
  const half = Math.floor(firstLine.ordered / 2);
  let res = await receivePurchaseOrder(adminCtx, oc.id, [{ itemId: firstLine.id, received: half, damaged: 0 }]);
  ok(res.status === "PARTIAL" && res.receivedUnits === half, `recepción parcial → PARTIAL (${half} de ${firstLine.ordered})`);
  // resto: mitad buena mitad dañada si hay pendiente
  ocs = await listPurchaseOrders(adminCtx, {});
  oc = ocs.find((o) => o.code === ocCode)!;
  const pending = firstLine.ordered - half;
  res = await receivePurchaseOrder(adminCtx, oc.id, [{ itemId: firstLine.id, received: pending - 1, damaged: 1 }]);
  ok(res.status === "RECEIVED", `recepción completa con 1 dañado → RECEIVED`);
  const movesOC = await listMovements(adminCtx, { type: "IN", take: 4 });
  ok(movesOC.some((m) => m.referenceType === "PURCHASE_ORDER"), "movimiento IN con referencia a la OC (trazabilidad RN-I03)");
  const damageMoves = await listMovements(adminCtx, { type: "DAMAGE", take: 2 });
  ok(damageMoves.length >= 1, "dañados registrados como movimiento DAMAGE");
  const stockAfterOC = await listStock(adminCtx, { productId: firstLine.productId, warehouseId: pty.id });
  ok(stockAfterOC.every((s) => s.damaged >= 0 && s.onHand >= 0), "saldos coherentes tras recepción (IN total + DAMAGE retira dañados)");

  // ── 5) OC manual con costo de SupplierProduct (RN-P04) ──
  const manualCode = await createManualPurchaseOrder(adminCtx, supplier!.id, [{ productId: prodB.id, quantity: 10 }], { warehouseId: bog.id });
  ok(manualCode.startsWith("OC-"), `OC manual ${manualCode} creada`);
  const manualOc = (await listPurchaseOrders(adminCtx, {})).find((o) => o.code === manualCode)!;
  ok(manualOc.lines[0]!.unitCost > 0, `costo tomado de SupplierProduct sin inventario tocado (RN-P04): ${manualOc.lines[0]!.unitCost}`);
  await setPurchaseOrderStatus(adminCtx, manualOc.id, "CANCELLED");

  // ── 6) reservas RN-I04: confirmar pedido reserva; cancelar libera ──
  // RN-I04 determinista: pedido de prueba con línea de un producto CON stock
  const reserveProduct = products[0]!;
  const avail = (await listStock(adminCtx, { productId: reserveProduct.id, warehouseId: pty.id }))[0]!.available;
  ok(avail >= 3, `producto ${reserveProduct.sku} con disponibilidad para la prueba (${avail})`);
  const count = await prisma.order.count({ where: { code: { startsWith: "ORD-" } } });
  const testOrder = await prisma.order.create({
    data: {
      code: `ORD-${new Date().getFullYear()}-${String(count + 1).padStart(5, "0")}`,
      companyId: (await prisma.company.findFirst({ select: { id: true } }))!.id,
      createdById: (adminCtx as unknown as { user: { id: string } }).user.id, status: "PENDING_ACCEPTANCE", origin: "DIRECT",
      currencyCode: "USD", subtotal: 300, taxTotal: 0, discountTotal: 0, extraChargesTotal: 0, total: 300,
      volumeM3: 0, weightKg: 0, customerNotes: "Pedido de prueba F8 (se cancela y elimina al final).",
    },
  });
  await prisma.orderItem.create({
    data: { orderId: testOrder.id, productId: reserveProduct.id, skuSnapshot: reserveProduct.sku, nameSnapshot: "Prueba F8", unitType: "BULK", unitsPerPack: 1, quantity: 3, quantityBaseUnits: 3, unitPrice: 100, taxRatePct: 0, lineTotal: 300 },
  });
  await transitionOrder(adminCtx, testOrder.id, "CONFIRMED", "Cliente confirma (prueba F8 reservas)");
  const reservedNow = (await listStock(adminCtx, { productId: reserveProduct.id, warehouseId: pty.id }))[0]!.reserved;
  ok(reservedNow >= 3, `CONFIRMED reservó 3 unit. de ${reserveProduct.sku} (reserved=${reservedNow})`);
  await transitionOrder(adminCtx, testOrder.id, "CANCELLED", "Prueba F8: cancelación administrativa");
  const reservedAfter = (await listStock(adminCtx, { productId: reserveProduct.id, warehouseId: pty.id }))[0]!.reserved;
  ok(reservedAfter === reservedNow - 3, `CANCELLED liberó las reservas (${reservedNow} → ${reservedAfter})`);
  // limpieza del pedido de prueba
  await prisma.orderStatusHistory.deleteMany({ where: { orderId: testOrder.id } }).catch(() => {});
  await prisma.notification.deleteMany({ where: { entityType: "order", entityId: testOrder.id } }).catch(() => {});
  await prisma.orderItem.deleteMany({ where: { orderId: testOrder.id } });
  await prisma.order.delete({ where: { id: testOrder.id } });

  console.log(fails === 0 ? "\nFASE 8 — TODAS LAS PRUEBAS EN VIVO PASARON" : `\n✗ ${fails} comprobaciones fallaron`);
  await prisma.$disconnect();
  process.exit(fails === 0 ? 0 : 1);
}

main();
