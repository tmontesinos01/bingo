export type Rng = () => number;

/** Entero en [0, max). */
export function intBelow(rng: Rng, max: number): number {
  return Math.floor(rng() * max);
}

/** Entero en [min, max]. */
export function intRange(rng: Rng, min: number, max: number): number {
  return min + intBelow(rng, max - min + 1);
}

/** Devuelve una copia mezclada (Fisher–Yates). */
export function shuffled<T>(rng: Rng, input: readonly T[]): T[] {
  const arr = [...input];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = intBelow(rng, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Muestra de `k` elementos distintos de `arr`. */
export function sample<T>(rng: Rng, input: readonly T[], k: number): T[] {
  return shuffled(rng, input).slice(0, k);
}
