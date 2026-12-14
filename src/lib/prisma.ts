import { PrismaClient } from "@prisma/client";

/**
 * Cliente Prisma como singleton (evita conexiones múltiples en dev con HMR).
 * Uso exclusivo en servidor: nunca importar desde componentes cliente.
 * PRISMA_LOG_QUERIES=1 habilita eventos de query (presupuesto de consultas F10):
 * el listener se adjunta con onPrismaQuery() desde los scripts de medición.
 */
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaQueryListeners?: Array<() => void>;
};

function make(): PrismaClient {
  const listeners = globalForPrisma.prismaQueryListeners ?? [];
  const client = process.env.PRISMA_LOG_QUERIES
    ? new PrismaClient({ log: [{ level: "query", emit: "event" } as never] })
    : new PrismaClient();
  if (process.env.PRISMA_LOG_QUERIES) {
    for (const l of listeners) client.$on("query" as never, l as never);
  }
  return client;
}

export const prisma = globalForPrisma.prisma ?? make();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

/** Registra un listener de queries sobre el singleton (para medición de vistas). */
export function onPrismaQuery(listener: () => void): void {
  globalForPrisma.prismaQueryListeners ??= [];
  globalForPrisma.prismaQueryListeners.push(listener);
  if (process.env.PRISMA_LOG_QUERIES) prisma.$on("query" as never, listener as never);
}
