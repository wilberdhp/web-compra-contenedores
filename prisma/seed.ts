/**
 * Seed idempotente de la Fase 2 (ver docs/BUSINESS_RULES.md §11):
 *  - Roles y permisos con su matriz (SUPER_ADMIN con wildcard "*")
 *  - Configuración inicial (Settings), monedas, países y tipos de contenedor
 *  - Empresas de demostración
 *  - Usuarios demo creados VÍA Better Auth (hashing correcto):
 *      admin@andinex.demo / Andinex#2026  → rol ADMIN
 *      cliente@andinex.demo / Andinex#2026 → rol CUSTOMER en Comercial Andina
 *
 * Ejecutar: bun prisma/seed.ts   (requiere DATABASE_URL activo)
 */
import { PrismaClient } from "@prisma/client";
import { PERMISSIONS, ROLE_PERMISSIONS, ROLE_NAMES } from "../src/lib/permissions";

const prisma = new PrismaClient();

async function seedRbac() {
  for (const { code, description } of PERMISSIONS) {
    await prisma.permission.upsert({ where: { code }, update: { description }, create: { code, description } });
  }
  const permissionRows = await prisma.permission.findMany();
  const permissionIdByCode = new Map(permissionRows.map((p) => [p.code, p.id]));

  for (const roleName of ROLE_NAMES) {
    await prisma.role.upsert({
      where: { name: roleName },
      update: {},
      create: { name: roleName, description: `Rol ${roleName} del sistema`, isSystem: true },
    });
  }
  const roleRows = await prisma.role.findMany();
  const roleIdByName = new Map(roleRows.map((r) => [r.name as string, r.id]));

  for (const [roleName, granted] of Object.entries(ROLE_PERMISSIONS)) {
    const roleId = roleIdByName.get(roleName);
    if (!roleId) continue;
    if (granted.includes("*")) continue; // SUPER_ADMIN: wildcard en código, sin filas de matriz
    const codes = granted as string[];
    for (const code of codes) {
      const permissionId = permissionIdByCode.get(code);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        update: {},
        create: { roleId, permissionId },
      });
    }
  }
  console.log(`✓ RBAC: ${roleRows.length} roles, ${permissionRows.length} permisos, matriz sincronizada`);
}

async function seedCatalogAndConfig() {
  const containerTypes = [
    { code: "20FT", name: "Contenedor 20 ft Dry", nominal: 33.2, plan: 28.0, payload: 28200, l: 590, w: 235, h: 239, tare: 2250 },
    { code: "40FT", name: "Contenedor 40 ft Dry", nominal: 67.7, plan: 60.0, payload: 26700, l: 1203, w: 235, h: 239, tare: 3750 },
    { code: "40HC", name: "Contenedor 40 ft High Cube", nominal: 76.4, plan: 68.0, payload: 28600, l: 1203, w: 235, h: 269, tare: 3900 },
  ];
  for (const t of containerTypes) {
    await prisma.containerType.upsert({
      where: { code: t.code },
      update: {},
      create: {
        code: t.code,
        name: t.name,
        nominalCapacityM3: t.nominal,
        planningCapacityM3: t.plan,
        maxPayloadKg: t.payload,
        internalLengthCm: t.l,
        internalWidthCm: t.w,
        internalHeightCm: t.h,
        tareWeightKg: t.tare,
      },
    });
  }

  const settings: Array<[string, unknown, string]> = [
    ["catalog.price_visibility", "APPROVED_ONLY", "PUBLIC | REGISTERED | APPROVED_ONLY — quién ve precios en el catálogo"],
    ["company.profile", { name: "Andinex Global Supply S.A." }, "Datos de la empresa operadora"],
    ["currency.base", "USD", "Moneda base de la plataforma"],
  ];
  for (const [key, value, description] of settings) {
    await prisma.setting.upsert({ where: { key }, update: { value: value as object }, create: { key, value: value as object, description } });
  }

  const currencies = [
    { code: "USD", name: "Dólar estadounidense", symbol: "$", rateToBase: 1 },
    { code: "EUR", name: "Euro", symbol: "€", rateToBase: 0.92 },
    { code: "ARS", name: "Peso argentino", symbol: "$", rateToBase: 1010 },
    { code: "CLP", name: "Peso chileno", symbol: "$", rateToBase: 945 },
  ];
  for (const c of currencies) {
    await prisma.currency.upsert({
      where: { code: c.code },
      update: {},
      create: { code: c.code, name: c.name, symbol: c.symbol, decimals: 2, rateToBase: c.rateToBase, isActive: true },
    });
  }

  const countries: Array<[string, string]> = [
    ["AR", "Argentina"],
    ["CL", "Chile"],
    ["UY", "Uruguay"],
    ["PY", "Paraguay"],
    ["BO", "Bolivia"],
    ["CN", "China"],
    ["US", "Estados Unidos"],
  ];
  for (const [code, name] of countries) {
    await prisma.country.upsert({ where: { code }, update: {}, create: { code, name, isActive: true } });
  }
  console.log("✓ Configuración, monedas, países y tipos de contenedor");
}

