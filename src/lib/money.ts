import type { Prisma } from "@prisma/client";

/** Formateo de importes en servidor (RN-C05: moneda explícita). */
export function formatMoney(amount: Prisma.Decimal | number | string, currency = "USD", locale = "es"): string {
  const value = typeof amount === "object" && amount !== null ? Number(amount) : Number(amount);
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

export function formatNumber(value: Prisma.Decimal | number | string, decimals = 2): string {
  const n = typeof value === "object" && value !== null ? Number(value) : Number(value);
  return new Intl.NumberFormat("es", { maximumFractionDigits: decimals }).format(n);
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}

export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
