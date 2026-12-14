/**
 * Rate limiting por IP en memoria (Fase 10): ventana deslizante por proceso.
 * Suficiente para una instancia; en producción multi-instancia se mueve a Redis.
 * Límites configurables vía RATE_LIMIT_LOGIN_PER_MINUTE / RATE_LIMIT_PUBLIC_PER_MINUTE.
 */
const buckets = new Map<string, number[]>();

function allow(key: string, limitPerMinute: number, now = Date.now()): boolean {
  const windowMs = 60_000;
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limitPerMinute) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  // poda para no crecer sin límite
  if (buckets.size > 10_000) {
    for (const [k, v] of buckets) {
      if (v.every((t) => now - t >= windowMs)) buckets.delete(k);
    }
  }
  return true;
}

export function rateLimit(request: Request, scope: string, limitPerMinute: number): { ok: boolean; retryAfter: number } {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  const key = `${scope}:${ip}`;
  if (allow(key, limitPerMinute)) return { ok: true, retryAfter: 0 };
  const hits = buckets.get(key) ?? [];
  const now = Date.now();
  const retryAfter = Math.max(1, Math.ceil((hits[0]! + 60_000 - now) / 1000));
  return { ok: false, retryAfter };
}

export function loginLimitPerMinute(): number {
  const n = Number(process.env.RATE_LIMIT_LOGIN_PER_MINUTE);
  return Number.isFinite(n) && n > 0 ? n : 10;
}