async function seedCompanies() {
  const companies = [
    {
      id: "c1", legalName: "Comercial Andina S.A.", tradeName: "Comercial Andina", taxId: "AR-30-71234567-9",
      country: "AR", city: "Buenos Aires", email: "compras@comandina.com.ar", phone: "+54 11 4700-2210",
      status: "APPROVED" as const, paymentTermsDays: 30, approvedAt: new Date("2026-03-12"),
      addresses: [{ id: "a1", label: "Depósito central", line1: "Av. Cancillería 1420", city: "Buenos Aires", postalCode: "C1426", country: "AR", isDefault: true }],
      contacts: [{ name: "Carlos Mendoza", position: "Gerente de Compras", email: "cmendoza@comandina.com.ar", phone: "+54 11 4700-2210", isPrimary: true }],
    },
    {
      id: "c2", legalName: "Distribuidora Norte Ltda.", tradeName: "Distribuidora Norte", taxId: "CL-76.543.210-8",
      country: "CL", city: "Santiago", email: "abastecimiento@dnorte.cl", phone: "+56 2 2870-4500",
      status: "APPROVED" as const, paymentTermsDays: 15, approvedAt: new Date("2026-05-02"),
      addresses: [{ id: "a3", label: "Bodega Quilicura", line1: "Av. Américo Vespucio 0510", city: "Quilicura", postalCode: "8660000", country: "CL", isDefault: true }],
      contacts: [{ name: "María Fuentes", position: "Jefa de Abastecimiento", email: "mfuentes@dnorte.cl", phone: "+56 2 2870-4500", isPrimary: true }],
    },
    {
      id: "c3", legalName: "Importadora del Valle S.R.L.", tradeName: "Del Valle", taxId: "AR-30-70987654-1",
      country: "AR", city: "Mendoza", email: "info@delvalle.com.ar", phone: "+54 261 429-8830",
      status: "PENDING" as const, paymentTermsDays: 0, approvedAt: null,
      addresses: [{ id: "a4", label: "Principal", line1: "Acceso Este 2200", city: "Guaymallén", postalCode: "M5521", country: "AR", isDefault: true }],
      contacts: [{ name: "Jorge Paredes", position: "Socio", email: "jparedes@delvalle.com.ar", phone: "+54 261 429-8830", isPrimary: true }],
    },
  ];
  for (const c of companies) {
    await prisma.company.upsert({
      where: { taxId: c.taxId },
      update: {},
      create: {
        id: c.id, legalName: c.legalName, tradeName: c.tradeName, taxId: c.taxId, country: c.country, city: c.city,
        email: c.email, phone: c.phone, status: c.status, paymentTermsDays: c.paymentTermsDays,
        approvedAt: c.approvedAt, preferredCurrency: "USD",
        addresses: { create: c.addresses },
        contacts: { create: c.contacts },
      },
    });
  }
  console.log("✓ Empresas de demostración (2 aprobadas, 1 pendiente)");
}

