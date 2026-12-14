/**
 * Cola de trabajos (RN-Q03: PDF por worker, cola `pdf`).
 * En producción (docker-compose: redis) corre sobre BullMQ; si Redis no está
 * disponible o el paquete no está instalado, usa un worker EN PROCESO serial
 * con la misma semántica de encolado — suficiente para esta instancia.
 */

export interface PdfJob {
  kind: "QUOTATION";
  refId: string;
}

type Handler = (job: PdfJob) => Promise<void>;

const handlers = new Map<string, Handler>();
const pending: PdfJob[] = [];
let draining = false;
let mode: "bullmq" | "inprocess" | "idle" = "idle";

async function tryInitBullMq(): Promise<boolean> {
  const REDIS_URL = process.env.REDIS_URL;
  if (!REDIS_URL) return false;
  try {
    // Adapter opcional: requiere `bun add bullmq ioredis` y Redis activo.
    // createRequire evita que el bundler intente resolver 'bullmq' en build.
    const { createRequire } = await import("node:module");
    const req = createRequire(import.meta.url);
    const mod = req("bullmq") as { Queue: unknown; Worker: unknown };
    const { Queue, Worker } = mod as { Queue: unknown; Worker: unknown };
    const queue = new (Queue as new (name: string, opts: { connection?: unknown }) => { add: (name: string, data: PdfJob) => Promise<unknown> })("pdf", { connection: { url: REDIS_URL } });
    new (Worker as new (name: string, processor: (job: { data: PdfJob }) => Promise<void>, opts: { connection?: unknown }) => unknown)(
      "pdf",
      async (job) => {
        const h = handlers.get(job.data.kind);
        if (h) await h(job.data);
      },
      { connection: { url: REDIS_URL } },
    );
    mode = "bullmq";
    return true;
  } catch {
    return false;
  }
}

async function drainInProcess(): Promise<void> {
  if (draining) return;
  draining = true;
  while (pending.length > 0) {
    const job = pending.shift();
    if (!job) break;
    const h = handlers.get(job.kind);
    if (!h) continue;
    try {
      await h(job);
    } catch (e) {
      console.error(`[pdf-queue] job ${job.kind}/${job.refId} falló:`, e instanceof Error ? e.message : e);
    }
  }
  draining = false;
}

export function registerPdfHandler(kind: PdfJob["kind"], handler: Handler): void {
  handlers.set(kind, handler);
}

/** Encola un trabajo de PDF y devuelve el modo efectivo (para audit/log). */
export async function enqueuePdf(job: PdfJob): Promise<"bullmq" | "inprocess"> {
  if (mode === "idle") {
    const ok = await tryInitBullMq();
    if (!ok) mode = "inprocess";
  }
  if (mode === "bullmq") return "bullmq";
  pending.push(job);
  void drainInProcess();
  return "inprocess";
}
