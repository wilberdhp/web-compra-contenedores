import { NextResponse, type NextRequest } from "next/server";

/**
 * Comprobación BARATA de presencia de cookie de sesión para rutas privadas.
 * La autorización real (RBAC + pertenencia por empresa) ocurre en servidor
 * (layouts/páginas/servicios) — el middleware nunca decide permisos.
 */
const PROTECTED_PREFIXES = ["/portal", "/admin"];
const SESSION_COOKIE = "better-auth.session_token";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const needsAuth = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
  if (!needsAuth) return NextResponse.next();

  const hasSession = request.cookies.has(SESSION_COOKIE);
  if (!hasSession) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/portal/:path*", "/admin/:path*"],
};
