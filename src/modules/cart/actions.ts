"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getSessionContext } from "@/lib/session";
import { can } from "@/lib/permissions";
import { addLine, clearCart, removeLine, updateLine, CartError } from "@/modules/cart/service";

/**
 * Server Actions del carrito: sesión obligatoria, permiso carts.use,
 * propiedad verificada en el servicio (anti-IDOR) y errores campo a campo
 * via redirect (?err=) — RN-K03.
 */

async function requireCartSession(backPath: string) {
  const ctx = await getSessionContext();
  if (!ctx) redirect(`/login?next=${encodeURIComponent(backPath)}`);
  if (!can(ctx.roles, "carts.use")) {
    redirect(`${backPath}?err=${encodeURIComponent("403 — Tu rol no permite usar el carrito mayorista.")}`);
  }
  return ctx;
}

const addSchema = z.object({
  productId: z.string().min(1),
  unitType: z.enum(["UNIT", "BOX", "PACKAGE", "BULK"]),
  quantity: z.coerce.number().min(0.001, "Cantidad inválida"),
  back: z.string().default("/portal/carrito"),
});

export async function addToCart(formData: FormData): Promise<void> {
  const parsed = addSchema.safeParse(Object.fromEntries(formData.entries()));
  const back = parsed.success ? parsed.data.back : "/portal/carrito";
  const ctx = await requireCartSession(back);
  if (!parsed.success) redirect(`${back}?err=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Datos inválidos")}`);

  try {
    await addLine(ctx, parsed.data.productId, parsed.data.unitType, parsed.data.quantity);
  } catch (e) {
    if (e instanceof CartError) redirect(`/portal/carrito?err=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect("/portal/carrito?ok=Producto agregado al carrito.");
}

export async function updateCartItem(formData: FormData): Promise<void> {
  const back = "/portal/carrito";
  const ctx = await requireCartSession(back);
  const itemId = String(formData.get("itemId") ?? "");
  const quantity = Number(formData.get("quantity"));
  if (!itemId || !Number.isFinite(quantity) || quantity <= 0) {
    redirect(`${back}?err=${encodeURIComponent("Cantidad inválida.")}`);
  }
  try {
    await updateLine(ctx, itemId, quantity);
  } catch (e) {
    if (e instanceof CartError) redirect(`${back}?err=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`${back}?ok=Cantidad actualizada (precio y totales recalculados en servidor).`);
}

export async function removeCartItem(formData: FormData): Promise<void> {
  const back = "/portal/carrito";
  const ctx = await requireCartSession(back);
  try {
    await removeLine(ctx, String(formData.get("itemId") ?? ""));
  } catch (e) {
    if (e instanceof CartError) redirect(`${back}?err=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`${back}?ok=Línea eliminada.`);
}

export async function clearCartAction(): Promise<void> {
  const back = "/portal/carrito";
  const ctx = await requireCartSession(back);
  await clearCart(ctx);
  redirect(`${back}?ok=Carrito vaciado.`);
}
