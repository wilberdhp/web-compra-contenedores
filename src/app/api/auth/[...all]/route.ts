import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

/**
 * Route Handlers de Better Auth (login, registro, logout, sesión,
 * verificación y recuperación de contraseña).
 */
export const { GET, POST } = toNextJsHandler(auth);
