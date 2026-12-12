import { VARIANTS, type Variant, type VariantConfig } from "./variants";
import { intRange, sample, shuffled, type Rng } from "./rng";

/**
 * Un cartón es un array `rows*cols` de números.
 * `0` representa un hueco (90 bolas) o el centro LIBRE (75 bolas).
 */
export type CardCells = number[];

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

function generateColumnCard(rng: Rng, cfg: VariantConfig): CardCells {
  const cells: CardCells = new Array(cfg.rows * cfg.cols).fill(0);
  for (let col = 0; col < cfg.cols; col++) {
    const [min, max] = cfg.colRanges[col];
    const nums = sample(rng, range(min, max), cfg.rows);
    for (let row = 0; row < cfg.rows; row++) {
      cells[row * cfg.cols + col] = nums[row];
    }
  }
  return cells;
}

/**
 * Fila del cartón de 90: 5 posiciones ocupadas de 9.
 * Para facilitar la asignación, las filas se dividen entre las columnas
 * con la restricción de que cada columna reciba 1 a 3 celdas.
 */
function generate90Shape(rng: Rng): boolean[] {
  // Cantidad de celdas por columna; suman 15, entre 1 y 3 cada una.
  // Y por fila: 5 celdas (3 filas × 5 = 15).
  for (let attempt = 0; attempt < 500; attempt++) {
    const counts = new Array<number>(9).fill(1); // al menos una por columna
    let remaining = 15 - 9;
    while (remaining > 0) {
      const col = intRange(rng, 0, 8);
      if (counts[col] < 3) {
        counts[col]++;
        remaining--;
      }
    }

    const cells = new Array<boolean>(27).fill(false);
    const rowUsed = [0, 0, 0];
    let ok = true;
    // Columnas con más celdas primero (3 → 1), asignan filas disponibles.
    const colOrder = shuffled(rng, range(0, 8)).sort((a, b) => counts[b] - counts[a]);
    for (const col of colOrder) {
      const freeRows = [0, 1, 2].filter((r) => rowUsed[r] < 5 && !cells[r * 9 + col]);
      if (freeRows.length < counts[col]) {
        ok = false;
        break;
      }
      for (const r of sample(rng, freeRows, counts[col])) {
        cells[r * 9 + col] = true;
        rowUsed[r]++;
      }
    }
    if (ok && rowUsed.every((n) => n === 5)) return cells;
  }
  throw new Error("No se pudo generar la forma del cartón de 90 bolas");
}

export function generateCard(rng: Rng, variant: Variant): CardCells {
  const cfg = VARIANTS[variant];
  if (variant === 90) {
    const shape = generate90Shape(rng);
    const cells: CardCells = new Array(27).fill(0);
    for (let col = 0; col < 9; col++) {
      const rows = [0, 1, 2].filter((r) => shape[r * 9 + col]);
      const [min, max] = cfg.colRanges[col];
      const nums = sample(rng, range(min, max), rows.length).sort((a, b) => a - b);
      rows.forEach((r, i) => (cells[r * 9 + col] = nums[i]));
    }
    return cells;
  }
  const cells = generateColumnCard(rng, cfg);
  if (cfg.freeCenter !== undefined) cells[cfg.freeCenter] = 0;
  return cells;
}

export function cardSignature(cells: CardCells): string {
  return cells.join("-");
}

/** Todos los números del cartón (sin huecos ni LIBRE). */
export function cardNumbers(cells: CardCells): number[] {
  return cells.filter((n) => n > 0);
}

/** Celdas cuyo número está dentro de `drawn` (o es LIBRE). */
export function drawableSet(cells: CardCells, drawn: Set<number>): Set<number> {
  const s = new Set<number>();
  cells.forEach((n, i) => {
    if (n === 0 || drawn.has(n)) s.add(i);
  });
  return s;
}
