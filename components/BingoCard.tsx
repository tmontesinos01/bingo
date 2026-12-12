"use client";

import { useCallback, useRef, type CSSProperties } from "react";
import { VARIANTS, type Variant } from "@/lib/bingo/variants";
import { LibreStamp } from "./Ornaments";

export interface BingoCardProps {
  variant: Variant;
  cells: number[];
  /** Índices de celda marcados. */
  marked: Set<number>;
  /** Números ya cantados. */
  drawn: Set<number>;
  /** Marcado manual: tocar gira la ficha. */
  onToggle?: (index: number) => void;
  /** Índices del patrón ganador (para resaltar). */
  winning?: Set<number>;
  /** Animación de celebración en curso. */
  celebrating?: boolean;
  disabled?: boolean;
  label?: string;
}

export default function BingoCard({
  variant,
  cells,
  marked,
  drawn,
  onToggle,
  winning,
  celebrating = false,
  disabled = false,
  label,
}: BingoCardProps) {
  const cfg = VARIANTS[variant];
  const tilesRef = useRef<(HTMLButtonElement | null)[]>([]);

  const moverFoco = useCallback(
    (index: number, delta: number) => {
      const total = cfg.rows * cfg.cols;
      let next = index;
      for (let paso = 0; paso < total; paso++) {
        next = (next + delta + total) % total;
        const el = tilesRef.current[next];
        if (el && !el.disabled) {
          el.focus();
          break;
        }
      }
    },
    [cfg.rows, cfg.cols],
  );

  return (
    <div
      className={`carton carton--${variant}${celebrating ? " celebrando" : ""}`}
      role="group"
      aria-label={label ?? "Tu cartón"}
    >
      {cfg.header?.map((letra) => (
        <div key={letra} className="carton__header" aria-hidden="true">
          {letra}
        </div>
      ))}
      {cells.map((n, i) => {
        const row = Math.floor(i / cfg.cols);
        const col = i % cfg.cols;
        if (n === 0) {
          if (i === cfg.freeCenter) {
            return (
              <div key={i} className="libre" aria-label="Casillero libre">
                <LibreStamp />
              </div>
            );
          }
          return <div key={i} className="hueco" aria-hidden="true" />;
        }
        const marcada = marked.has(i);
        const cantada = drawn.has(n);
        const ganadora = winning?.has(i) ?? false;
        return (
          <button
            key={i}
            ref={(el) => {
              tilesRef.current[i] = el;
            }}
            type="button"
            className={[
              "tile",
              marcada ? "tile--marcada" : "",
              cantada && !marcada ? "tile--cantable" : "",
              ganadora ? "tile--ganadora" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ "--onda": row + col } as CSSProperties}
            aria-pressed={marcada}
            aria-label={`${n}, fila ${row + 1} columna ${col + 1}${marcada ? ", marcado" : cantada ? ", salió" : ""}`}
            disabled={disabled || !onToggle}
            tabIndex={0}
            onClick={() => onToggle?.(i)}
            onKeyDown={(e) => {
              const movimientos: Record<string, number> = {
                ArrowRight: 1,
                ArrowLeft: -1,
                ArrowDown: cfg.cols,
                ArrowUp: -cfg.cols,
              };
              if (e.key in movimientos) {
                e.preventDefault();
                moverFoco(i, movimientos[e.key]);
              }
            }}
          >
            <span className="tile__inner">
              <span className="tile__cara">{n}</span>
              <span className="tile__dorso">
                <span className="tile__check" aria-hidden="true">
                  <svg viewBox="0 0 40 40">
                    {/* mancha de tinta + tilde */}
                    <path
                      d="M20 4c6.5-1.5 14.5 2 15.5 9.5C37 21 36 30 28.5 33.5 21 37 8 36.5 5.5 27.5 3 18.5 9 6.5 20 4Z"
                      fill="var(--lima)"
                      stroke="var(--tinta)"
                      strokeWidth="1.4"
                    />
                    <path
                      d="M11 21l6 6 12-13"
                      fill="none"
                      stroke="var(--tinta)"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span className="nro">{n}</span>
                <span className="bingo-txt">BINGO</span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
