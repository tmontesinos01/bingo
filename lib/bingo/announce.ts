import type { PatternId, Variant } from "./variants";
import { PATTERNS } from "./patterns";

/** "B-12" para 75 bolas (por columna); el número a secas en 80 y 90. */
export function formatBall(variant: Variant, number: number): string {
  if (variant !== 75) return String(number);
  const letter = "BINGO"[Math.min(4, Math.floor((number - 1) / 15))];
  return `${letter}-${number}`;
}

/** "90 bolas · Ganás con dos filas del mismo cartón" */
export function goalText(variant: Variant, pattern: PatternId): string {
  const v = variant === 80 ? "80 (rápida)" : `${variant}`;
  return `${v} bolas · Ganás con ${PATTERNS[pattern].objetivo}`;
}

export function claimButtonText(pattern: PatternId): string {
  return PATTERNS[pattern].canto;
}

export function winStamp(pattern: PatternId): string {
  return PATTERNS[pattern].sello;
}
