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
  await page.click("button[type=submit]");
  // SPA: el login navega con router.push (pushState) — sondear URL, no eventos
  await expect.poll(() => page.url(), { timeout: 30_000 }).not.toContain("/login");
}

async function newContext(browser: import("@playwright/test").Browser): Promise<BrowserContext> {
  return browser.newContext();
}

/**
 * Los formularios de Server Actions no envían nada hasta que React hidrata:
 * un click previo es un no-op silencioso. Espera el marcador de React en el DOM
 * y reintenta con recarga si el flash no aparece (máx. 3 intentos).
 */
async function waitHydrated(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await page
    .waitForFunction(
      () => [...Object.keys(document), ...Object.keys(document.body)].some((k) => k.toLowerCase().includes("react")),
      undefined,
      { timeout: 20_000 },
    )
    .catch(() => undefined); // sin marcador visible: los reintentos cubren el caso
}

const anyFlash = (p: Page) => p.locator(".banner, .form-ok, .form-error");

/** Acción de servidor con reintentos; devuelve el texto del flash resultado. */
async function uiAction(
  page: Page,
  prepare: () => Promise<unknown>,
  click: () => Promise<void>,
  flash: (p: Page) => import("@playwright/test").Locator,
  matcher: RegExp,
): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    await prepare();
    await click();
    try {
      await expect(flash(page).getByText(matcher).first()).toBeVisible({ timeout: 6000 });
      return (await flash(page).first().textContent()) ?? "";
    } catch {
      if (attempt >= 3) throw new Error("server action sin efecto tras 3 intentos (hidratación)");
      await page.reload();
      await waitHydrated(page);
    }
  }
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

  // ── 7) admin: confirmar pedido (CONFIRMED; flash real, el botón ya dice "→ CONFIRMED") ──
  await admin.goto("/admin/pedidos");
  const orderRow = admin.locator("tr", { hasText: `E2E ${stamp}` }).first();
  await orderRow.locator("a").first().click();
  await expect(admin).toHaveURL(/\/admin\/pedidos\/[a-z0-9-]+$/);
  const orderFlash = await uiAction(
    admin,
    async () => undefined,
    () => admin.locator("form", { hasText: "Confirmar" }).locator("button[type=submit]").first().click(),
    (p) => p.locator("p.form-ok, p.form-error"),
    /CONFIRMED/,
  );
  const orderCode = orderFlash.match(/ORD-\d+-\d+/)?.[0];
  expect(orderCode, "código de pedido en flash").toBeTruthy();

  // ── 8) admin logística: crear envío desde el pedido ──
  await admin.goto("/admin/logistica");
  await waitHydrated(admin);
  const select = admin.locator("select[name='orderId']");
  const orderIdForShipment = await select.evaluate((el: HTMLSelectElement, code: string) => Array.from(el.options).find((o) => o.textContent?.includes(code))?.value ?? "", orderCode);
  expect(orderIdForShipment, "pedido enviable en el select").toBeTruthy();
  const shipmentFlash = await uiAction(
    admin,
    async () => {
      await select.selectOption(orderIdForShipment);
    },
    () => admin.locator("button", { hasText: "Crear envío" }).click(),
    (p) => p.locator("p.form-ok, p.form-error"),
    /SHT-\d+-\d+/,
  );
  const shipmentCode = shipmentFlash.match(/SHT-\d+-\d+/)?.[0];
  expect(shipmentCode, "código de envío").toBeTruthy();

  // ── 9) admin finanzas: emitir factura (numeración anual RN-F01) ──
  await admin.goto("/admin/finanzas");
  await waitHydrated(admin);
  const invSelect = admin.locator("select[name='orderId']");
  const orderIdForInvoice = await invSelect.evaluate((el: HTMLSelectElement, code: string) => Array.from(el.options).find((o) => o.textContent?.includes(code))?.value ?? "", orderCode);
  expect(orderIdForInvoice, "pedido facturable en el select").toBeTruthy();
  const invoiceFlash = await uiAction(
    admin,
    async () => {
      await invSelect.selectOption(orderIdForInvoice);
    },
    () => admin.locator("button", { hasText: "Emitir factura" }).click(),
    (p) => p.locator("p.form-ok, p.form-error"),
    /emitida/,
  );
  const facCode = invoiceFlash.match(/FAC-\d+-\d+/)?.[0];
  expect(facCode, "código de factura en flash").toBeTruthy();

  // ── 10) cliente: registrar pago parcial con referencia (RN-F02) ──
  await cust.goto(`/portal/facturas?r=${Date.now()}`);
  await waitHydrated(cust);
  const amountInput = cust.locator("input[name='amount']").first();
  const flash1 = await uiAction(
    cust,
    async () => {
      await amountInput.fill("1"); // pago parcial (RN-F02)
      await expect(amountInput).toHaveValue("1"); // la hidratación puede resetear el defaultValue
      await cust.locator("input[name='reference']").first().fill(`TRF-E2E-${stamp}`);
    },
    () => cust.locator("button", { hasText: "Registrar pago" }).first().click(),
    anyFlash,
    /Pago PAG-\d+-\d+ registrado en PENDING/,
  );
  const payCode1 = flash1.match(/PAG-\d+-\d+/)?.[0];

  // ── 11) admin: confirmar pago → PARTIALLY_PAID (saldo transaccional) ──
  await admin.goto("/admin/finanzas");
  await waitHydrated(admin);
  const flash11 = await uiAction(
    admin,
    async () => undefined,
    () => admin.locator(`div:has-text("${payCode1}"):has(button:has-text("Confirmar"))`).last().locator("button", { hasText: "Confirmar" }).click(),
    (p) => p.locator("p.form-ok, p.form-error"),
    /PARTIALLY_PAID/,
  );
  expect(flash11, "saldo recalculado tras confirmación").toContain("saldo de factura:");

  // ── 12) cliente: segundo pago por el saldo restante → PAID exacto (RN-F01) ──
  await cust.goto(`/portal/facturas?r=${Date.now()}`);
  await waitHydrated(cust);
  const invRow = await prisma.invoice.findUniqueOrThrow({ where: { code: facCode! }, select: { balance: true } });
  const saldo = Number(invRow.balance);
  expect(saldo, "saldo pendiente para el segundo pago").toBeGreaterThan(0);
  const amountInput2 = cust.locator("input[name='amount']").first();
  const flash12 = await uiAction(
    cust,
    async () => {
      await amountInput2.fill(String(saldo));
      await expect(amountInput2).toHaveValue(String(saldo));
      await cust.locator("input[name='reference']").first().fill(`TRF-E2E-B-${stamp}`);
    },
    () => cust.locator("button", { hasText: "Registrar pago" }).first().click(),
    anyFlash,
    /Pago PAG-\d+-\d+ registrado en PENDING/,
  );
  const payCode2 = flash12.match(/PAG-\d+-\d+/)?.[0];

  // ── 12b) admin confirma el segundo pago → saldo exacto 0 (RN-F01) ──
  await admin.goto("/admin/finanzas");
  await waitHydrated(admin);
  const flash12b = await uiAction(
    admin,
    async () => undefined,
    () => admin.locator(`div:has-text("${payCode2}"):has(button:has-text("Confirmar"))`).last().locator("button", { hasText: "Confirmar" }).click(),
    (p) => p.locator("p.form-ok, p.form-error"),
    /saldo de factura: 0/,
  );
  expect(flash12b, "cierre contable PAID").toContain("PAID");

  await cust.goto(`/portal/facturas?r=${Date.now()}`);
  await waitHydrated(cust);
  await expect(cust.getByText("Todas tus facturas están al día", { exact: false })).toBeVisible({ timeout: 30_000 });

  // ── 13) el envío y sus eventos son visibles para el cliente (RN-L03) ──
  await cust.goto(`/portal/envios?r=${Date.now()}`);
  await waitHydrated(cust);
  await expect(cust.getByText(shipmentCode!, { exact: false })).toBeVisible({ timeout: 20_000 });

  await adminCtx.close();
  await custCtx.close();
});
