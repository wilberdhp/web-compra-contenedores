import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Ingresar" };

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <h1 className="text-2xl font-bold">Ingresar a Andinex</h1>
      <p className="mt-1 text-muted">Accede al portal privado de tu empresa con tus credenciales.</p>
      <Suspense>
        <LoginForm />
      </Suspense>
      <p className="mt-4 text-center text-xs text-muted">
        Sesiones gestionadas por Better Auth (cookies httpOnly, sesiones en base de datos).
      </p>
    </main>
  );
}
