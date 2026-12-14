import type { Metadata } from "next";
import { RegisterCompanyForm } from "./register-form";

export const metadata: Metadata = { title: "Registro" };

export default function RegisterPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12">
      <h1 className="text-2xl font-bold">Crear cuenta B2B</h1>
      <p className="mt-1 text-muted">
        Registra tu usuario y los datos fiscales de tu empresa. La empresa queda en estado <b>PENDING</b> y el
        equipo comercial la aprueba para habilitar precios y compras (RN-C08).
      </p>
      <RegisterCompanyForm />
    </main>
  );
}
