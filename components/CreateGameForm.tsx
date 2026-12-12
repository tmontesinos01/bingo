"use client";

import { useActionState, useMemo, useState } from "react";
import { crearPartida, type ActionState } from "@/app/actions/games";
import type { PatternId, Variant } from "@/lib/bingo/variants";
import { patternsFor } from "@/lib/bingo/patterns";
import { goalText } from "@/lib/bingo/announce";
import { generateCard } from "@/lib/bingo/cards";
import PatternThumbnail from "@/components/PatternThumbnail";
import BingoCard from "@/components/BingoCard";

let semilla = Math.floor(Math.random() * 1e9);
const rng = () => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31), seedVal());

function seedVal() {
  return semilla / 2 ** 31;
}

export default function CreateGameForm() {
  const [variant, setVariant] = useState<Variant>(90);
  const [pattern, setPattern] = useState<PatternId>("row");
  const [caller, setCaller] = useState<"manual" | "auto">("manual");
  const [state, formAction, pending] = useActionState<ActionState, FormData>(crearPartida, {});

  const patrones = patternsFor(variant);
  const patronActual = patrones.some((p) => p.id === pattern) ? pattern : patrones[0].id;
  const preview = useMemo(() => generateCard(rng, variant), [variant]);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.5rem", alignItems: "start" }}>
      <form action={formAction} className="tarjeta">
        <input type="hidden" name="variant" value={variant} />
        <input type="hidden" name="pattern" value={patronActual} />
        <input type="hidden" name="caller" value={caller} />

        <fieldset style={{ border: 0, padding: 0, margin: "0 0 1rem" }}>
          <legend style={{ fontWeight: 800, marginBottom: "0.5rem" }}>¿Cuántas bolas?</legend>
          <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
            {([75, 80, 90] as Variant[]).map((v) => (
              <button
                key={v}
                type="button"
                className={`btn btn--chico ${v === variant ? "" : "btn--papel"}`}
                aria-pressed={v === variant}
                onClick={() => {
                  setVariant(v);
                  setPattern(patternsFor(v)[0].id);
                }}
              >
                {v === 80 ? "80 (rápida)" : v}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset style={{ border: 0, padding: 0, margin: "0 0 1rem" }}>
          <legend style={{ fontWeight: 800, marginBottom: "0.5rem" }}>¿Con qué se gana?</legend>
          <div style={{ display: "flex", gap: "0.8rem", flexWrap: "wrap" }}>
            {patrones.map((p) => (
              <label
                key={p.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "0.3rem",
                  cursor: "pointer",
                  fontWeight: 700,
                  fontSize: "0.85rem",
                }}
              >
                <input
                  type="radio"
                  name="_patron"
                  checked={patronActual === p.id}
                  onChange={() => setPattern(p.id)}
                  className="sr-only"
                />
                <span
                  style={
                    patronActual === p.id
                      ? { outline: "3px solid var(--naranja)", borderRadius: 10, outlineOffset: 2 }
                      : undefined
                  }
                >
                  <PatternThumbnail variant={variant} pattern={p.id} />
                </span>
                {p.nombre}
              </label>
            ))}
          </div>
          <p className="ayuda" style={{ marginTop: "0.4rem" }}>{goalText(variant, patronActual)}</p>
        </fieldset>

        <div className="campo">
          <label htmlFor="cards_per_player">Cartones por jugador</label>
          <select id="cards_per_player" name="cards_per_player" defaultValue="1">
            <option value="1">1 cartón</option>
            <option value="2">2 cartones</option>
            <option value="3">3 cartones</option>
          </select>
        </div>

        <div className="campo">
          <label htmlFor="marking">¿Quién marca las fichas?</label>
          <select id="marking" name="marking" defaultValue="manual">
            <option value="manual">Manual: cada quien toca sus fichas</option>
            <option value="auto">Automático: se marcan solas al salir la bola</option>
          </select>
        </div>

        <fieldset style={{ border: 0, padding: 0, margin: "0 0 1rem" }}>
          <legend style={{ fontWeight: 800, marginBottom: "0.5rem" }}>¿Quién saca las bolas?</legend>
          <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
            <button
              type="button"
              className={`btn btn--chico ${caller === "manual" ? "" : "btn--papel"}`}
              aria-pressed={caller === "manual"}
              onClick={() => setCaller("manual")}
            >
              Yo las saco (aleatorio)
            </button>
            <button
              type="button"
              className={`btn btn--chico ${caller === "auto" ? "" : "btn--papel"}`}
              aria-pressed={caller === "auto"}
              onClick={() => setCaller("auto")}
            >
              Cantador automático
            </button>
          </div>
        </fieldset>

        {caller === "auto" && (
          <div className="campo">
            <label htmlFor="interval_seconds">Cada cuántos segundos sale una bola</label>
            <select id="interval_seconds" name="interval_seconds" defaultValue="7">
              {[5, 6, 7, 8, 9, 10].map((s) => (
                <option key={s} value={s}>
                  {s} segundos
                </option>
              ))}
            </select>
          </div>
        )}
        {caller === "manual" && <input type="hidden" name="interval_seconds" value="7" />}

        <p className="ayuda" style={{ borderTop: "1px dashed var(--tinta-tenue)", paddingTop: "0.8rem" }}>
          Regla de reclamo: el primer canto pausa el sorteo y hay <strong>5 segundos</strong> para que otros
          canten sobre la misma bola; si hay empate, <strong>la victoria se comparte</strong>.
        </p>

        {state.error && (
          <p className="aviso" role="alert">
            {state.error}
          </p>
        )}
        <button className="btn" type="submit" disabled={pending}>
          {pending ? "Armando la mesa…" : "Crear partida"}
        </button>
      </form>

      <div className="tarjeta">
        <h2 style={{ fontSize: "1.6rem", marginBottom: "0.6rem" }}>Así se ve tu cartón</h2>
        <BingoCard
          variant={variant}
          cells={preview}
          marked={new Set()}
          drawn={new Set()}
          disabled
          label="Vista previa del cartón"
        />
        <p className="ayuda" style={{ marginTop: "0.6rem" }}>
          Cada jugador recibe cartones distintos cuando empieza la partida.
        </p>
      </div>
    </div>
  );
}
