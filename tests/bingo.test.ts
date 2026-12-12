import { describe, expect, it } from "vitest";
import { generateCard, cardNumbers, cardSignature } from "@/lib/bingo/cards";
import { VARIANTS } from "@/lib/bingo/variants";
import { PATTERNS, requiredGroups } from "@/lib/bingo/patterns";
import { evaluateClaim, cardCanClaim, missingCells } from "@/lib/bingo/claims";
import { formatBall, goalText } from "@/lib/bingo/announce";

let seed = 1;
const rng = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed / 2 ** 31);

const GENERATIONS = 500;

describe("cartón de 75 bolas", () => {
  it("cumple rangos por columna, sin repetidos, con centro libre", () => {
    for (let i = 0; i < GENERATIONS; i++) {
      const cells = generateCard(rng, 75);
      expect(cells).toHaveLength(25);
      expect(cells[12]).toBe(0);
      const seen = new Set<number>();
      const cfg = VARIANTS[75];
      cells.forEach((n, idx) => {
        if (idx === 12) return;
        const [min, max] = cfg.colRanges[idx % 5];
        expect(n).toBeGreaterThanOrEqual(min);
        expect(n).toBeLessThanOrEqual(max);
        expect(seen.has(n)).toBe(false);
        seen.add(n);
      });
      expect(seen.size).toBe(24);
    }
  });
});

describe("cartón de 80 bolas", () => {
  it("4×4, rangos 1–20/21–40/41–60/61–80, sin centro libre", () => {
    for (let i = 0; i < GENERATIONS; i++) {
      const cells = generateCard(rng, 80);
      expect(cells).toHaveLength(16);
      const cfg = VARIANTS[80];
      cells.forEach((n, idx) => {
        const [min, max] = cfg.colRanges[idx % 4];
        expect(n).toBeGreaterThanOrEqual(min);
        expect(n).toBeLessThanOrEqual(max);
      });
      expect(new Set(cells).size).toBe(16);
    }
  });
});

describe("cartón de 90 bolas", () => {
  it("3×9, 15 números, 5 por fila, ≥1 por columna, ordenados por columna", () => {
    for (let i = 0; i < GENERATIONS; i++) {
      const cells = generateCard(rng, 90);
      expect(cells).toHaveLength(27);
      expect(cardNumbers(cells)).toHaveLength(15);

      for (let row = 0; row < 3; row++) {
        expect(cells.slice(row * 9, row * 9 + 9).filter((n) => n > 0)).toHaveLength(5);
      }
      for (let col = 0; col < 9; col++) {
        const vals = [0, 1, 2].map((r) => cells[r * 9 + col]).filter((n) => n > 0);
        expect(vals.length).toBeGreaterThanOrEqual(1);
        const [min, max] = VARIANTS[90].colRanges[col];
        vals.forEach((n, k) => {
          expect(n).toBeGreaterThanOrEqual(min);
          expect(n).toBeLessThanOrEqual(max);
          if (k > 0) expect(n).toBeGreaterThan(vals[k - 1]);
        });
      }
      expect(new Set(cardNumbers(cells)).size).toBe(15);
    }
  });
});

describe("unicidad de cartones", () => {
  it("genera cartones distintos para 6 jugadores × 3", () => {
    const sigs = new Set<string>();
    for (let i = 0; i < 18; i++) {
      sigs.add(cardSignature(generateCard(rng, 75)));
      sigs.add(cardSignature(generateCard(rng, 90)));
    }
    expect(sigs.size).toBe(36);
  });
});

describe("patrones", () => {
  const card75 = [
    1, 16, 31, 46, 61,
    2, 17, 32, 47, 62,
    3, 18, 0, 48, 63,
    4, 19, 34, 49, 64,
    5, 20, 35, 50, 65,
  ];

  it("la L es columna izquierda + fila inferior", () => {
    const groups = requiredGroups(75, "l", card75);
    expect(groups).toEqual([
      [0, 5, 10, 15, 20],
      [20, 21, 22, 23, 24],
    ]);
    const thumb = [...new Set(PATTERNS.l.thumbnailGroup(75))].sort((a, b) => a - b);
    expect(thumb).toEqual([0, 5, 10, 15, 20, 21, 22, 23, 24]);
  });

  it("el centro LIBRE no exige bola", () => {
    const groups = requiredGroups(75, "row", card75);
    // la fila del medio quita la celda 12
    expect(groups[2]).toEqual([10, 11, 13, 14]);
  });

  it("los huecos del 90 no cuentan como celdas", () => {
    const cells = generateCard(rng, 90);
    const groups = requiredGroups(90, "row", cells);
    groups.forEach((g) => {
      expect(g).toHaveLength(5);
      g.forEach((i) => expect(cells[i]).toBeGreaterThan(0));
    });
    expect(requiredGroups(90, "full", cells)[0]).toHaveLength(15);
  });
});

