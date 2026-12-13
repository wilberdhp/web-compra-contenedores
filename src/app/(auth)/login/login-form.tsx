"use client";

import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { signIn } from "@/lib/auth-client";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/portal";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const { error } = await signIn.email({ email, password, callbackURL: next });
    if (error) {
      setError(
        error.status === 401
          ? "Correo o contraseña incorrectos."
          : "No se pudo iniciar sesión. Verifica tu conexión e intenta nuevamente.",
      );
      setPending(false);
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="panel mt-6">
      <div className="field">
        <label htmlFor="email">Correo electrónico</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@empresa.com"
        />
      </div>
      <div className="field">
        <label htmlFor="password">Contraseña</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
        />
      </div>

      {error ? <p className="form-error mb-3">{error}</p> : null}

      <button className="btn btn-primary w-full" type="submit" disabled={pending}>
        {pending ? "Ingresando…" : "Ingresar"}
      </button>

      <p className="mt-4 text-center text-sm text-muted">
        ¿Sin cuenta?{" "}
        <Link href="/registro" className="font-semibold text-primary">
          Registra tu empresa
        </Link>
      </p>
    </form>
  );
}
