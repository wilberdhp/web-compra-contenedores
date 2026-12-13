"use client";

import { useActionState } from "react";
import { sendContactMessage } from "@/modules/store/actions/contact";

export function ContactForm() {
  const [state, action, pending] = useActionState(sendContactMessage, null);

  return (
    <form action={action} className="panel mt-8">
      <div className="grid gap-x-4 md:grid-cols-2">
        <div className="field">
          <label htmlFor="name">Nombre y apellido</label>
          <input id="name" name="name" required placeholder="Tu nombre" />
          {state && !state.ok && state.fields?.name ? <p className="form-error">{state.fields.name}</p> : null}
        </div>
        <div className="field">
          <label htmlFor="email">Correo electrónico</label>
          <input id="email" name="email" type="email" required placeholder="tu@empresa.com" />
          {state && !state.ok && state.fields?.email ? <p className="form-error">{state.fields.email}</p> : null}
        </div>
        <div className="field">
          <label htmlFor="company">Empresa</label>
          <input id="company" name="company" placeholder="Razón comercial" />
        </div>
        <div className="field">
          <label htmlFor="country">País</label>
          <select id="country" name="country" defaultValue="Argentina">
            {["Argentina", "Chile", "Uruguay", "Paraguay", "Bolivia", "Otro"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="message">¿Qué necesitas abastecer?</label>
        <textarea id="message" name="message" rows={4} required placeholder="Categorías, cantidades estimadas, destino…" />
        {state && !state.ok && state.fields?.message ? <p className="form-error">{state.fields.message}</p> : null}
      </div>

      {state?.ok ? (
        <p className="form-ok">✅ Consulta enviada — el equipo comercial responde en menos de 24 h hábiles.</p>
      ) : null}
      {state && !state.ok ? <p className="form-error">{state.error}</p> : null}

      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "Enviando…" : "Enviar consulta"}
      </button>
    </form>
  );
}
