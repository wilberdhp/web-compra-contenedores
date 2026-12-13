"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";

/**
 * Server Action del formulario de contacto (RF-18).
 * Valida con Zod en el límite de entrada y persiste en ContactMessage;
 * el equipo comercial la atiende desde el panel (Fase 7).
 */
const contactSchema = z.object({
  name: z.string().trim().min(3, "Ingresa tu nombre completo").max(120),
  email: z.string().trim().email("Correo electrónico inválido").max(160),
  company: z.string().trim().max(160).optional().or(z.literal("")),
  country: z.string().trim().max(80).optional().or(z.literal("")),
  message: z.string().trim().min(10, "Cuéntanos qué necesitas abastecer (mínimo 10 caracteres)").max(2000),
});

export type ContactResult = { ok: true } | { ok: false; error: string; fields?: Record<string, string> };

export async function sendContactMessage(_prev: unknown, formData: FormData): Promise<ContactResult> {
  const parsed = contactSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    company: formData.get("company") ?? "",
    country: formData.get("country") ?? "",
    message: formData.get("message"),
  });

  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fields[key]) fields[key] = issue.message;
    }
    return { ok: false, error: "Revisa los campos marcados.", fields };
  }

  try {
    await prisma.contactMessage.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        company: parsed.data.company || null,
        subject: "Consulta comercial desde el sitio",
        message: parsed.data.message,
      },
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error("contacto: no se pudo guardar el mensaje", error);
    return { ok: false, error: "No se pudo enviar la consulta. Intenta nuevamente en unos minutos." };
  }
}