async function seedDemoUsers() {
  const { auth } = await import("../src/lib/auth");
  const demo = [
    { email: "admin@andinex.demo", name: "Ana Ríos", role: "ADMIN" as const, companyId: null as string | null },
    { email: "cliente@andinex.demo", name: "Carlos Mendoza", role: "CUSTOMER" as const, companyId: "c1" },
    { email: "pendiente@andinex.demo", name: "Jorge Paredes", role: "CUSTOMER" as const, companyId: "c3" },
  ];
  for (const d of demo) {
    let userId: string;
    const existing = await prisma.user.findUnique({ where: { email: d.email } });
    if (existing) {
      userId = existing.id;
    } else {
      const result = await auth.api.signUpEmail({
        body: { email: d.email, password: "Andinex#2026", name: d.name },
      });
      if (!result?.user) throw new Error(`No se pudo crear el usuario demo ${d.email}`);
      userId = result.user.id;
    }
    const role = await prisma.role.findUnique({ where: { name: d.role } });
    if (role) {
      await prisma.userRole.upsert({
        where: { userId_roleId: { userId, roleId: role.id } },
        update: { companyId: d.companyId },
        create: { userId, roleId: role.id, companyId: d.companyId },
      });
    }
    if (d.role === "ADMIN") {
      // el hook de registro asigna CUSTOMER por defecto; se retira para usuarios internos
      const customerRole = await prisma.role.findUnique({ where: { name: "CUSTOMER" } });
      if (customerRole) {
        await prisma.userRole.deleteMany({ where: { userId, roleId: customerRole.id } });
      }
    }
  }
  console.log("✓ Usuarios demo: admin@andinex.demo (ADMIN) · cliente@andinex.demo (CUSTOMER, Comercial Andina) — clave: Andinex#2026");
}

// ─────────────────────────── Fase 3: catálogo demo ───────────────────────────

