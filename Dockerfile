# ============================================================
# Andinex — Plataforma B2B (Next.js + Bun + Prisma)
# Build multi-stage; la imagen final solo incluye el runtime.
# ============================================================

# ---------- 1) Dependencias ----------
FROM oven/bun:1 AS deps
WORKDIR /app
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile || bun install

# ---------- 2) Build ----------
FROM oven/bun:1 AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# El build valida el formato de DATABASE_URL pero no conecta a la BD.
# En producción, la BD real se pasa por entorno al contenedor de runtime.
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build?schema=public"
ENV BETTER_AUTH_SECRET="build-time-secret-not-used"
RUN bunx prisma generate && bun run build

# ---------- 3) Runtime ----------
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S andinex && adduser -S andinex -G andinex
COPY --from=build --chown=andinex:andinex /app/package.json ./package.json
COPY --from=build --chown=andinex:andinex /app/node_modules ./node_modules
COPY --from=build --chown=andinex:andinex /app/.next ./.next
COPY --from=build --chown=andinex:andinex /app/public ./public
COPY --from=build --chown=andinex:andinex /app/prisma ./prisma
USER andinex
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start"]
