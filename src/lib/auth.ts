import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@/lib/prisma";

/**
 * Better Auth con adaptador Prisma (contrato: User/Session/Account/Verification).
 * Flujos habilitados en Fase 2: correo/contraseña con sesiones en BD.
 * Al crear un usuario se le asigna el rol CUSTOMER por defecto (RBAC).
 */
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: { enabled: true },
  // F10: el rate limiting lo aplica nuestro wrapper del route handler
  // (429 + Retry-After estándar por IP, src/lib/rate-limit.ts); el interno de
  // better-auth devolvía 429 con otro formato de cabecera y lo adelantaba.
  rateLimit: { enabled: false },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 días
    updateAge: 60 * 60 * 24, // refresca cada 24 h de uso
  },
  advanced: {
    // Los IDs los genera PostgreSQL/Prisma (uuid) — ver prisma/schema.prisma
    database: { generateId: false },
  },
  trustedOrigins: (process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          try {
            const role = await prisma.role.findUnique({ where: { name: "CUSTOMER" } });
            if (role) {
              await prisma.userRole.create({ data: { userId: String(user.id), roleId: role.id } });
            }
          } catch (error) {
            // No bloquear el registro si el seed aún no cargó los roles
            console.error("No se pudo asignar el rol CUSTOMER:", error);
          }
        },
      },
    },
  },
});