async function seedCatalog() {
  // Categorías (raíces + subcategorías)
  const categoryDefs: Array<{ name: string; slug: string; children: Array<{ name: string; slug: string }> }> = [
    { name: "Electrodomésticos", slug: "electrodomesticos", children: [{ name: "Pequeños cocinas", slug: "pequenos-cocinas" }, { name: "Cuidado personal", slug: "cuidado-personal" }] },
    { name: "Cocina y Hogar", slug: "cocina", children: [{ name: "Baterías y ollas", slug: "baterias-ollas" }, { name: "Cristalería", slug: "cristaleria" }] },
    { name: "Herramientas", slug: "herramientas", children: [{ name: "Eléctricas", slug: "herramientas-electricas" }, { name: "Manuales", slug: "herramientas-manuales" }] },
    { name: "Iluminación", slug: "iluminacion", children: [{ name: "Leds", slug: "leds" }] },
    { name: "Aseo y Limpieza", slug: "aseo", children: [] },
  ];
  const catId = new Map<string, string>();
  for (const c of categoryDefs) {
    const root = await prisma.category.upsert({
      where: { slug: c.slug },
      update: {},
      create: { name: c.name, slug: c.slug, sortOrder: categoryDefs.indexOf(c) },
    });
    catId.set(c.slug, root.id);
    for (const [i, ch] of c.children.entries()) {
      const child = await prisma.category.upsert({
        where: { slug: ch.slug },
        update: {},
        create: { name: ch.name, slug: ch.slug, parentId: root.id, sortOrder: i },
      });
      catId.set(ch.slug, child.id);
    }
  }

  // Marcas y proveedores
  const brands = ["Andimax", "Northline", "HogarPlus", "TecnoSur", "LumenCo"];
  const brandId = new Map<string, string>();
  for (const b of brands) {
    const row = await prisma.brand.upsert({ where: { slug: slugifyBrand(b) }, update: {}, create: { name: b, slug: slugifyBrand(b) } });
    brandId.set(b, row.id);
  }
  const suppliers = [
    { code: "SUP-GZ-001", legalName: "Guangzhou Home Appliances Co., Ltd", city: "Guangzhou", email: "sales@gzhome.cn", contact: "Li Wei", lead: 45 },
    { code: "SUP-YW-002", legalName: "Yiwu Sunrise Trading", city: "Yiwu", email: "info@ywsunrise.cn", contact: "Chen Na", lead: 40 },
    { code: "SUP-NB-003", legalName: "Ningbo Tools Manufacturing", city: "Ningbo", email: "export@nbtools.cn", contact: "Zhang Hao", lead: 50 },
    { code: "SUP-CS-004", legalName: "ChaoShen Plastics Group", city: "Shantou", email: "cs@chaoshen.cn", contact: "Wang Fang", lead: 42 },
  ];
  const supId = new Map<string, string>();
  for (const s of suppliers) {
    const row = await prisma.supplier.upsert({
      where: { code: s.code },
      update: {},
      create: {
        code: s.code, legalName: s.legalName, country: "CN", city: s.city, contactName: s.contact,
        email: s.email, currencyCode: "USD", paymentTerms: "30% anticipo, 70% contra BL", leadTimeDays: s.lead,
        status: "ACTIVE",
      },
    });
    supId.set(s.code, row.id);
  }

  // Productos demo: 14 SKU activos con unidades y precios de tramos
  type ProdDef = {
    sku: string; name: string; cat: string; brand: string; sup: string; price: number;
    perBulk: number; vol: number; weight: number; minQty: number; lead?: number;
    desc: string; features: Array<[string, string]>;
  };
  const productDefs: ProdDef[] = [
    { sku: "ELC-AR-1001", name: "Pava eléctrica acero inox 1,7 L", cat: "pequenos-cocinas", brand: "Andimax", sup: "SUP-GZ-001", price: 9.8, perBulk: 12, vol: 0.036, weight: 9.6, minQty: 1, desc: "Pava eléctrica de acero inoxidable con apagado automático y filtro antisarro. Ideal para comercio minorista y supermercados.", features: [["potencia", "1500 W"], ["capacidad", "1,7 L"], ["garantia", "12 meses"]] },
    { sku: "ELC-AR-1002", name: "Licuadora vaso 500 W 1,5 L", cat: "pequenos-cocinas", brand: "Andimax", sup: "SUP-GZ-001", price: 14.5, perBulk: 8, vol: 0.048, weight: 10.4, minQty: 1, desc: "Licuadora de vaso con motor de 500 W, 2 velocidades + pulso y jarra de 1,5 L.", features: [["potencia", "500 W"], ["capacidad", "1,5 L"]] },
    { sku: "ELC-CP-1010", name: "Secador de pelo plegable 1200 W", cat: "cuidado-personal", brand: "Northline", sup: "SUP-YW-002", price: 6.2, perBulk: 24, vol: 0.03, weight: 10.8, minQty: 1, desc: "Secador plegable de doble voltaje con concentrador. Presentación en caja individual.", features: [["potencia", "1200 W"], ["voltaje", "110-220 V"]] },
    { sku: "ELC-CP-1011", name: "Cortadora de pelo profesional", cat: "cuidado-personal", brand: "Northline", sup: "SUP-YW-002", price: 11.9, perBulk: 20, vol: 0.026, weight: 9, minQty: 1, desc: "Cortadora inalámbrica con base de carga y 6 peines.", features: [["bateria", "2000 mAh"], ["tiempo_uso", "180 min"]] },
    { sku: "COC-BA-2001", name: "Batería de cocina 7 piezas antiadherente", cat: "baterias-ollas", brand: "HogarPlus", sup: "SUP-GZ-001", price: 26.4, perBulk: 4, vol: 0.062, weight: 12.2, minQty: 2, desc: "Set de ollas y sartenes con recubrimiento antiadherente de 3 capas, apto para todas las cocinas.", features: [["piezas", "7"], ["base", "inducción"]] },
    { sku: "COC-BA-2002", name: "Olla aluminio presión 6 L", cat: "baterias-ollas", brand: "HogarPlus", sup: "SUP-GZ-001", price: 18.75, perBulk: 6, vol: 0.058, weight: 15, minQty: 1, desc: "Olla a presión de aluminio con triple sistema de seguridad.", features: [["capacidad", "6 L"], ["seguridad", "3 válvulas"]] },
    { sku: "COC-CR-2010", name: "Set copon 12 vasos 260 ml", cat: "cristaleria", brand: "HogarPlus", sup: "SUP-CS-004", price: 8.9, perBulk: 10, vol: 0.041, weight: 13.5, minQty: 2, desc: "Cristalería templada para uso diario, apta para lavavajillas.", features: [["piezas", "12"], ["material", "vidrio templado"]] },
    { sku: "HER-EL-3001", name: "Taladro percutor 650 W + 100 accesorios", cat: "herramientas-electricas", brand: "TecnoSur", sup: "SUP-NB-003", price: 32.9, perBulk: 6, vol: 0.052, weight: 14.4, minQty: 1, lead: 50, desc: "Taladro percutor con maletín, 100 accesorios y mandril autocortante.", features: [["potencia", "650 W"], ["mandril", "13 mm"]] },
    { sku: "HER-EL-3002", name: "Lijadora orbital 200 W", cat: "herramientas-electricas", brand: "TecnoSur", sup: "SUP-NB-003", price: 19.4, perBulk: 10, vol: 0.04, weight: 12, minQty: 1, desc: "Lijadora orbital compacta con bolsa recolectora y 20 lijas.", features: [["potencia", "200 W"], ["base", "125 mm"]] },
    { sku: "HER-MA-3010", name: "Set herramientas casa 38 piezas", cat: "herramientas-manuales", brand: "TecnoSur", sup: "SUP-NB-003", price: 12.6, perBulk: 12, vol: 0.033, weight: 13.2, minQty: 2, desc: "Maletín de herramientas manuales para el hogar: destornilladores, llaves, alicates y martillo.", features: [["piezas", "38"], ["maletin", "ABS"]] },
    { sku: "ILU-LE-4001", name: "Panel LED 60×60 cm 45 W 4000K", cat: "leds", brand: "LumenCo", sup: "SUP-YW-002", price: 10.75, perBulk: 8, vol: 0.07, weight: 12.8, minQty: 4, desc: "Panel LED para embarcado, 36 000 h de vida útil y driver incluido.", features: [["flujo", "3600 lm"], ["garantia", "24 meses"]] },
    { sku: "ILU-LE-4002", name: "Bombilla LED A60 9W E27 (paq. 50)", cat: "leds", brand: "LumenCo", sup: "SUP-YW-002", price: 14.2, perBulk: 5, vol: 0.031, weight: 8.5, minQty: 2, desc: "Pack de 50 bombillas LED A60 9W luz cálida/fría seleccionable.", features: [["flujo", "800 lm"], ["paquete", "50 uds"]] },
    { sku: "ASE-LI-5001", name: "Detergente líquido multiuso 3 L", cat: "aseo", brand: "HogarPlus", sup: "SUP-CS-004", price: 3.65, perBulk: 12, vol: 0.045, weight: 15.6, minQty: 6, desc: "Limpiador multiuso concentrado apto para pisos y superficies.", features: [["formato", "3 L"], ["aroma", "citrus"]] },
    { sku: "ASE-LI-5002", name: "Esponja multiuso paquete 24 uds", cat: "aseo", brand: "HogarPlus", sup: "SUP-CS-004", price: 4.1, perBulk: 20, vol: 0.038, weight: 9.2, minQty: 3, desc: "Esponja doble cara para cocina, paquete de 24 unidades.", features: [["uds", "24"], ["lado", "scotch-brite"]] },
  ];

  // Lista DEFAULT vigente
  const priceList = await prisma.priceList.upsert({
    where: { id: (await prisma.priceList.findFirst({ where: { name: "Lista Mayorista 2026", type: "DEFAULT" } }))?.id ?? "none" },
    update: {},
    create: { name: "Lista Mayorista 2026", type: "DEFAULT", currencyCode: "USD", validFrom: new Date("2026-01-01"), isActive: true },
  });

  for (const d of productDefs) {
    const slug = slugifyBrand(d.name);
    const product = await prisma.product.upsert({
      where: { sku: d.sku },
      update: {
        name: d.name, description: d.desc, status: "ACTIVE",
        categoryId: catId.get(d.cat)!, brandId: brandId.get(d.brand)!, supplierId: supId.get(d.sup)!,
      },
      create: {
        sku: d.sku, name: d.name, slug, description: d.desc,
        categoryId: catId.get(d.cat)!, brandId: brandId.get(d.brand)!, supplierId: supId.get(d.sup)!,
        status: "ACTIVE", currencyCode: "USD",
        basePrice: d.price, unitsPerBulk: d.perBulk,
        bulkPrice: Math.round(d.price * d.perBulk * 0.94 * 10000) / 10000, // bulto ~6% descuento
        volumePerBulkM3: d.vol, weightPerBulkKg: d.weight,
        minOrderQty: d.minQty, minOrderUnit: "BULK",
        taxRatePct: 21, supplierLeadTimeDays: d.lead,
        units: {
          create: [
            { unitType: "UNIT", label: "Unidad", unitsPerUnit: 1, price: d.price, isDefault: true },
            { unitType: "BULK", label: `Bulto (${d.perBulk} uds)`, unitsPerUnit: d.perBulk, price: Math.round(d.price * d.perBulk * 0.94 * 10000) / 10000, volumeM3: d.vol, weightKg: d.weight },
          ],
        },
        features: { create: d.features.map(([key, value]) => ({ key, value })) },
      },
    });
    await prisma.supplierProduct.upsert({
      where: { supplierId_productId: { supplierId: supId.get(d.sup)!, productId: product.id } },
      update: {},
      create: { supplierId: supId.get(d.sup)!, productId: product.id, supplierSku: `${d.sku}-CN`, purchasePrice: Math.round(d.price * 0.62 * 10000) / 10000, minOrderQty: d.minQty * d.perBulk, leadTimeDays: d.lead, isPreferred: true },
    });
    // Tramos DEFAULT: desde 1 y desde 10 bultos (2% extra)
    await prisma.productPrice.upsert({
      where: { priceListId_productId_minQty: { priceListId: priceList.id, productId: product.id, minQty: 1 } },
      update: { price: d.price },
      create: { priceListId: priceList.id, productId: product.id, minQty: 1, price: d.price, discountPct: 0 },
    });
    await prisma.productPrice.upsert({
      where: { priceListId_productId_minQty: { priceListId: priceList.id, productId: product.id, minQty: d.minQty * 10 } },
      update: { price: d.price, discountPct: 2 },
      create: { priceListId: priceList.id, productId: product.id, minQty: d.minQty * 10, price: d.price, discountPct: 2 },
    });
  }

  // Lista CUSTOMER para Comercial Andina con 3% de descuento (demuestra RN-C06 paso 1)
  const customerList = await prisma.priceList.upsert({
    where: { id: (await prisma.priceList.findFirst({ where: { name: "Lista Andina", type: "CUSTOMER" } }))?.id ?? "none2" },
    update: {},
    create: { name: "Lista Andina", type: "CUSTOMER", currencyCode: "USD", isActive: true },
  });
  const andina = await prisma.company.findFirst({ where: { taxId: "AR-30-71234567-9" } });
  if (andina) {
    await prisma.priceListCompany.upsert({
      where: { priceListId_companyId: { priceListId: customerList.id, companyId: andina.id } },
      update: {},
      create: { priceListId: customerList.id, companyId: andina.id },
    });
    for (const d of productDefs.slice(0, 5)) {
      const p = await prisma.product.findUnique({ where: { sku: d.sku } });
      if (p) {
        await prisma.productPrice.upsert({
          where: { priceListId_productId_minQty: { priceListId: customerList.id, productId: p.id, minQty: 1 } },
          update: { price: d.price, discountPct: 3 },
          create: { priceListId: customerList.id, productId: p.id, minQty: 1, price: d.price, discountPct: 3 },
        });
      }
    }
  }

  const productCount = await prisma.product.count();
  console.log(`✓ Catálogo: ${productCount} productos, ${categoryDefs.length} categorías raíz, ${brands.length} marcas, ${suppliers.length} proveedores, 2 listas de precios`);
}

