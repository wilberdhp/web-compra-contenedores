import type { Metadata } from "next";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = { title: "Contacto comercial" };

export default function ContactPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <h1 className="text-2xl font-bold">Contacto comercial</h1>
      <p className="mt-1 text-muted">Respondemos consultas de abastecimiento en menos de 24 horas hábiles.</p>
      <ContactForm />
    </main>
  );
}
