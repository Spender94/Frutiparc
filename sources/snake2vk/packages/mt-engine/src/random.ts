export type Rng = () => number;

/**
 * `random(n)` de Flash : entier dans [0, n[.
 * Flash renvoie 0 pour n <= 0, comportement sur lequel les jeux s'appuient
 * (ex. snake3 fait apparaître un fruit immédiatement quand il n'y en a aucun).
 */
export function random(n: number, rng: Rng = Math.random): number {
  const m = Math.floor(n);
  if (m <= 0) return 0;
  return Math.floor(rng() * m);
}

/** `Std.randomProbas(tab)` : index tiré au sort proportionnellement aux poids. */
export function randomProbas(weights: readonly number[], rng: Rng = Math.random): number {
  let total = 0;
  for (const w of weights) total += w;
  let r = random(total, rng);
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]!;
    if (r < 0) return i;
  }
  return weights.length - 1;
}
