import { VARIANTS, type PatternId, type Variant } from "./variants";

/**
 * Un patrón se describe como un conjunto de "grupos" de índices de celda más
 * `groupsRequired`: cuántos grupos hay que completar en el mismo cartón.
 * La celda LIBRE (0) y los huecos cuenta según lo que devuelva el llamador:
 * la LIBRE se trata como siempre marcada; los huecos nunca entran en los grupos.
 */
export interface PatternDef {
  id: PatternId;
  /** Etiqueta corta para la configuración y las miniaturas. */
  nombre: string;
  /** Texto del objetivo en lenguaje claro. */
  objetivo: string;
  /** Texto del botón de reclamo. */
  canto: string;
  /** Texto del sello de victoria. */
  sello: string;
  groupsRequired: number;
  groups(variant: Variant): number[][];
  /** Un grupo de ejemplo para dibujar la miniatura del patrón. */
  thumbnailGroup(variant: Variant): number[];
}

const idx = (r: number, c: number, cols: number) => r * cols + c;

function rowGroups(rows: number, cols: number): number[][] {
  return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => idx(r, c, cols)).filter((i) => i < rows * cols));
}

function colGroups(rows: number, cols: number): number[][] {
  return Array.from({ length: cols }, (_, c) => Array.from({ length: rows }, (_, r) => idx(r, c, cols)));
}

/** Celdas con número (excluye huecos del cartón de 90). */
export function numberedCells(cells: number[]): number[] {
  const out: number[] = [];
  cells.forEach((n, i) => {
    if (n > 0) out.push(i);
  });
  return out;
}

/** En 90, los huecos no forman parte de los grupos: se filtran. */
function withoutHoles(cells: number[], group: number[]): number[] {
  return group.filter((i) => cells[i] > 0);
}

export const PATTERNS: Record<PatternId, PatternDef> = {
  row: {
    id: "row",
    nombre: "Fila",
    objetivo: "una fila del cartón",
    canto: "Cantar línea",
    sello: "¡Línea!",
    groupsRequired: 1,
    groups: (v) => {
      const { rows, cols } = VARIANTS[v];
      return rowGroups(rows, cols);
    },
    thumbnailGroup: (v) => rowGroups(VARIANTS[v].rows, VARIANTS[v].cols)[0],
  },
  two_rows: {
    id: "two_rows",
    nombre: "Dos filas",
    objetivo: "dos filas del mismo cartón",
    canto: "Cantar doble línea",
    sello: "¡Doble línea!",
    groupsRequired: 2,
    groups: (v) => {
      const { rows, cols } = VARIANTS[v];
      return rowGroups(rows, cols);
    },
    thumbnailGroup: (v) => rowGroups(VARIANTS[v].rows, VARIANTS[v].cols).slice(0, 2).flat(),
  },
  column: {
    id: "column",
    nombre: "Columna",
    objetivo: "una columna del cartón",
    canto: "Cantar línea",
    sello: "¡Línea!",
    groupsRequired: 1,
    groups: (v) => {
      const { rows, cols } = VARIANTS[v];
      return colGroups(rows, cols);
    },
    thumbnailGroup: (v) => colGroups(VARIANTS[v].rows, VARIANTS[v].cols)[0],
  },
  diagonal: {
    id: "diagonal",
    nombre: "Diagonal",
    objetivo: "una diagonal del cartón",
    canto: "Cantar línea",
    sello: "¡Línea!",
    groupsRequired: 1,
    groups: (v) => {
      const { rows, cols } = VARIANTS[v];
      return [
        Array.from({ length: Math.min(rows, cols) }, (_, i) => idx(i, i, cols)),
        Array.from({ length: Math.min(rows, cols) }, (_, i) => idx(i, cols - 1 - i, cols)),
      ];
    },
    thumbnailGroup: (v) => PATTERNS.diagonal.groups(v)[0],
  },
  corners: {
    id: "corners",
    nombre: "Cuatro esquinas",
    objetivo: "las cuatro esquinas del cartón",
    canto: "Cantar las esquinas",
    sello: "¡Esquinas!",
    groupsRequired: 1,
    groups: (v) => {
      const { rows, cols } = VARIANTS[v];
      return [[0, cols - 1, (rows - 1) * cols, rows * cols - 1]];
    },
    thumbnailGroup: (v) => PATTERNS.corners.groups(v)[0],
  },
  x: {
    id: "x",
    nombre: "X",
    objetivo: "las dos diagonales del cartón",
    canto: "Cantar X",
    sello: "¡X!",
    groupsRequired: 2,
    groups: (v) => {
      const { rows, cols } = VARIANTS[v];
      return [
        Array.from({ length: Math.min(rows, cols) }, (_, i) => idx(i, i, cols)),
        Array.from({ length: Math.min(rows, cols) }, (_, i) => idx(i, cols - 1 - i, cols)),
      ];
    },
    thumbnailGroup: (v) => PATTERNS.x.groups(v).flat(),
  },
  l: {
    id: "l",
    nombre: "L",
    objetivo: "la columna izquierda más la fila inferior",
    canto: "Cantar L",
    sello: "¡L!",
    groupsRequired: 2,
    groups: (v) => {
      const { rows, cols } = VARIANTS[v];
      return [
        Array.from({ length: rows }, (_, r) => idx(r, 0, cols)),
        Array.from({ length: cols }, (_, c) => idx(rows - 1, c, cols)),
      ];
    },
    thumbnailGroup: (v) => PATTERNS.l.groups(v).flat(),
  },
  full: {
    id: "full",
    nombre: "Cartón lleno",
    objetivo: "el cartón lleno",
    canto: "Cantar bingo",
    sello: "¡Bingo!",
    groupsRequired: 1,
    groups: (v) => {
      const { rows, cols } = VARIANTS[v];
      return [Array.from({ length: rows * cols }, (_, i) => i)];
    },
    thumbnailGroup: (v) => PATTERNS.full.groups(v)[0],
  },
};

export function patternsFor(variant: Variant): PatternDef[] {
  return VARIANTS[variant].patterns.map((id) => PATTERNS[id]);
}

/**
 * Convierte los grupos del patrón en celdas con número:
 * la celda LIBRE del 75 ya cuenta como completa, así que se quita del grupo.
 */
export function requiredGroups(variant: Variant, pattern: PatternId, cells: number[]): number[][] {
  const cfg = VARIANTS[variant];
  return PATTERNS[pattern]
    .groups(variant)
    .map((g) => withoutHoles(cells, g).filter((i) => i !== cfg.freeCenter))
    .filter((g) => g.length > 0);
}
