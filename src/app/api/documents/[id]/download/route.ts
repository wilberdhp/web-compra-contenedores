import { getSessionContext } from "@/lib/session";
import { readDocumentFile } from "@/modules/documents/service";
import { AppError } from "@/lib/errors";

/**
 * Descarga de documentos con acceso controlado (criterio F6):
 * CUSTOMER → solo la empresa dueña; INTERNAL → solo roles con documents.read.
 */

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getSessionContext();
  if (!ctx) return new Response("No autenticado", { status: 401 });
  try {
    const file = await readDocumentFile(ctx, id);
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        "content-type": file.mime,
        // Fase 10 (auditoría): los archivos bajan SIEMPRE como adjunto — evita XSS
        // por HTML/SVG subidos y servidos inline desde el mismo origen; nosniff
        // impide que el navegador "adivine" un tipo ejecutable.
        "content-disposition": `attachment; filename="${encodeURIComponent(file.name)}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof AppError) {
      // Criterio F9 / RN-D02: cualquier fallo de acceso o existencia → 404 uniforme,
      // sin revelar si el documento existe para otra empresa.
      return new Response("Documento no disponible.", { status: 404 });
    }
    return new Response("Error interno", { status: 500 });
  }
}
