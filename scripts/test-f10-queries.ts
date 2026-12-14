export {}; // módulo para await top-level
/**
 * Presupuesto de consultas por vista (Fase 10, criterio: presupuesto cumplido).
 * Mide con $on("query") las consultas que cada vista del panel/portal ejecuta
 * vía sus servicios, contra presupuestos acotados. El N+1 aquí se habría
 * colado por includes descontrolados: si una vista supera su presupuesto, falla.
 *
 *   bun scripts/test-f10-queries.ts
 */
let fails = 0;
process.env.PRISMA_LOG_QUERIES = "1"; // antes de cualquier import de la app
const { prisma, onPrismaQuery } = await import("../src/lib/prisma");
let count = 0;
onPrismaQuery(() => {
  count += 1;
});
const measured = prisma;

async function measure(label: string, budget: number, fn: () => Promise<unknown>): Promise<void> {
  count = 0;
  await fn(); // calentamiento (conexiones, plans)
  count = 0;
  await fn(); // medición
  const pass = count <= budget;
  console.log(`${pass ? "✓" : "✗ ERROR"}: ${label} — ${count} consultas (presupuesto ≤ ${budget})`);
  if (!pass) fails += 1;
}

async function ctxOf(email: string, roles: string[], companyId: string | null) {
  const u = await measured.user.findUniqueOrThrow({ where: { email } });
  return { user: { id: u.id, name: u.name ?? "", email: u.email }, roles, companyId, companyName: null, companyStatus: null } as never;
}

async function main() {
  const { listShipments, listPhysicalContainers, listShipmentStatusTypes } = await import("../src/modules/logistics/service");
  const { listInvoices } = await import("../src/modules/finance/invoices");
  const { listPayments } = await import("../src/modules/finance/payments.service");
  const { listExpenses } = await import("../src/modules/finance/expenses");
  const { listDocuments } = await import("../src/modules/documents/service");

  const admin = await ctxOf("admin@andinex.demo", ["SUPER_ADMIN", "ADMIN"], null);
  const cust = await ctxOf("cliente@andinex.demo", ["CUSTOMER"], (await measured.company.findFirstOrThrow({ select: { id: true } })).id);

  // Vista /admin/logistica (3 paneles)
  await measure("/admin/logistica (envíos+contenedores+tipos)", 14, async () => {
    await listShipments(admin);
    await listPhysicalContainers(admin);
    await listShipmentStatusTypes();
  });

  // Vista /admin/finanzas (3 paneles)
  await measure("/admin/finanzas (facturas+pagos+gastos)", 14, async () => {
    await listInvoices(admin);
    await listPayments(admin);
    await listExpenses(admin);
  });

  // Vista /admin/documentos
  await measure("/admin/documentos", 8, async () => {
    await listDocuments(admin);
  });

  // Portal cliente
  await measure("/portal/envios (cliente)", 8, async () => {
    const { listCustomerShipments } = await import("../src/modules/logistics/service");
    await listCustomerShipments((cust as { companyId: string }).companyId);
  });
  await measure("/portal/facturas (cliente)", 6, async () => {
    await listInvoices(cust);
  });
  await measure("/portal/pedidos (detalle cliente)", 8, async () => {
    const { getOrderDetailView } = await import("../src/modules/orders/service");
    const any = await measured.order.findFirst({ select: { id: true } });
    if (any) await getOrderDetailView(cust, any.id).catch(() => null);
  });

  // Rutas de escritura clave: transacción de negocio acotada (la limpieza no cuenta)
  {
    const { advanceShipmentStatus, createShipment } = await import("../src/modules/logistics/service");
    const writeFn = async () => {
      const shipCode = await createShipment(admin, {
        originCountry: "China", originCity: "Shenzhen", destinationCountry: "Panamá", destinationCity: "Panamá",
        items: [{ companyId: (cust as { companyId: string }).companyId, description: "presupuesto f10", quantity: 1, volumeM3: 1, weightKg: 100 }],
      });
      const ship = await measured.shipment.findUniqueOrThrow({ where: { code: shipCode } });
      await advanceShipmentStatus(admin, ship.id, "CONSOLIDATION", { location: "test" });
      return ship.id;
    };
    const runAndCount = async () => {
      count = 0;
      const id = await writeFn();
      return { n: count, id };
    };
    await runAndCount(); // calentamiento
    const { n, id } = await runAndCount(); // medición
    // Composición: numeración + envío + ítems + evento + auditoría (alta) y
    // transición + evento + auditoría (avance) — 2 transacciones con RN-L02/L03/RN-U03.
    const pass = n <= 16;
    console.log(`${pass ? "✓" : "✗ ERROR"}: alta+cambio de estado de envío (escritura) — ${n} consultas (presupuesto ≤ 16)`);
    if (!pass) fails += 1;
    await measured.shipment.delete({ where: { id } });
    await measured.shipmentEvent.deleteMany({ where: { shipmentId: id } });
  }

  await measured.$disconnect();
  console.log(fails === 0 ? "\nF10 PRESUPUESTO DE CONSULTAS — CUMPLIDO" : `\n✗ ${fails} vista(s) fuera de presupuesto`);
  process.exit(fails === 0 ? 0 : 1);
}

main();
