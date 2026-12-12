export type Variant = 75 | 80 | 90;

export type PatternId =
  | "row"
  | "two_rows"
  | "column"
  | "diagonal"
  | "corners"
  | "x"
  | "l"
  | "full";

export interface VariantConfig {
  rows: number;
  cols: number;
  ballMax: number;
  /** [min, max] por columna, por índice de columna. */
  colRanges: [number, number][];
  /** Letras del encabezado (sólo la variante de 75 bolas). */
  header?: string[];
  /** Celda (índice en el array lineal) que es gratis. */
  freeCenter?: number;
  patterns: PatternId[];
}

export const VARIANTS: Record<Variant, VariantConfig> = {
  75: {
    rows: 5,
    cols: 5,
    ballMax: 75,
    colRanges: [
      [1, 15],
      [16, 30],
      [31, 45],
      [46, 60],
      [61, 75],
    ],
    header: ["B", "I", "N", "G", "O"],
    freeCenter: 12,
    patterns: ["row", "column", "diagonal", "corners", "x", "l", "full"],
  },
  90: {
    rows: 3,
    cols: 9,
    ballMax: 90,
    colRanges: [
      [1, 9],
      [10, 19],
      [20, 29],
      [30, 39],
      [40, 49],
      [50, 59],
      [60, 69],
      [70, 79],
      [80, 90],
    ],
    patterns: ["row", "two_rows", "full"],
  },
  80: {
    rows: 4,
    cols: 4,
    ballMax: 80,
    colRanges: [
      [1, 20],
      [21, 40],
      [41, 60],
      [61, 80],
    ],
    patterns: ["row", "full"],
  },
};

export const BINGO_LETTERS = ["B", "I", "N", "G", "O"] as const;

/** Número máximo de bolas de una variante. */
export function ballMax(variant: Variant): number {
  return VARIANTS[variant].ballMax;
}
