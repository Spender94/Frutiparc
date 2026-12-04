import { type ArenaInput, type ArenaSnake, BONUS, PILULE_SPEED, type Point, type SnakeState } from '@frutiback/arena-core';

/** Au-delà de cet écart (px) entre prédiction et serveur, on recale d'un coup au lieu de glisser. */
export const SNAP_DISTANCE = 350;
/** Part de l'écart d'affichage gardée à chaque pas : rattrapé en ~0,3 s. */
const SMOOTH = 0.85;
/** Affichage interrompu plus longtemps que ça (onglet caché) : l'écart accumulé est appliqué d'un coup. */
const SNAP_GAP_MS = 250;

export type SeqInput = ArenaInput & { seq: number };

/**
 * Son propre serpent, calculé tout de suite avec les règles du cœur (`ghost`) : les commandes
 * répondent sans attendre le serveur. À chaque état reçu, on repart de celui du serveur et on
 * rejoue les touches qu'il n'a pas encore traitées ; l'écart restant est rattrapé en douceur.
 */
export class Prediction {
  offsetX = 0;
  offsetY = 0;
  private pending: SeqInput[] = [];
  private nextSeq = 1;
  private lastDisplay: number | null = null;

  constructor(readonly ghost: ArenaSnake) {}

  private speed(): number {
    return this.ghost.hasEffect(BONUS.PILULE) ? PILULE_SPEED : 1;
  }

  /** Un pas prédit ; renvoie la touche numérotée à envoyer au serveur. */
  step(input: ArenaInput): SeqInput {
    const p: SeqInput = { turn: input.turn, boost: input.boost, drop: input.drop ?? false, seq: this.nextSeq++ };
    this.pending.push(p);
    this.ghost.step(p, this.speed());
    return p;
  }

  reconcile(state: SnakeState, ack: number): void {
    const bx = this.ghost.x;
    const by = this.ghost.y;
    this.pending = this.pending.filter((p) => p.seq > ack);
    this.ghost.restore(state);
    for (const p of this.pending) this.ghost.step(p, this.speed());
    this.offsetX += bx - this.ghost.x;
    this.offsetY += by - this.ghost.y;
    if (Math.hypot(this.offsetX, this.offsetY) > SNAP_DISTANCE) {
      this.offsetX = 0;
      this.offsetY = 0;
    }
  }

  /**
   * Position affichée de la tête, puis réduction de l'écart (`tmod` : pas écoulés ; `now` : ms,
   * pour repérer un affichage interrompu, onglet caché).
   */
  display(tmod: number, now = performance.now()): Point {
    if (this.lastDisplay !== null && now - this.lastDisplay > SNAP_GAP_MS) {
      this.offsetX = 0;
      this.offsetY = 0;
    }
    this.lastDisplay = now;
    const p = { x: this.ghost.x + this.offsetX, y: this.ghost.y + this.offsetY };
    const k = Math.pow(SMOOTH, tmod);
    this.offsetX *= k;
    this.offsetY *= k;
    return p;
  }
}