describe("reclamos", () => {
  const card90 = new Array(27).fill(0);
  // fila 0: cols 0-4; fila 1: cols 0-4; fila 2: cols 5-9 de la grilla (5 números)
  [1, 10, 20, 30, 40].forEach((n, c) => (card90[c] = n));
  [50, 60, 70, 80, 81].forEach((n, i) => (card90[9 + i] = n));
  [2, 11, 21, 31, 41].forEach((n, i) => (card90[18 + i] = n));

  it("una fila completa cantada habilita línea", () => {
    const drawn = card90.slice(0, 5).filter((n) => n > 0);
    expect(evaluateClaim({ variant: 90, pattern: "row", cells: card90, marked: [], drawn, marking: "auto" }).valid).toBe(true);
  });

  it("una fila en cada uno de dos cartones NO vale doble línea", () => {
    const row0 = card90.slice(0, 5).filter((n) => n > 0);
    // este cartón sólo tiene una fila cantada
    expect(evaluateClaim({ variant: 90, pattern: "two_rows", cells: card90, marked: [], drawn: row0, marking: "auto" }).valid).toBe(false);
    // y el otro cartón tampoco mezcla: evaluar dos filas en cartones distintos es imposible por construcción
    const otra = new Array(27).fill(0);
    [3, 12, 22, 32, 42].forEach((n, c) => (otra[c] = n));
    expect(evaluateClaim({ variant: 90, pattern: "two_rows", cells: otra, marked: [], drawn: row0, marking: "auto" }).valid).toBe(false);
  });

  it("dos filas del mismo cartón sí habilitan doble línea", () => {
    const drawn = [...card90.slice(0, 5), ...card90.slice(9, 14)].filter((n) => n > 0);
    const r = evaluateClaim({ variant: 90, pattern: "two_rows", cells: card90, marked: [], drawn, marking: "auto" });
    expect(r.valid).toBe(true);
    expect(r.winningCells!.length).toBe(10);
  });

  it("en manual exige que los números estén marcados", () => {
    const drawn = card90.slice(0, 5).filter((n) => n > 0);
    const sin = evaluateClaim({ variant: 90, pattern: "row", cells: card90, marked: [], drawn, marking: "manual" });
    expect(sin.valid).toBe(false);
    expect(sin.reason).toContain("Te falta el");
    const con = evaluateClaim({ variant: 90, pattern: "row", cells: card90, marked: drawn, drawn, marking: "manual" });
    expect(con.valid).toBe(true);
  });

  it("un número marcado que todavía no salió invalida", () => {
    const drawn = card90.slice(0, 5).filter((n) => n > 0);
    const r = evaluateClaim({
      variant: 90,
      pattern: "full",
      cells: card90,
      marked: [...drawn, 2], // el 2 está en la tercera fila del cartón pero no salió
      drawn,
      marking: "manual",
    });
    expect(r.valid).toBe(false);
    expect(r.reason).toContain("todavía no salió");
  });

  it("números cantados después de claim_seq no cuentan", () => {
    const primera = card90.slice(0, 5).filter((n) => n > 0);
    const segunda = card90.slice(9, 14).filter((n) => n > 0);
    const r = evaluateClaim({ variant: 90, pattern: "two_rows", cells: card90, marked: [], drawn: primera.concat(segunda.slice(0, 4)), marking: "auto" });
    expect(r.valid).toBe(false);
  });

  it("cardCanClaim sólo mira un cartón", () => {
    const a = new Array(27).fill(0);
    [1, 10, 20, 30, 40].forEach((n, c) => (a[c] = n));
    const b = new Array(27).fill(0);
    [50, 60, 70, 80, 82].forEach((n, i) => (b[9 + i] = n));
    const markedA = a.slice(0, 5).filter((n) => n > 0);
    const markedB = b.slice(9, 14).filter((n) => n > 0);
    expect(cardCanClaim(90, "two_rows", a, markedA, "manual")).toBe(false);
    expect(cardCanClaim(90, "two_rows", b, markedB, "manual")).toBe(false);
    expect(cardCanClaim(90, "row", a, markedA, "manual")).toBe(true);
  });
});

describe("anuncios y textos", () => {
  it("B-12 en 75, número a secas en 80/90", () => {
    expect(formatBall(75, 12)).toBe("B-12");
    expect(formatBall(75, 16)).toBe("I-16");
    expect(formatBall(75, 75)).toBe("O-75");
    expect(formatBall(90, 47)).toBe("47");
    expect(formatBall(80, 47)).toBe("47");
  });

  it("objetivo en lenguaje claro", () => {
    expect(goalText(90, "two_rows")).toBe("90 bolas · Ganás con dos filas del mismo cartón");
    expect(goalText(75, "full")).toBe("75 bolas · Ganás con el cartón lleno");
  });

  it("missingCells describe lo que falta", () => {
    const card = generateCard(rng, 75);
    const missing = missingCells(75, "row", card, new Set());
    expect(missing.length).toBeGreaterThan(0);
  });
});
