"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { signUp } from "@/lib/auth-client";

export function RegisterForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    setPending(true);
    setError(null);
    const { error } = await signUp.email({ name, email, password, callbackURL: "/portal" });
    if (error) {
      const alreadyExists = error.status === 422 || (error.message ?? "").toLowerCase().includes("exist");
      setError(
        alreadyExists
          ? "Ese correo ya está registrado. Inicia sesión o usa otro correo."
          : "No se pudo completar el registro. Intenta nuevamente.",
      );
      setPending(false);
      return;
    }
    setOk(true);
    setPending(false);
    router.push("/portal");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="panel mt-6">
      <div className="field">
        <label htmlFor="name">Nombre y apellido</label>
        <input id="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" />
      </div>
      <div className="field">
        <label htmlFor="email">Correo electrónico</label>
        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@empresa.com" />
      </div>
      <div className="field">
        <label htmlFor="password">Contraseña</label>
        <input id="password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mínimo 8 caracteres" />
      </div>

      {error ? <p className="form-error mb-3">{error}</p> : null}
      {ok ? <p className="form-ok mb-3">✅ Cuenta creada. Bienvenido a Andinex.</p> : null}

      <button className="btn btn-primary w-full" type="submit" disabled={pending}>
        {pending ? "Creando cuenta…" : "Crear cuenta"}
      </button>

      <p className="mt-4 text-center text-sm text-muted">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="font-semibold text-primary">
          Ingresar
        </Link>
      </p>
    </form>
  );
}
