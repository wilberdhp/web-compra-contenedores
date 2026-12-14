"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getSessionContext } from "@/lib/session";
import { can } from "@/lib/permissions";
import { AppError } from "@/lib/errors";
import type { OrderStatus } from "@prisma/client";
import { transitionOrder } from "@/modules/orders/service";

/**
 * Server Actions de la máquina de estados (RN-O01…O05). Las transiciones
 * inválidas llegan como AppError CONFLICT (409) y se muestran en la UI.
 */

function back(base: string, orderId: string, ok?: string, err?: string): never {
  const qs = new URLSearchParams({ ...(ok ? { ok } : {}), ...(err ? { err } : {}) });
  redirect(`${base}/${orderId}?${qs.toString()}`);
}

function handle(e: unknown, base: string, orderId: string): never {
  if (e instanceof AppError) back(base, orderId, undefined, `${e.code} — ${e.message}`);
  throw e;
}

const schema = z.object({
  orderId: z.string().min(1),
  to: z.enum([
    "SUBMITTED", "UNDER_REVIEW", "PENDING_INFO", "QUOTED", "PENDING_ACCEPTANCE",
    "CONFIRMED", "REJECTED", "CANCELLED", "PROCESSING", "IN_LOGISTICS", "IN_TRANSIT", "DELIVERED",
  ]),
  note: z.string().trim().max(400).optional().or(z.literal("")),
});

async function requireSession(base: string) {
  const ctx = await getSessionContext();
  if (!ctx) redirect(`/login?next=${encodeURIComponent(base)}`);
  return ctx;
}

/** Transición genérica: cliente o interno según permisos (validados en el servicio). */
export async function transitionOrderAction(formData: FormData): Promise<void> {
  const parsed = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return;
  const { orderId, to } = parsed.data;
  const base = "/portal/pedidos"; // se ajusta abajo si es interno
  const ctx = await requireSession(base);
  const adminBase = can(ctx.roles, "orders.read") && ctx.companyId === null ? "/admin/pedidos" : base;
  try {
    const r = await transitionOrder(ctx, orderId, to as OrderStatus, parsed.data.note || undefined);
    back(adminBase, orderId, `Pedido ${r.code} → ${to} (historial y notificaciones registrados).`);
  } catch (e) {
    handle(e, adminBase, orderId);
  }
}
