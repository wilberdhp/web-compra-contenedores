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

async function main() {
  await seedRbac();
  await seedCatalogAndConfig();
  await seedCompanies();
  await seedDemoUsers();
}

main()
  .catch((e) => {
    console.error("Seed falló:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
