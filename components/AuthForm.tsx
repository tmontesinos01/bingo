"use client";

import { useActionState } from "react";
import { entrar, registrar, type AuthState } from "@/app/actions/auth";

export default function AuthForm({ modo, volver }: { modo: "entrar" | "registro"; volver?: string }) {
  const action = modo === "entrar" ? entrar : registrar;
  const [state, formAction, pending] = useActionState<AuthState, FormData>(action, {});

  return (
    <form action={formAction} noValidate>
      {volver ? <input type="hidden" name="volver" value={volver} /> : null}
      {modo === "registro" && (
        <div className="campo">
          <label htmlFor="alias">¿Cómo te dicen?</label>
          <input id="alias" name="alias" type="text" autoComplete="nickname" required minLength={2} maxLength={24} />
          <span className="ayuda">Es el nombre que ven los demás en la mesa.</span>
        </div>
      )}
      <div className="campo">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="campo">
        <label htmlFor="password">Contraseña</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={modo === "entrar" ? "current-password" : "new-password"}
          required
          minLength={modo === "registro" ? 8 : 1}
        />
        {modo === "registro" && <span className="ayuda">Mínimo 8 caracteres.</span>}
      </div>

      {state.error && (
        <p className="aviso" role="alert">
          {state.error}
        </p>
      )}
      {state.info && (
        <p className="aviso aviso--ok" role="status">
          {state.info}
        </p>
      )}

      <button className="btn" type="submit" disabled={pending || !!state.info}>
        {pending ? "Un toque…" : modo === "entrar" ? "Entrar" : "Crear mi cuenta"}
      </button>
    </form>
  );
}
