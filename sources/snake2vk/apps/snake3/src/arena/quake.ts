import { random } from '@frutiback/mt-engine';

/** Durée du tremblement (pas) et amplitude de départ (px), comme le mode solo. */
const QUAKE_LENGTH = 40;
const QUAKE_AMPLITUDE = 4;

interface Item {
  uid: number;
  x: number;
  y: number;
}

interface Hop {
  fromX: number;
  fromY: number;
  /** Pas restants avant le départ. */
  wait: number;
  t: number;
  /** Durée du vol en pas. */
  length: number;
  height: number;
}

/**
 * Tonnerre et souffle de bombe, à l'écran : le sol tremble fort puis de moins en moins, et les
 * fruits déplacés par la simulation (événements `fruitHop`) volent de leur ancienne place à la
 * nouvelle. Rien n'est décidé ici : la simulation (locale ou serveur) a déjà déplacé les fruits.
 * Les durées sont en pas (tmod = 1 à 40 images/s).
 */
export class GroundQuake {
  private t = -1;
  private amplitude = QUAKE_AMPLITUDE;
  private readonly hops = new Map<number, Hop>();

  /** Le sol se met à trembler (souffle d'une bombe noire : plus fort). */
  rumble(blast = false): void {
    this.t = 0;
    this.amplitude = blast ? QUAKE_AMPLITUDE * 1.5 : QUAKE_AMPLITUDE;
  }

  /** Un fruit déjà déplacé saute de (fromX, fromY) à sa nouvelle place, après `delay` pas. */
  hop(uid: number, fromX: number, fromY: number, delay: number, blast: boolean): void {
    // Vitesse du saut du solo (jumpNear) : de 0,07 à 0,10 du trajet par pas.
    this.hops.set(uid, {
      fromX,
      fromY,
      wait: delay,
      t: 0,
      length: 1 / (0.07 + random(4) / 100),
      height: blast ? random(10) + 14 : random(6) + 8,
    });
  }

  update(tmod: number): void {
    for (const [uid, h] of this.hops) {
      if (h.wait > 0) h.wait -= tmod;
      else {
        h.t += tmod;
        if (h.t >= h.length) this.hops.delete(uid);
      }
    }
    if (this.t >= 0) {
      this.t += tmod;
      if (this.t >= QUAKE_LENGTH) this.t = -1;
    }
  }

  /** Position d'affichage d'un fruit : à sa place de départ, en vol, ou secoué comme le sol. */
  fruitPos(f: Item): { x: number; y: number } {
    const h = this.hops.get(f.uid);
    if (!h) return this.shake(f);
    if (h.wait > 0) return this.shake({ x: h.fromX, y: h.fromY });
    const p = Math.min(1, h.t / h.length);
    return {
      x: h.fromX + (f.x - h.fromX) * p,
      y: h.fromY + (f.y - h.fromY) * p - Math.sin(Math.PI * p) * h.height,
    };
  }

  /** Position d'affichage d'un objet posé au sol (fruit, bonus) pendant le tremblement. */
  shake(p: { x: number; y: number }): { x: number; y: number } {
    const k = this.t < 0 ? 0 : Math.max(0, 1 - this.t / QUAKE_LENGTH);
    if (k === 0) return { x: p.x, y: p.y };
    const amp = this.amplitude * k;
    return { x: p.x + (Math.random() * 2 - 1) * amp, y: p.y + (Math.random() * 2 - 1) * amp * 0.6 };
  }
}
