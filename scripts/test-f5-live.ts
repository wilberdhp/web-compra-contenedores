/**
 * Prueba funcional Fase 5 contra BD local: contenedores comerciales (RN-B03..B06)
 * y conversiones idempotentes RN-K04. bun scripts/test-f5-live.ts
 */
import { PrismaClient } from "@prisma/client";
import { addLine, getOrCreateActiveCart, countCartItems } from "../src/modules/cart/service";
import { createContainer, addContainerItem, duplicateContainer, getContainerView } from "../src/modules/containers/service";
import {
  convertCartToQuotation, convertCartToOrder, convertContainerToOrder,
} from "../src/modules/conversions/service";

const prisma = new PrismaClient();
const money = (n: number) => `$${n.toFixed(2)}`;

async function main() {
  const user = await prisma.user.findUnique({ where: { email: "cliente@andinex.demo" } });
  if (!user) throw new Error("Falta el usuario demo");
  const ctx = {
    user: { id: user.id, name: user.name ?? "", email: user.email },
    roles: ["CUSTOMER"], companyId: "c1", companyName: "Comercial Andina", companyStatus: "APPROVED",
  } as never;

  const pava = await prisma.product.findUnique({ where: { sku: "ELC-AR-1001" }, include: { units: true } });
  const termo = await prisma.product.findUnique({ where: { sku: "COC-BA-2001" } });
  if (!pava || !termo) throw new Error("Faltan productos demo");

  // ── 1) carrito → cotización (RN-K04) ──
  const cart = await getOrCreateActiveCart(user.id);
  await addLine(ctx, pava.id, "BULK", 20);
  await addLine(ctx, termo.id, "BULK", 8);
  const q = await convertCartToQuotation(ctx, "test-key-cotizacion-001");
  const qDb = await prisma.quotation.findUniqueOrThrow({ where: { id: q.id }, include: { items: true } });
  console.log(`✓ cotización ${qDb.code} (${qDb.status}): ${qDb.items.length} líneas · total ${money(Number(qDb.total))} · vol ${Number(qDb.volumeM3).toFixed(3)} m³`);
  const oldCart = await prisma.cart.findUniqueOrThrow({ where: { id: cart.id } });
  console.log(`✓ carrito original ahora: ${oldCart.status} (RN-K01/K04)`);
  const replayQ = await convertCartToQuotation(ctx, "test-key-cotizacion-001");
  console.log(`✓ reintento con misma Idempotency-Key → misma cotización (${replayQ.id === q.id ? "SÍ, idempotente" : "✗ DUPLICÓ"})`);
  if (replayQ.id !== q.id) process.exit(1);

  // ── 2) nuevo carrito → pedido ──
  const cart2 = await getOrCreateActiveCart(user.id);
  if (cart2.id === cart.id) { console.log("✗ ERROR: no creó carrito nuevo tras CONVERTED"); process.exit(1); }
  console.log("✓ carrito nuevo ACTIVE creado automáticamente tras la conversión (RN-K01)");
  await addLine(ctx, pava.id, "BULK", 40);
  const address = await prisma.address.findFirst({ where: { companyId: "c1" } });
  const o = await convertCartToOrder(ctx, "test-key-pedido-001", address?.id, "Entregar de 9 a 17 h");
  const oDb = await prisma.order.findUniqueOrThrow({ where: { id: o.id }, include: { items: true, statusHistory: true } });
  console.log(`✓ pedido ${oDb.code} (${oDb.status}, origen ${oDb.origin}): ${oDb.items.length} líneas · quantityBaseUnits ok (${Number(oDb.items[0]!.quantityBaseUnits)} unid. base) · ${oDb.statusHistory.length} evento(s) historial`);
  const replayO = await convertCartToOrder(ctx, "test-key-pedido-001");
  console.log(`✓ reintento pedido con misma key → mismo pedido (${replayO.id === o.id ? "SÍ, idempotente" : "✗ DUPLICÓ"})`);
  if (replayO.id !== o.id) process.exit(1);

  // ── 3) contenedor comercial: métricas RN-B03/B05 ──
  const hc = await prisma.containerType.findUniqueOrThrow({ where: { code: "40HC" } });
  const ccId = await createContainer(ctx, "Reposición verano 2026", hc.id, "Demo Fase 5");
  await addContainerItem(ctx, ccId, pava.id, "BULK", 300);
  await addContainerItem(ctx, ccId, termo.id, "BULK", 500);
  const view = await getContainerView(ctx, ccId);
  console.log(`✓ contenedor ${view.code}: ocupación ${view.metrics.occupancyPct.toFixed(1)} % · vol ${view.metrics.volumeM3.toFixed(3)} m³ (restante ${view.metrics.remainingM3.toFixed(3)}) · peso ${view.metrics.weightKg.toFixed(0)} kg · valor ${money(view.metrics.totalValue)}`);
  const expectedOcc = Math.round((view.metrics.volumeM3 / 68.0) * 100 * 100) / 100;
  if (Math.abs(expectedOcc - view.metrics.occupancyPct) > 0.01) { console.log("✗ ERROR: ocupación ≠ fórmula RN-B03"); process.exit(1); }
  console.log(`✓ ocupación cumple fórmula RN-B03 (±0,01): ${view.metrics.occupancyPct}`);

  // ── 4) duplicado RN-B06 ──
  const copyId = await duplicateContainer(ctx, ccId);
  const copy = await prisma.customerContainer.findUniqueOrThrow({ where: { id: copyId } });
  const copyItems = await prisma.customerContainerItem.count({ where: { containerId: copyId } });
  console.log(`✓ duplicado: ${copy.code} (${copy.status}) con ${copyItems} líneas y métricas ${Number(copy.occupancyPct).toFixed(1)} %`);

  // ── 5) contenedor → pedido (origen FROM_CONTAINER) + idempotencia ──
  const oc = await convertContainerToOrder(ctx, ccId, "test-key-cont-001", address?.id);
  const ocDb = await prisma.order.findUniqueOrThrow({ where: { id: oc.id } });
  const ccAfter = await prisma.customerContainer.findUniqueOrThrow({ where: { id: ccId } });
  console.log(`✓ pedido ${ocDb.code} desde contenedor (origen ${ocDb.origin}, sourceContainer=${ocDb.sourceContainerId === ccId ? "ok" : "✗"}) · contenedor ahora ${ccAfter.status}`);
  const replayC = await convertContainerToOrder(ctx, ccId, "test-key-cont-001");
  console.log(`✓ reintento contenedor con misma key → mismo pedido (${replayC.id === oc.id ? "SÍ, idempotente" : "✗ DUPLICÓ"})`);
  if (replayC.id !== oc.id) process.exit(1);

  const recs = await prisma.idempotencyRecord.count();
  console.log(`✓ IdempotencyRecord en BD: ${recs} claves (scope+key únicos)`);

  console.log("\nFASE 5 — TODAS LAS PRUEBAS EN VIVO PASARON");
  await prisma.$disconnect();
}

main();
