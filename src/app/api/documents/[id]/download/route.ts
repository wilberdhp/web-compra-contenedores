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
        "content-disposition": `inline; filename="${encodeURIComponent(file.name)}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof AppError) {
      return new Response(e.message, { status: e.status });
    }
    return new Response("Error interno", { status: 500 });
  }
}
