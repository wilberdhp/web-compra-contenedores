import { defineConfig } from "@playwright/test";

/**
 * Playwright (Fase 10): un solo worker — el flujo E2E es una cadena con estado
 * compartido (empresa→cotización→pedido→envío→factura→pago). Corre contra el
 * dev server en :3000 (bun run dev) que debe estar arriba.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: 0,
  use: {
    baseURL: "http://localhost:3000",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: "retain-on-failure",
  },
  reporter: [["list"]],
});
