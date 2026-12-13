import { PrismaClient } from "@prisma/client";

/**
 * Cliente Prisma como singleton (evita conexiones múltiples en dev con HMR).
 * Uso exclusivo en servidor: nunca importar desde componentes cliente.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
