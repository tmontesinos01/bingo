import { VARIANTS, type PatternId, type Variant } from "./variants";
import { PATTERNS, requiredGroups } from "./patterns";

export type MarkingMode = "manual" | "auto";

export interface ClaimInput {
  variant: Variant;
  pattern: PatternId;
  /** Contenido del cartón (0 = hueco o LIBRE). */
  cells: number[];
  /** Números marcados por el jugador (ignorado en marcado automático). */
  marked: number[];
  /** Números cantados hasta la bola del reclamo, inclusive. */
  drawn: number[];
  marking: MarkingMode;
}

export interface ClaimResult {
  valid: boolean;
  /** Motivo comprensible para mostrarle al jugador. */
  reason?: string;
  /** Índices de celda que componen el patrón ganador (para resaltar). */
  winningCells?: number[];
}

const ROW_LABELS = ["primera", "segunda", "tercera", "cuarta", "quinta"];

function describeCell(variant: Variant, cellsIndex: number): string {
  const cols = VARIANTS[variant].cols;
  const row = Math.floor(cellsIndex / cols);
  const col = cellsIndex % cols;
  return `${col + 1}ª columna, ${ROW_LABELS[row] ?? `${row + 1}ª`} fila`;
}

/** Índices de celda que faltan para cumplir el patrón con `satisfied`. */
export function missingCells(
  variant: Variant,
  pattern: PatternId,
  cells: number[],
  satisfied: Set<number>,
): number[] {
  const groups = requiredGroups(variant, pattern, cells);
  const def = PATTERNS[pattern];
  const full = groups.filter((g) => g.every((i) => satisfied.has(i)));
  if (full.length >= def.groupsRequired) return [];

  const needed = def.groupsRequired - full.length;
  // Contamos cuánto falta por grupo incompleto y proponemos los más cercanos.
  const partial = groups
    .filter((g) => !g.every((i) => satisfied.has(i)))
    .map((g) => g.filter((i) => !satisfied.has(i)));
  partial.sort((a, b) => a.length - b.length);
  const out: number[] = [];
  for (let i = 0; i < Math.min(needed, partial.length); i++) out.push(...partial[i]);
  return out;
}

/**
 * ¿Un cartón ya cumple el patrón? `satisfied` contiene los índices de celda
 * que cuentan como completas (dibujado, marcado en modo manual o LIBRE).
 */
export function patternSatisfied(
  variant: Variant,
  pattern: PatternId,
  cells: number[],
  satisfied: Set<number>,
): boolean {
  const def = PATTERNS[pattern];
  const groups = requiredGroups(variant, pattern, cells);
  return groups.filter((g) => g.every((i) => satisfied.has(i))).length >= def.groupsRequired;
}

/** Índices de celda que forman los grupos ganadores (unión de los elegidos). */
export function winningCellsOf(
  variant: Variant,
  pattern: PatternId,
  cells: number[],
  satisfied: Set<number>,
): number[] {
  const def = PATTERNS[pattern];
  const groups = requiredGroups(variant, pattern, cells).filter((g) => g.every((i) => satisfied.has(i)));
  return [...new Set(groups.slice(0, def.groupsRequired).flat())].sort((a, b) => a - b);
}

/**
 * Evalúa un reclamo en el servidor.
 * `drawn` = historial oficial hasta la bola del reclamo (claim_seq), inclusive.
 */
export function evaluateClaim(input: ClaimInput): ClaimResult {
  const { variant, pattern, cells, marked, drawn, marking } = input;
  const def = PATTERNS[pattern];
  const cfg = VARIANTS[variant];
  if (!cfg.patterns.includes(pattern)) {
    return { valid: false, reason: "Ese objetivo no es de esta partida." };
  }

  const drawnSet = new Set(drawn);
  const markedSet = new Set(marked);
  const satisfied = new Set<number>();

  cells.forEach((n, i) => {
    if (n === 0) {
      if (i === cfg.freeCenter) satisfied.add(i); // LIBRE siempre cuenta
      return;
    }
    if (marking === "auto" ? drawnSet.has(n) : markedSet.has(n)) satisfied.add(i);
  });

  // En marcado manual, una marca sobre un número que todavía no salió no vale.
  if (marking === "manual") {
    for (const n of markedSet) {
      if (n > 0 && cells.includes(n) && !drawnSet.has(n)) {
        return { valid: false, reason: `El ${n} está marcado pero todavía no salió.` };
      }
    }
  }

  if (patternSatisfied(variant, pattern, cells, satisfied)) {
    return { valid: true, winningCells: winningCellsOf(variant, pattern, cells, satisfied) };
  }

  const missing = missingCells(variant, pattern, cells, satisfied);
  if (missing.length === 0) {
    return { valid: false, reason: `Todavía no completaste ${def.objetivo} en este cartón.` };
  }
  const first = missing[0];
  const where = describeCell(variant, first);
  return {
    valid: false,
    reason:
      marking === "manual"
        ? `Te falta el ${cells[first]} (${where}) para ${def.objetivo}.`
        : `Todavía no salió el ${cells[first]} (${where}) para ${def.objetivo}.`,
  };
}

/** ¿Este cartón, solo, ya puede cantar? Sirve para habilitar el botón. */
export function cardCanClaim(
  variant: Variant,
  pattern: PatternId,
  cells: number[],
  marked: number[],
  marking: MarkingMode,
): boolean {
  const result = evaluateClaim({ variant, pattern, cells, marked, drawn: marked, marking });
  // Pasamos `drawn = marked` porque en el cliente sólo dejamos marcar números cantados;
  // la verificación real la hace el servidor con el historial oficial.
  return result.valid;
}
