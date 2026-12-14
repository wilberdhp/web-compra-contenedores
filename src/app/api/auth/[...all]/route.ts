import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { rateLimit, loginLimitPerMinute } from "@/lib/rate-limit";

/**
 * Route Handlers de Better Auth (login, registro, logout, sesión,
 * verificación y recuperación de contraseña).
 * Fase 10: rate limit por IP en POST (login/registro/recuperación) para
 * frenar fuerza bruta y abuso de registro — 429 con Retry-After.
 */

const base = toNextJsHandler(auth);
const LIMIT = loginLimitPerMinute();

export async function GET(request: Request) {
  return base.GET(request);
}

export async function POST(request: Request) {
  const rl = rateLimit(request, "auth", LIMIT);
  if (!rl.ok) {
    return new Response(
      JSON.stringify({ message: "Demasiados intentos. Espera un momento e inténtalo de nuevo." }),
      {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": String(rl.retryAfter), "x-retry-after": String(rl.retryAfter) },
      },
    );
  }
  return base.POST(request);
}
