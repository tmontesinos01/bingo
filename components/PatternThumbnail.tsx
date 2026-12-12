import { useMemo } from "react";
import { VARIANTS, type PatternId, type Variant } from "@/lib/bingo/variants";
import { PATTERNS } from "@/lib/bingo/patterns";
import { generateCard } from "@/lib/bingo/cards";

let semilla = 7;
const rng = () => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31), semilla / 2 ** 31);

/** Miniatura exacta del patrón sobre la forma real del cartón. */
export default function PatternThumbnail({ variant, pattern }: { variant: Variant; pattern: PatternId }) {
  const { cells, on } = useMemo(() => {
    const cells = generateCard(rng, variant);
    const on = new Set(PATTERNS[pattern].thumbnailGroup(variant).filter((i) => cells[i] !== 0));
    // Para "cartón lleno" mostramos sólo las celdas con número.
    return { cells, on };
  }, [variant, pattern]);
  const { rows, cols } = VARIANTS[variant];

  return (
    <div className={`mini mini--${variant}`} role="img" aria-label={`Patrón: ${PATTERNS[pattern].nombre}`}>
      {Array.from({ length: rows * cols }, (_, i) =>
        cells[i] === 0 ? (
          <div key={i} className="agujero" />
        ) : (
          <div key={i} className={on.has(i) ? "on" : ""} />
        ),
      )}
    </div>
  );
}
