export type Turn = -1 | 0 | 1;

/** Ce que la partie en cours dit au pilotage tactile (null hors partie). */
export interface ControlState {
  /** Angle actuel du serpent du joueur (rad, repère écran : y vers le bas, + = vers la droite). */
  heading: number;
  /** Virage d'une image (Challenge) ou d'un pas (Arène), en rad. */
  turnStep: number;
  /** Potion jaune : 4 directions fixes. */
  fourWay: boolean;
  /** Bonus Inverseur possédé : bouton Inverser visible. */
  canReverse: boolean;
}

/** a - b, ramené dans ]-π, π]. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI);
  if (d <= -Math.PI) d += 2 * Math.PI;
  if (d > Math.PI) d -= 2 * Math.PI;
  return d;
}

/**
 * Flèche à tenir pour amener le serpent vers la direction visée. `margin` : moitié du virage
 * d'une image (ou d'un pas) ; on cesse de tourner sous cette marge, et l'on ne s'y remet qu'au-delà
 * du double (hystérésis), sinon ← et → alterneraient à chaque image une fois dans l'axe.
 */
export function steer(aim: number | null, heading: number, prev: Turn, margin: number): Turn {
  if (aim === null) return 0;
  const d = angleDiff(aim, heading);
  const m = prev === 0 ? 2 * margin : margin;
  if (d > m) return 1;
  if (d < -m) return -1;
  return 0;
}

/** Potion jaune : direction fixe la plus proche (repère écran, y vers le bas). */
export function quadrant(aim: number): 'right' | 'up' | 'left' | 'down' {
  const a = angleDiff(aim, 0);
  if (Math.abs(a) <= Math.PI / 4) return 'right';
  if (Math.abs(a) >= (3 * Math.PI) / 4) return 'left';
  return a < 0 ? 'up' : 'down';
}
