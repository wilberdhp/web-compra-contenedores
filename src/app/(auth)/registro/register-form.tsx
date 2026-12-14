"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useTransition } from "react";
import { signUp } from "@/lib/auth-client";
import { registerCompany } from "@/modules/portal/company/actions";

/**
 * RF-08: alta de usuario + empresa (datos fiscales). El usuario queda con sesión
 * iniciada (Better Auth) y la empresa en PENDING hasta aprobación administrativa.
 */
export function RegisterCompanyForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [step, setStep] = useState<"user" | "done">("user");
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const data = new FormData(e.currentTarget);
    const password = String(data.get("password") ?? "");
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    setPending(true);
    const { error: authError } = await signUp.email({
      name: String(data.get("name") ?? ""),
      email: String(data.get("email") ?? ""),
      password,
      callbackURL: "/portal",
    });
    if (authError) {
      const alreadyExists = authError.status === 422 || (authError.message ?? "").toLowerCase().includes("exist");
      setError(
        alreadyExists
          ? "Ese correo ya está registrado. Inicia sesión y completa el registro de empresa desde tu perfil."
          : "No se pudo crear la cuenta. Intenta nuevamente.",
      );
      setPending(false);
      return;
    }
    // Sesión creada → registramos la empresa con el companyId de la sesión
    setStep("done");
    setPending(false);
    startTransition(async () => {
      try {
        await registerCompany(data);
        router.push("/portal");
        router.refresh();
      } catch {
        setError("La cuenta se creó pero no pudimos registrar la empresa (¿taxId duplicado?). Completa los datos desde Mi empresa.");
        setStep("user");
      }
    });
  }

  if (step === "done") {
    return (
      <div className="panel mt-6">
        <p className="form-ok">✅ Cuenta creada y solicitud de empresa enviada (PENDING).</p>
        <p className="mt-2 text-sm text-muted">Redirigiendo a tu portal…</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="panel mt-6">
      <b className="text-[15px]">1 · Usuario</b>
      <div className="mt-2 grid gap-x-5 gap-y-0 md:grid-cols-2">
        <div className="field">
          <label htmlFor="name">Nombre y apellido *</label>
          <input id="name" name="name" required placeholder="Tu nombre" />
        </div>
        <div className="field">
          <label htmlFor="email">Correo electrónico *</label>
          <input id="email" name="email" type="email" required placeholder="tu@empresa.com" />
        </div>
        <div className="field md:col-span-2">
          <label htmlFor="password">Contraseña *</label>
          <input id="password" name="password" type="password" required minLength={8} placeholder="Mínimo 8 caracteres" />
        </div>
      </div>

      <b className="mt-4 block text-[15px]">2 · Datos fiscales de la empresa</b>
      <div className="mt-2 grid gap-x-5 gap-y-0 md:grid-cols-2">
        <div className="field md:col-span-2">
          <label htmlFor="legalName">Razón social *</label>
          <input id="legalName" name="legalName" required placeholder="Comercial Andina S.A." />
        </div>
        <div className="field">
          <label htmlFor="tradeName">Nombre comercial</label>
          <input id="tradeName" name="tradeName" placeholder="Andina" />
        </div>
        <div className="field">
          <label htmlFor="taxId">CUIT / RUT / Tax ID *</label>
          <input id="taxId" name="taxId" required placeholder="30-71234567-9" />
        </div>
        <div className="field">
          <label htmlFor="country">País (ISO-2) *</label>
          <input id="country" name="country" required maxLength={2} placeholder="AR" />
        </div>
        <div className="field">
          <label htmlFor="city">Ciudad</label>
          <input id="city" name="city" placeholder="Buenos Aires" />
        </div>
        <div className="field">
          <label htmlFor="cEmail">Email de la empresa</label>
          <input id="cEmail" name="email" type="email" placeholder="compras@empresa.com" />
        </div>
        <div className="field">
          <label htmlFor="cPhone">Teléfono</label>
          <input id="cPhone" name="phone" placeholder="+54 11 5555-5555" />
        </div>
        <div className="field">
          <label htmlFor="preferredCurrency">Moneda preferida</label>
          <select id="preferredCurrency" name="preferredCurrency" defaultValue="USD">
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="ARS">ARS</option>
            <option value="CLP">CLP</option>
          </select>
        </div>
      </div>

      {error ? <p className="form-error mt-3">{error}</p> : null}

      <button className="btn btn-primary mt-4 w-full" type="submit" disabled={pending}>
        {pending ? "Creando cuenta…" : "Crear cuenta y enviar solicitud"}
      </button>

      <p className="mt-4 text-center text-sm text-muted">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="font-semibold text-primary">Ingresar</Link>
      </p>
    </form>
  );
}
