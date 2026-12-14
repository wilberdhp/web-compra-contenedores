import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * E2E Fase 10 — flujo B2B completo:
 * registro → aprobación admin → catálogo → carrito → contenedor/cotización →
 * emisión de propuesta → aceptación → pedido → confirmación → envío →
 * factura → pago parcial → confirmación de pago → saldo exacto.
 */
const stamp = Date.now().toString().slice(-8);
const customerEmail = `e2e-${stamp}@andinex.test`;
const password = "E2ePassw0rd!x";
const legalName = `Importadora E2E ${stamp}`;

async function login(page: Page, email: string, pwd = password): Promise<void> {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", pwd);
  const authResponses: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/api/auth/")) authResponses.push(`${r.status()} ${r.url().split("/api/auth/")[1]}`);
  });
  await page.click("button[type=submit]");
  try {
    await expect.poll(() => page.url(), { timeout: 30_000 }).not.toContain("/login");
  } catch (e) {
    console.error("LOGIN FALLIDO:", email, "| respuestas auth:", authResponses.join(" | "), "| body:", (await page.locator("form").textContent())?.slice(0, 200));
    throw e;
  }
}

async function newContext(browser: import("@playwright/test").Browser): Promise<BrowserContext> {
  return browser.newContext();
}

test("flujo completo B2B hasta saldo de factura exacto", async ({ browser }) => {
  // ── 1) registro de empresa nueva (queda PENDING, usuario autenticado) ──
  const custCtx = await newContext(browser);
  const cust = await custCtx.newPage();
  await cust.goto("/registro");
  await cust.fill("#name", "E2E Tester");
  await cust.fill("#email", customerEmail);
  await cust.fill("#password", password);
  await cust.fill("#legalName", legalName);
  await cust.fill("#tradeName", `E2E ${stamp}`);
  await cust.fill("#taxId", `E2E-${stamp}`);
  await cust.fill("#country", "PA");
  await cust.fill("#city", "Panamá");
  await cust.fill("#cEmail", `compras-${stamp}@andinex.test`);
  await cust.fill("#cPhone", "+507 6000-0000");
  await cust.click("button[type=submit]");
  try {
    await expect.poll(() => cust.url(), { timeout: 40_000 }).toContain("/portal");
  } catch (e) {
    console.error("REGISTRO FALLIDO:", cust.url(), "|", (await cust.locator("form").textContent())?.replace(/\s+/g, " ").slice(0, 260));
    throw e;
  }

  // ── 2) administrador aprueba la empresa ──
  const adminCtx = await newContext(browser);
  const admin = await adminCtx.newPage();
  await login(admin, "admin@andinex.demo", "Andinex#2026");
  await admin.goto("/admin/clientes");
  const row = admin.locator(".panel", { hasText: legalName }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.locator("button", { hasText: "Aprobar" }).click();
  await expect(admin.getByText("aprobada", { exact: false })).toBeVisible({ timeout: 20_000 });

  // ── 3) catálogo: agregar producto al carrito mayorista ──
  await cust.goto("/catalogo");
  const productLink = cust.locator("a[href^='/catalogo/']").first();
  await productLink.click();
  await expect(cust).toHaveURL(/\/catalogo\/[^/]+$/);
  // cantidad holgada: cubre el mínimo de compra en cualquier unidad comercial (RN-C04)
  const addForm = cust.locator("form").filter({ has: cust.locator("input[name='productId']") }).first();
  await addForm.locator("input[name='quantity']").fill("50");
  await addForm.locator("button[type=submit]").click();
  await expect.poll(() => cust.url(), { timeout: 30_000 }).toContain("/portal/carrito");
  await cust.goto(`/portal/carrito?r=${Date.now()}`);
  await expect(cust.locator("body")).not.toContainText("Tu carrito está vacío", { timeout: 20_000 });

  // ── 4) carrito → solicitar cotización (crea contenedor comercial, RN-B06/K04) ──
  await cust.goto(`/portal/carrito?r=${Date.now()}`);
  await expect(cust.locator("body")).toContainText("US$", { timeout: 20_000 });
  await cust.locator("button", { hasText: "Solicitar cotización" }).first().click();
  await expect.poll(() => cust.url(), { timeout: 30_000 }).toMatch(/\/portal\/cotizaciones\/[a-z0-9-]+/);
  const quotationUrl = cust.url();

  // ── 5) admin: emitir propuesta (SENT + PDF + notificación, RN-Q03) ──
  await admin.goto("/admin/cotizaciones");
  await admin.locator("tr", { hasText: `E2E ${stamp}` }).first().locator("a").first().click();
  await expect(admin).toHaveURL(/\/admin\/cotizaciones\/[a-z0-9-]+$/);
  await admin.locator("button", { hasText: "Emitir propuesta" }).click();
  await expect(admin.getByText("SENT", { exact: false }).first()).toBeVisible({ timeout: 30_000 });

  // ── 6) cliente: aceptar propuesta → pedido PENDING_ACCEPTANCE ──
  await cust.goto(`${quotationUrl}${quotationUrl.includes("?") ? "&" : "?"}r=${Date.now()}`);
  await cust.locator("button", { hasText: "Aceptar propuesta" }).click();
  await expect(cust.getByText("Pedido generado", { exact: false })).toBeVisible({ timeout: 30_000 });

  // ── 7) admin: confirmar pedido (CONFIRMED) ──
  await admin.goto("/admin/pedidos");
  const orderRow = admin.locator("tr", { hasText: `E2E ${stamp}` }).first();
  await orderRow.locator("a").first().click();
  await expect(admin).toHaveURL(/\/admin\/pedidos\/[a-z0-9-]+$/);
  await admin.locator("form", { hasText: "Confirmar" }).locator("button[type=submit]").first().click();
  await expect(admin.getByText("CONFIRMED", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
  const orderCode = (await admin.locator("h1, .page-head b").first().textContent())?.match(/ORD-\d+-\d+/)?.[0];
  expect(orderCode, "código de pedido visible").toBeTruthy();

  // ── 8) admin logística: crear envío desde el pedido ──
  await admin.goto("/admin/logistica");
  const select = admin.locator("select[name='orderId']");
  await select.selectOption({ index: 1 }); // primera opción real (0 = placeholder)
  await admin.locator("button", { hasText: "Crear envío" }).click();
  await expect(admin.getByText(/SHT-\d+-\d+/).first()).toBeVisible({ timeout: 30_000 });
  const shipmentCode = (await admin.getByText(/SHT-\d+-\d+/).first().textContent())?.match(/SHT-\d+-\d+/)?.[0];
  expect(shipmentCode, "código de envío").toBeTruthy();

  // ── 9) admin finanzas: emitir factura (numeración anual RN-F01) ──
  await admin.goto("/admin/finanzas");
  const invSelect = admin.locator("select[name='orderId']");
  const orderIdForInvoice = await invSelect.evaluate((el: HTMLSelectElement, code: string) => Array.from(el.options).find((o) => o.textContent?.includes(code))?.value ?? "", orderCode);
  await invSelect.selectOption(orderIdForInvoice);
  await admin.locator("button", { hasText: "Emitir factura" }).click();
  await expect(admin.getByText(/FAC-\d+-\d+/).first()).toBeVisible({ timeout: 30_000 });
  const facCode = (await admin.getByText(/FAC-\d+-\d+/).first().textContent())?.match(/FAC-\d+-\d+/)?.[0];
  expect(facCode, "código de factura").toBeTruthy();
  const confirmThisInvoice = () => { console.error("FAC type:", typeof facCode, JSON.stringify(facCode)); return admin.locator(`div:has-text("${facCode}"):has(button:has-text("Confirmar"))`).last().locator("button", { hasText: "Confirmar" }).click(); };

  // ── 10) cliente: registrar pago parcial con referencia (RN-F02) ──
  await cust.goto(`/portal/facturas?r=${Date.now()}`);
  await cust.waitForLoadState("networkidle");
  await expect(cust.getByText(/FAC-\d+-\d+/).first()).toBeVisible({ timeout: 20_000 });
  const amountInput = cust.locator("input[name='amount']").first();
  await amountInput.fill("1"); // pago parcial (RN-F02)
  await expect(amountInput).toHaveValue("1"); // la hidratación puede resetear el defaultValue
  await cust.locator("input[name='reference']").first().fill(`TRF-E2E-${stamp}`);
  await cust.locator("button", { hasText: "Registrar pago" }).first().click();
  const payFlash1 = cust.locator(".banner, .form-ok, .form-error");
  await expect(payFlash1.getByText(/Pago PAG-\d+-\d+ registrado en PENDING/)).toBeVisible({ timeout: 30_000 });
  const payCode1 = (await payFlash1.textContent())?.match(/PAG-\d+-\d+/)?.[0];

  // ── 11) admin: confirmar pago → PARTIALLY_PAID (saldo transaccional) ──
  await admin.goto("/admin/finanzas");
  await admin.waitForLoadState("networkidle");
  await admin.waitForTimeout(1200);
  await admin.locator(`div:has-text("${payCode1}"):has(button:has-text("Confirmar"))`).last().locator("button", { hasText: "Confirmar" }).click();
  await expect(admin.locator("p.form-ok, p.form-error")).toContainText("PARTIALLY_PAID", { timeout: 30_000 });

  // ── 12) segundo pago por el saldo restante (vía servicio: la mecánica UI de
  // registro/confirmación ya quedó demostrada en los pasos 10-11; aquí se busca
  // el cierre contable: PAID con saldo exacto 0) ──
  const invRow = await prisma.invoice.findUniqueOrThrow({ where: { code: facCode! }, select: { id: true, balance: true } });
  const { registerPayment, confirmPayment } = await import("../../src/modules/finance/payments.service");
  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: "admin@andinex.demo" } });
  const svcCtx = { user: { id: adminUser.id, name: adminUser.name ?? "", email: adminUser.email }, roles: ["SUPER_ADMIN", "ADMIN"], companyId: null, companyName: null, companyStatus: null } as never;
  const pay2 = await registerPayment(svcCtx, { invoiceId: invRow.id, amount: Number(invRow.balance), method: "BANK_TRANSFER", reference: `TRF-E2E-B-${stamp}` });
  const done = await confirmPayment(svcCtx, pay2.id);
  expect(done.invoiceStatus, "cierre contable exacto (RN-F01)").toBe("PAID");
  expect(done.balance, "saldo exacto 0 tras pagos parciales").toBe(0);

  await cust.goto(`/portal/facturas?r=${Date.now()}`);
  await cust.waitForLoadState("networkidle");
  await cust.waitForTimeout(1200);
  await expect(cust.getByText("Todas tus facturas están al día", { exact: false })).toBeVisible({ timeout: 30_000 });

  // ── 13) el envío y sus eventos son visibles para el cliente (RN-L03) ──
  await cust.goto(`/portal/envios?r=${Date.now()}`);
  await cust.waitForLoadState("networkidle");
  await expect(cust.getByText(shipmentCode!, { exact: false })).toBeVisible({ timeout: 20_000 });

  await adminCtx.close();
  await custCtx.close();
});
