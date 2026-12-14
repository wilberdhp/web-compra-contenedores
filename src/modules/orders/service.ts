import { prisma } from "@/lib/prisma";
import type { SessionContext } from "@/lib/session";
import { assertCompanyAccess } from "@/lib/company-access";
import { can, type PermissionCode } from "@/lib/permissions";
import { AppError } from "@/lib/errors";
import type { OrderStatus } from "@prisma/client";
import { notifyCompany, notifyAdmins } from "@/modules/notifications/service";
import { writeAudit } from "@/modules/audit/service";
import { releaseOrderReservations, reserveOrderStock } from "@/modules/inventory/service";

/**
 * Máquina de estados de pedidos (RN-O01…O05) — la tabla de transiciones de
 * docs/BUSINESS_RULES.md §4. Toda transición escribe OrderStatusHistory en la
 * MISMA transacción (RN-O01); las inválidas → CONFLICT 409; terminales exigen
 * motivo (RN-O04); el cliente solo actúa sobre pedidos de su empresa (RN-O05).
 */

type Actor = "customer" | "internal";
interface Transition {
  to: OrderStatus;
  actor: Actor;
  /** Permiso requerido (solo actor interno). */
  permission?: PermissionCode;
}

export const ORDER_TRANSITIONS: Record<OrderStatus, Transition[]> = {
  DRAFT: [
    { to: "SUBMITTED", actor: "customer" },
    { to: "SUBMITTED", actor: "internal", permission: "orders.update" },
    { to: "CANCELLED", actor: "customer" },
    { to: "CANCELLED", actor: "internal", permission: "orders.update" },
  ],
  SUBMITTED: [
    { to: "UNDER_REVIEW", actor: "internal", permission: "orders.manage_status" },
    { to: "PENDING_INFO", actor: "internal", permission: "orders.manage_status" },
    { to: "REJECTED", actor: "internal", permission: "orders.manage_status" },
  ],
  UNDER_REVIEW: [
    { to: "QUOTED", actor: "internal", permission: "orders.manage_status" },
    { to: "PENDING_INFO", actor: "internal", permission: "orders.manage_status" },
    { to: "REJECTED", actor: "internal", permission: "orders.manage_status" },
    { to: "CANCELLED", actor: "internal", permission: "orders.manage_status" },
  ],
  PENDING_INFO: [
    { to: "UNDER_REVIEW", actor: "internal", permission: "orders.manage_status" },
    { to: "QUOTED", actor: "internal", permission: "orders.manage_status" },
    { to: "REJECTED", actor: "internal", permission: "orders.manage_status" },
  ],
  QUOTED: [
    { to: "PENDING_ACCEPTANCE", actor: "internal", permission: "orders.manage_status" },
    { to: "CANCELLED", actor: "internal", permission: "orders.manage_status" },
  ],
  PENDING_ACCEPTANCE: [
    { to: "CONFIRMED", actor: "customer" },
    { to: "REJECTED", actor: "customer" },
    { to: "CONFIRMED", actor: "internal", permission: "orders.manage_status" },
    { to: "REJECTED", actor: "internal", permission: "orders.manage_status" },
    { to: "CANCELLED", actor: "internal", permission: "orders.manage_status" },
  ],
  CONFIRMED: [
    { to: "PROCESSING", actor: "internal", permission: "orders.manage_status" },
    { to: "CANCELLED", actor: "internal", permission: "orders.manage_status" },
  ],
  PROCESSING: [
    { to: "IN_LOGISTICS", actor: "internal", permission: "orders.manage_status" },
    { to: "CANCELLED", actor: "internal", permission: "orders.manage_status" },
  ],
  IN_LOGISTICS: [
    { to: "IN_TRANSIT", actor: "internal", permission: "orders.manage_status" },
    { to: "CANCELLED", actor: "internal", permission: "orders.manage_status" },
  ],
  IN_TRANSIT: [
    { to: "DELIVERED", actor: "internal", permission: "orders.manage_status" },
  ],
  DELIVERED: [],
  REJECTED: [],
  CANCELLED: [],
};

const TERMINALS: OrderStatus[] = ["REJECTED", "CANCELLED", "DELIVERED"];

