import type { Rng } from '@frutiback/mt-engine';

export interface DecorSpot {
  x: number;
  y: number;
  /** Image de décor à poser (index dans la liste du thème). */
  index: number;
  rotation: number;
  scale: number;
}

/**
 * Décors semés au hasard sur le sol de l'arène : `density` décors par million de px²,
 * tirés parmi `kinds` images, avec rotation et taille variables. Même graine, même semis.
 */
export function scatterDecor(width: number, height: number, density: number, kinds: number, rng: Rng): DecorSpot[] {
  if (kinds <= 0) return [];
  const count = Math.round(((width * height) / 1e6) * density);
  const out: DecorSpot[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      x: rng() * width,
      y: rng() * height,
      index: Math.floor(rng() * kinds),
      rotation: (rng() - 0.5) * 0.8,
      scale: 0.8 + rng() * 0.4,
    });
  }
  return out;
}
