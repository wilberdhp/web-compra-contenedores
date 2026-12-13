import type { Metadata } from "next";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Registro" };

export default function RegisterPage() {
  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <h1 className="text-2xl font-bold">Crear cuenta</h1>
      <p className="mt-1 text-muted">
        Regístrate para acceder al portal B2B. Los datos fiscales de tu empresa y su aprobación se configuran
        con el equipo comercial (Fase 4).
      </p>
      <RegisterForm />
    </main>
  );
}