/** RN-O02: tipo de notificación según el estado destino. */
export function notificationForStatus(code: string, to: OrderStatus, orderCode: string): { type: Parameters<typeof notifyCompany>[1]["type"]; title: string; body: string } {
  switch (to) {
    case "SUBMITTED": return { type: "ORDER_RECEIVED", title: "Pedido recibido", body: `El pedido ${orderCode} fue recibido; el equipo comercial lo revisará.` };
    case "CONFIRMED": return { type: "ORDER_CONFIRMED", title: "Pedido confirmado", body: `El pedido ${orderCode} fue confirmado y entra en preparación.` };
    case "IN_TRANSIT": return { type: "SHIPMENT_UPDATED", title: "Envío actualizado", body: `El pedido ${orderCode} está en tránsito.` };
    case "DELIVERED": return { type: "DELIVERY_COMPLETED", title: "Entrega completada", body: `El pedido ${orderCode} fue entregado.` };
    case "PENDING_ACCEPTANCE": return { type: "ORDER_UPDATED", title: "Propuesta lista para aceptar", body: `El pedido ${orderCode} quedó pendiente de tu aceptación (${to === "PENDING_ACCEPTANCE" ? "propuesta emitida" : to}).` };
    default: return { type: "ORDER_UPDATED", title: "Pedido actualizado", body: `El pedido ${orderCode} cambió a ${to}.` };
  }
}

/** Valida la transición sin tocar BD (pura, testeable). */
export function validateTransition(from: OrderStatus, to: OrderStatus, actor: Actor): { ok: true } | { ok: false; reason: string } {
  const options = ORDER_TRANSITIONS[from] ?? [];
  const match = options.find((t) => t.to === to && t.actor === actor);
  if (!match) {
    if (options.some((t) => t.to === to)) {
      return { ok: false, reason: `FORBIDDEN: la transición ${from} → ${to} no está permitida para ${actor === "customer" ? "clientes" : "este rol interno"}.` };
    }
    if (TERMINALS.includes(from)) {
      return { ok: false, reason: `El pedido está en estado terminal ${from}: no admite más transiciones.` };
    }
    return { ok: false, reason: `Transición inválida: ${from} → ${to} (BUSINESS_RULE §4).` };
  }
  return { ok: true };
}

function isInternal(ctx: SessionContext): boolean {
  return ctx.companyId === null;
}

export interface OrderAdminView {
  id: string; code: string; status: OrderStatus; origin: string;
  companyName: string; currencyCode: string;
  subtotal: number; taxTotal: number; total: number;
  volumeM3: number; weightKg: number;
  createdAt: Date; customerNotes: string | null;
  items: Array<{ id: string; sku: string; name: string; unitType: string; unitsPerPack: number; quantity: number; unitPrice: number; lineTotal: number }>;
  history: Array<{ id: string; fromStatus: OrderStatus | null; toStatus: OrderStatus; note: string | null; changedByName: string | null; createdAt: Date }>;
  /** Transiciones disponibles para el ctx actual (para pintar botones). */
  availableTransitions: Array<{ to: OrderStatus; label: string; needsReason: boolean; reasonLabel?: string }>;
}

const TRANSITION_LABELS: Partial<Record<OrderStatus, string>> = {
  SUBMITTED: "Enviar", UNDER_REVIEW: "Pasar a revisión", PENDING_INFO: "Pedir información al cliente",
  QUOTED: "Marcar cotizado", PENDING_ACCEPTANCE: "Enviar propuesta (pendiente de aceptación)",
  CONFIRMED: "Confirmar pedido", REJECTED: "Rechazar", CANCELLED: "Cancelar",
  PROCESSING: "Iniciar procesamiento", IN_LOGISTICS: "Pasar a logística", IN_TRANSIT: "Marcar en tránsito", DELIVERED: "Marcar entregado",
};

