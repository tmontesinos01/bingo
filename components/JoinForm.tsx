"use client";

import { useActionState } from "react";
import { unirme, type ActionState } from "@/app/actions/games";

export default function JoinForm() {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(unirme, {});
  return (
    <form action={formAction}>
      <div className="campo">
        <label htmlFor="code">Código de la mesa</label>
        <input
          id="code"
          name="code"
          type="text"
          inputMode="text"
          autoComplete="off"
          placeholder="ABC123"
          maxLength={8}
          required
          style={{ textTransform: "uppercase", letterSpacing: "0.2em", fontWeight: 800 }}
        />
        <span className="ayuda">Te lo pasa quien creó la partida.</span>
      </div>
      {state.error && (
        <p className="aviso" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn btn--papel" type="submit" disabled={pending}>
        {pending ? "Buscando…" : "Unirme"}
      </button>
    </form>
  );
}
