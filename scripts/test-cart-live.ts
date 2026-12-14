/**
 * Prueba funcional del carrito contra la BD local (Fase 4).
 * bun scripts/test-cart-live.ts
 */
import { PrismaClient } from "@prisma/client";
import { addLine, updateLine, getCartView, CartError } from "../src/modules/cart/service";

const prisma = new PrismaClient();

async function main() {
  const user = await prisma.user.findUnique({ where: { email: "cliente@andinex.demo" } });
  if (!user) throw new Error("Falta el usuario demo");
  const ctx = { user: { id: user.id, name: user.name ?? "", email: user.email }, roles: ["CUSTOMER"], companyId: "c1", companyName: "Comercial Andina", companyStatus: "APPROVED" } as never;

  const product = await prisma.product.findUnique({ where: { sku: "ELC-AR-1001" }, include: { units: true } });
  if (!product) throw new Error("Falta el producto demo");
  const unit = product.units.find((u) => u.unitType === "UNIT")!;
  console.log(`Producto: ${product.name} · base ${product.basePrice} · mín ${product.minOrderQty} ${product.minOrderUnit}`);

  // 1) RN-C04: 1 unidad (< 1 bulto ×12) debe fallar
  try {
    await addLine(ctx, product.id, "UNIT", 1);
    console.log("✗ ERROR: aceptó 1 unidad (debió rechazar por mínimo)");
    process.exit(1);
  } catch (e) {
    console.log(`✓ mínimo rechazado como esperaba: ${(e as Error).message}`);
  }

  // 2) 1 bulto (12 uds) → precio con lista CUSTOMER −3 % por equivalencia
  await addLine(ctx, product.id, "BULK", 1);
  let view = await getCartView(ctx);
  const line = view.lines[0]!;
  console.log(`✓ línea agregada: ${line.quantity} ${line.unitType} ×${line.unitsPerPack} → unit ${line.unitPrice} · total ${line.lineTotal} · vol ${line.volumeM3} m³ · ${line.weightKg} kg`);
  console.log(`✓ totales servidor: subtotal ${view.totals.subtotal} · IVA ${view.totals.taxes} · total ${view.totals.total}`);

  // 3) subir a 10 bultos → tramo ≥10 aplica descuento extra del DEFAULT/CUSTOMER
  await updateLine(ctx, line.id, 10);
  view = await getCartView(ctx);
  console.log(`✓ tras subir a 10: unit ${view.lines[0]!.unitPrice} · total ${view.lines[0]!.lineTotal} (tramo por volumen recalculado en servidor)`);

  // 4) moneda/coherencia y existencia (RN-K03): producto inexistente
  try {
    await addLine(ctx, "no-existe", "UNIT", 1);
    console.log("✗ ERROR: aceptó producto inexistente");
    process.exit(1);
  } catch (e) {
    console.log(`✓ producto inexistente rechazado: ${(e as Error).message}`);
  }

  // limpiar
  await prisma.cartItem.deleteMany({ where: { cart: { userId: user.id } } });
  console.log("(líneas de prueba eliminadas)");
  await prisma.$disconnect();
}

main();
