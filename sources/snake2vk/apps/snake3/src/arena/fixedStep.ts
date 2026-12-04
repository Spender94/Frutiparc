import { TICKS_PER_SECOND } from '@frutiback/arena-core';

export const STEP_SECONDS = 1 / TICKS_PER_SECOND;
/** Au-delà, on abandonne le retard (onglet en arrière-plan) au lieu d'enchaîner des centaines de pas. */
export const MAX_STEPS = 5;

/** Pas fixe de l'arène : 40 pas par seconde, quelle que soit la cadence de l'écran. */
export class FixedStep {
  private acc = 0;

  /** Nombre de pas de simulation à jouer pour `deltaT` secondes écoulées. */
  advance(deltaT: number): number {
    this.acc += deltaT;
    // La marge absorbe les arrondis (0,075 / 0,025 = 2,9999…).
    let n = Math.floor(this.acc / STEP_SECONDS + 1e-9);
    if (n > MAX_STEPS) {
      n = MAX_STEPS;
      this.acc = 0;
    } else this.acc -= n * STEP_SECONDS;
    return n;
  }

  /** Fraction du pas suivant déjà écoulée (0..1), pour interpoler l'affichage. */
  get alpha(): number {
    return Math.min(1, Math.max(0, this.acc / STEP_SECONDS));
  }
}

/** Position affichée entre l'état du pas précédent (t = 0) et celui du pas courant (t = 1). */
export function lerpPoint(a: { x: number; y: number }, b: { x: number; y: number }, t: number): { x: number; y: number } {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
