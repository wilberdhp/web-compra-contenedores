"use server";

import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/session";
import { can } from "@/lib/permissions";
import {
  convertCartToOrder, convertCartToQuotation, convertContainerToOrder,
  convertContainerToQuotation, ConversionError,
} from "@/modules/conversions/service";

/**
 * Server Actions de conversión (RN-K04). Cada formulario lleva un
 * idempotencyKey oculto generado al renderizar: un doble envío o reintento del
 * mismo formulario devuelve el resultado original sin duplicar.
 */

function errBack(back: string, message: string): never {
  redirect(`${back}?err=${encodeURIComponent(message)}`);
}
function okBack(back: string, message: string): never {
  redirect(`${back}?ok=${encodeURIComponent(message)}`);
}

async function requireConversionSession(back: string) {
  const ctx = await getSessionContext();
  if (!ctx) redirect(`/login?next=${encodeURIComponent(back)}`);
  return ctx;
}

function handle(e: unknown, back: string): never {
  if (e instanceof ConversionError) errBack(back, e.message);
  throw e;
}

export async function requestQuotationFromCartAction(formData: FormData): Promise<void> {
  const back = "/portal/carrito";
  const ctx = await requireConversionSession(back);
  const key = String(formData.get("idempotencyKey") ?? "");
  if (!key) errBack(back, "Falta la clave de idempotencia.");
  try {
    const q = await convertCartToQuotation(ctx, key);
    okBack(`/portal/cotizaciones/${q.id}`, `Solicitud de cotización ${q.code} enviada (RN-K04).`);
  } catch (e) {
    handle(e, back);
  }
}

export async function submitCartOrderAction(formData: FormData): Promise<void> {
  const back = "/portal/carrito";
  const ctx = await requireConversionSession(back);
  const key = String(formData.get("idempotencyKey") ?? "");
  if (!key) errBack(back, "Falta la clave de idempotencia.");
  const addressId = String(formData.get("deliveryAddressId") ?? "") || null;
  const notes = String(formData.get("customerNotes") ?? "") || null;
  try {
    const o = await convertCartToOrder(ctx, key, addressId, notes);
    okBack(`/portal/pedidos/${o.id}`, `Pedido ${o.code} enviado (estado SUBMITTED).`);
  } catch (e) {
    handle(e, back);
  }
}

export async function requestQuotationFromContainerAction(formData: FormData): Promise<void> {
  const containerId = String(formData.get("containerId") ?? "");
  const back = `/portal/contenedores/${containerId}`;
  const ctx = await requireConversionSession(back);
  const key = String(formData.get("idempotencyKey") ?? "");
  if (!key) errBack(back, "Falta la clave de idempotencia.");
  try {
    const q = await convertContainerToQuotation(ctx, containerId, key);
    okBack(`/portal/cotizaciones/${q.id}`, `Solicitud de cotización ${q.code} enviada desde el contenedor.`);
  } catch (e) {
    handle(e, back);
  }
}

export async function submitContainerOrderAction(formData: FormData): Promise<void> {
  const containerId = String(formData.get("containerId") ?? "");
  const back = `/portal/contenedores/${containerId}`;
  const ctx = await requireConversionSession(back);
  const key = String(formData.get("idempotencyKey") ?? "");
  if (!key) errBack(back, "Falta la clave de idempotencia.");
  const addressId = String(formData.get("deliveryAddressId") ?? "") || null;
  try {
    const o = await convertContainerToOrder(ctx, containerId, key, addressId);
    okBack(`/portal/pedidos/${o.id}`, `Pedido ${o.code} enviado (origen contenedor comercial).`);
  } catch (e) {
    handle(e, back);
  }
}

// guardia de permiso para UI: mostrar botones solo con permiso
export async function canUseContainers(): Promise<boolean> {
  const ctx = await getSessionContext();
  return !!ctx && can(ctx.roles, "containers.use");
}