/** RN-O05: cliente solo sobre su empresa; interno según permisos de cada transición. */
export async function transitionOrder(ctx: SessionContext, orderId: string, to: OrderStatus, note?: string): Promise<{ code: string; status: OrderStatus }> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new AppError("NOT_FOUND", "El pedido no existe.");

  const actor: Actor = isInternal(ctx) ? "internal" : "customer";
  if (actor === "customer") {
    assertCompanyAccess(ctx, order.companyId);
  }
  const check = validateTransition(order.status, to, actor);
  if (!check.ok) {
    if (check.reason.startsWith("FORBIDDEN")) throw new AppError("FORBIDDEN", check.reason.replace("FORBIDDEN: ", ""));
    throw new AppError("CONFLICT", check.reason);
  }
  const match = ORDER_TRANSITIONS[order.status].find((t) => t.to === to && t.actor === actor)!;
  if (actor === "internal" && match.permission && !can(ctx.roles, match.permission)) {
    throw new AppError("FORBIDDEN", `Tu rol no permite ${match.permission}.`);
  }
  // RN-O04: terminales exigen motivo y quedan auditados
  if (TERMINALS.includes(to) && to !== "DELIVERED" && (!note || note.trim().length < 5)) {
    throw new AppError("BUSINESS_RULE", "Las transiciones a REJECTED/CANCELLED requieren un motivo (mínimo 5 caracteres).");
  }

  // RN-I04: reservar stock propio al confirmar; liberar al cancelar
  if (to === "CONFIRMED") await reserveOrderStock(orderId);
  if (to === "CANCELLED") await releaseOrderReservations(orderId);

  await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { status: to } });
    // RN-O01: historial en la misma transacción
    await tx.orderStatusHistory.create({
      data: {
        orderId, fromStatus: order.status, toStatus: to,
        note: note?.trim() || null, changedById: ctx.user.id,
      },
    });
  });

  // RN-U03: auditoría operativa con antes/después
  await writeAudit(ctx, { action: "orders.status_change", entityType: "order", entityId: orderId, companyId: order.companyId, before: { status: order.status }, after: { status: to, note: note?.trim() || null } });

  // RN-O02: notificaciones según preferencias
  const n = notificationForStatus(order.code, to, order.code);
  await notifyCompany(order.companyId, { type: n.type, title: n.title, body: n.body, entityType: "order", entityId: orderId });
  if (to === "SUBMITTED") {
    await notifyAdmins({ type: "ORDER_RECEIVED", title: "Nueva solicitud de pedido", body: `La empresa envió el pedido ${order.code}.` , entityType: "order", entityId: orderId });
  }

  return { code: order.code, status: to };
}

export async function listOrdersAdmin(ctx: SessionContext, filters?: { status?: OrderStatus; companyId?: string }): Promise<Array<Pick<OrderAdminView, "id" | "code" | "status" | "origin" | "companyName" | "total" | "currencyCode" | "createdAt">>> {
  const orders = await prisma.order.findMany({
    where: {
      deletedAt: null,
      ...(filters?.status ? { status: filters.status } : {}),
      ...(filters?.companyId ? { companyId: filters.companyId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { company: { select: { tradeName: true, legalName: true } } },
  });
  return orders.map((o) => ({
    id: o.id, code: o.code, status: o.status, origin: o.origin,
    companyName: o.company.tradeName ?? o.company.legalName, currencyCode: o.currencyCode,
    total: Number(o.total), createdAt: o.createdAt,
    taxTotal: Number(o.taxTotal), subtotal: Number(o.subtotal),
    volumeM3: Number(o.volumeM3), weightKg: Number(o.weightKg),
    customerNotes: o.customerNotes,
    items: [], history: [], availableTransitions: [],
  }));
}

/** Detalle para admin o para el cliente (company-scoped), con transiciones disponibles. */
export async function getOrderDetailView(ctx: SessionContext, orderId: string): Promise<OrderAdminView> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      company: { select: { tradeName: true, legalName: true } },
      items: { orderBy: { createdAt: "asc" } },
      statusHistory: { orderBy: { createdAt: "asc" }, include: { changedBy: { select: { name: true } } } },
    },
  });
  if (!order) throw new AppError("NOT_FOUND", "El pedido no existe.");
  const internal = isInternal(ctx);
  if (!internal) assertCompanyAccess(ctx, order.companyId);

  const actor: Actor = internal ? "internal" : "customer";
  const availableTransitions = (ORDER_TRANSITIONS[order.status] ?? [])
    .filter((t) => t.actor === actor && (!t.permission || !internal || can(ctx.roles, t.permission)))
    .map((t) => ({ to: t.to, label: TRANSITION_LABELS[t.to] ?? t.to, needsReason: ["REJECTED", "CANCELLED"].includes(t.to), reasonLabel: "Motivo" }));

  return {
    id: order.id, code: order.code, status: order.status, origin: order.origin,
    companyName: order.company.tradeName ?? order.company.legalName, currencyCode: order.currencyCode,
    subtotal: Number(order.subtotal), taxTotal: Number(order.taxTotal), total: Number(order.total),
    volumeM3: Number(order.volumeM3), weightKg: Number(order.weightKg),
    createdAt: order.createdAt, customerNotes: order.customerNotes,
    items: order.items.map((i) => ({
      id: i.id, sku: i.skuSnapshot, name: i.nameSnapshot, unitType: i.unitType,
      unitsPerPack: i.unitsPerPack, quantity: Number(i.quantity),
      unitPrice: Number(i.unitPrice), lineTotal: Number(i.lineTotal),
    })),
    history: order.statusHistory.map((h) => ({
      id: h.id, fromStatus: h.fromStatus, toStatus: h.toStatus,
      note: h.note, changedByName: h.changedBy?.name ?? null, createdAt: h.createdAt,
    })),
    availableTransitions,
  };
}