function slugifyBrand(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

async function main() {
  await seedRbac();
  await seedCatalogAndConfig();
  await seedCompanies();
  await seedDemoUsers();
  await seedCatalog();
  await seedInventory();
  await seedLogistics();
}

main()
  .catch((e) => {
    console.error("Seed falló:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

/** Fase 8: almacenes con ubicaciones y carga inicial de stock (siempre vía StockMovement IN, RN-I01). */
async function seedInventory() {
  const admin = await prisma.user.findUnique({ where: { email: "admin@andinex.demo" } });
  if (!admin) throw new Error("Falta el usuario admin@andinex.demo para los movimientos de carga inicial.");

  const warehouses = [
    { code: "ALM-PTY", name: "Centro de Distribución Panamá", country: "Panamá", city: "Panamá", address: "Zona Libre de Colón, Galpones 12-14" },
    { code: "ALM-BOG", name: "Centro de Distribución Bogotá", country: "Colombia", city: "Bogotá", address: "Zona Franca Bogotá, Bodega 45" },
  ];
  const warehouseIds: Record<string, string> = {};
  for (const w of warehouses) {
    const existing = await prisma.warehouse.findUnique({ where: { code: w.code } });
    if (existing) {
      warehouseIds[w.code] = existing.id;
      continue;
    }
    const created = await prisma.warehouse.create({ data: w });
    warehouseIds[w.code] = created.id;
    for (const code of ["A-01-A", "A-02-B", "B-01-A"]) {
      await prisma.warehouseLocation.create({ data: { warehouseId: created.id, code, capacityM3: 180 } });
    }
  }
  console.log("✓ Inventario: 2 almacenes con ubicaciones A/B (si ya existían, se conservan)");

  const locations = await prisma.warehouseLocation.findMany({ where: { warehouseId: { in: Object.values(warehouseIds) }, code: "A-01-A" } });
  const locByWarehouse: Record<string, string | null> = {};
  for (const l of locations) locByWarehouse[l.warehouseId] = l.id;

  const products = await prisma.product.findMany({ where: { status: "ACTIVE" }, select: { id: true, sku: true } });
  const supplierProducts = await prisma.supplierProduct.findMany({ select: { productId: true, purchasePrice: true } });
  const costByProduct = new Map(supplierProducts.map((sp) => [sp.productId, Number(sp.purchasePrice)]));

  // Cantidades iniciales deterministas por almacén (los primeros 8 productos en ambos almacenes).
  const initialPlan: Array<{ whCode: string; qty: number }> = [
    { whCode: "ALM-PTY", qty: 120 }, { whCode: "ALM-BOG", qty: 60 },
  ];
  let seededStock = 0;
  for (const [idx, product] of products.slice(0, 8).entries()) {
    for (const plan of initialPlan) {
      const warehouseId = warehouseIds[plan.whCode]!;
      const qty = plan.qty - idx * 10; // 120,110,...  y 60,50,...
      const exists = await prisma.stock.findFirst({ where: { productId: product.id, warehouseId } });
      if (exists || qty <= 0) continue;
      const unitCost = costByProduct.get(product.id) ?? 0;
      await prisma.$transaction(async (tx) => {
        await tx.stock.create({
          data: {
            productId: product.id, warehouseId, locationId: locByWarehouse[warehouseId] ?? null,
            quantityOnHand: qty, quantityReserved: 0, quantityDamaged: 0,
          },
        });
        await tx.stockMovement.create({
          data: {
            productId: product.id, warehouseId, toLocationId: locByWarehouse[warehouseId] ?? null,
            type: "IN", referenceType: "MANUAL", referenceId: null,
            quantity: qty, unitCost, reason: "Carga inicial de inventario (Fase 8)", userId: admin.id,
          },
        });
      });
      seededStock += 1;
    }
  }
  console.log(`✓ Stock inicial: ${seededStock} fila(s) Stock con su movimiento IN de carga inicial`);
}

/** Fase 9: transportistas y tipos de estado de envío configurables (RN-L02). */
async function seedLogistics() {
  const carriers = [
    { code: "MSC-001", name: "MSC Mediterráneo", mode: "SEA" as const, email: "operaciones@msc-demo.com", phone: "+507 6001-1000" },
    { code: "MAER-002", name: "Maersk Line Pacífico", mode: "SEA" as const, email: "booking@maersk-demo.com", phone: "+57 601 9002-000" },
    { code: "AER-003", name: "AeroCargo Andina", mode: "AIR" as const, email: "carga@aerocargo-demo.com", phone: "+507 6003-3000" },
  ];
  let newCarriers = 0;
  for (const c of carriers) {
    const existing = await prisma.carrier.findUnique({ where: { code: c.code } });
    if (!existing) {
      await prisma.carrier.create({ data: c });
      newCarriers += 1;
    }
  }
  console.log(`✓ Logística: ${newCarriers} transportista(s) nuevo(s) (si ya existían, se conservan)`);

  const statusTypes: Array<{ code: string; label: string; sortOrder: number }> = [
    { code: "PREPARATION", label: "Preparación", sortOrder: 0 },
    { code: "CONSOLIDATION", label: "Consolidación", sortOrder: 1 },
    { code: "LOADING", label: "Carga", sortOrder: 2 },
    { code: "DEPARTURE", label: "Salida", sortOrder: 3 },
    { code: "IN_TRANSIT", label: "En tránsito", sortOrder: 4 },
    { code: "PORT_ARRIVAL", label: "Llegada al puerto", sortOrder: 5 },
    { code: "CUSTOMS", label: "Despacho aduanero", sortOrder: 6 },
    { code: "RELEASED", label: "Liberado", sortOrder: 7 },
    { code: "LOCAL_DELIVERY", label: "Entrega local", sortOrder: 8 },
    { code: "DELIVERED", label: "Entregado", sortOrder: 9 },
  ];
  for (const t of statusTypes) {
    await prisma.shipmentStatusType.upsert({
      where: { code: t.code as never },
      update: { label: t.label, sortOrder: t.sortOrder },
      create: { code: t.code as never, label: t.label, sortOrder: t.sortOrder },
    });
  }
  console.log(`✓ Tipos de estado de envío: ${statusTypes.length} (flujo configurable RN-L02)`);
}
