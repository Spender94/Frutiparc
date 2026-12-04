import {
  type ActiveEffect,
  angleDiff,
  type ArenaBomb,
  type ArenaBonus,
  type ArenaConfig,
  type ArenaFruit,
  ArenaSnake,
} from '@frutiback/arena-core';
import type { NetSnakeHead, Snapshot } from '@frutiback/arena-protocol';

/** États gardés par serpent (un toutes les 2 pas : ~1 s). */
const KEEP_SAMPLES = 20;
/** Au-delà de cet écart (px), la tête est déplacée sans tracer de corps (réapparition…). */
export const TELEPORT = 300;

export interface HeadSample {
  tick: number;
  x: number;
  y: number;
  ang: number;
  len: number;
  boosting: boolean;
  effects: ActiveEffect[];
}

function sample(tick: number, h: NetSnakeHead): HeadSample {
  return { tick, x: h.x, y: h.y, ang: h.ang, len: h.len, boosting: h.boosting, effects: h.effects };
}

/** État à l'instant `t` (en pas), entre les deux états reçus qui l'encadrent. */
export function interpolate(list: readonly HeadSample[], t: number): HeadSample {
  let a = list[0]!;
  for (const s of list) {
    if (s.tick > t) {
      if (s === a) return a;
      const k = (t - a.tick) / (s.tick - a.tick);
      return {
        tick: t,
        x: a.x + (s.x - a.x) * k,
        y: a.y + (s.y - a.y) * k,
        ang: a.ang + angleDiff(a.ang, s.ang) * k,
        len: k < 0.5 ? a.len : s.len,
        boosting: a.boosting,
        effects: a.effects,
      };
    }
    a = s;
  }
  return a;
}

/**
 * L'arène telle que le serveur la décrit, autour du joueur : serpents (de vrais ArenaSnake, pour
 * réutiliser le dessin), fruits, bonus et bombes. Les têtes reçues sont gardées pour interpoler.
 */
export class NetWorld {
  readonly snakes = new Map<number, ArenaSnake>();
  readonly fruits = new Map<number, ArenaFruit>();
  readonly bonuses = new Map<number, ArenaBonus>();
  readonly bombs = new Map<number, ArenaBomb>();
  latestTick = 0;
  private readonly samples = new Map<number, HeadSample[]>();

  constructor(private readonly cfg: ArenaConfig) {}

  apply(s: Snapshot): void {
    this.latestTick = s.tick;
    for (const e of s.enter) {
      const sn = new ArenaSnake(this.cfg, { id: e.id, name: e.name, isBot: e.isBot, colorIndex: e.colorIndex, pos: { x: e.x, y: e.y }, ang: e.ang, skinId: e.skin });
      sn.len = e.len;
      sn.setBody(e.body);
      sn.x = e.x;
      sn.y = e.y;
      sn.effects = e.effects;
      this.snakes.set(e.id, sn);
      this.samples.set(e.id, [sample(s.tick, e)]);
    }
    for (const u of s.update) {
      const list = this.samples.get(u.id);
      if (!list) continue;
      list.push(sample(s.tick, u));
      if (list.length > KEEP_SAMPLES) list.shift();
    }
    for (const id of s.leave) {
      this.snakes.delete(id);
      this.samples.delete(id);
    }
    for (const f of s.fruitsAdd) this.fruits.set(f.uid, { ...f });
    for (const m of s.fruitsMove) {
      const f = this.fruits.get(m.uid);
      if (f) {
        f.x = m.x;
        f.y = m.y;
      }
    }
    for (const uid of s.fruitsRemove) this.fruits.delete(uid);
    for (const b of s.bonusesAdd) this.bonuses.set(b.uid, { ...b });
    for (const uid of s.bonusesRemove) this.bonuses.delete(uid);
    for (const b of s.bombsAdd) this.bombs.set(b.uid, { ...b });
    for (const uid of s.bombsRemove) this.bombs.delete(uid);
  }

  /** Place les serpents à `renderTick` ; `skip` : le serpent du joueur s'il est prédit (Tâche 11). */
  render(renderTick: number, skip: number | null): void {
    for (const [id, list] of this.samples) {
      if (id === skip) continue;
      const sn = this.snakes.get(id);
      if (!sn || list.length === 0) continue;
      const h = interpolate(list, renderTick);
      sn.len = h.len;
      sn.ang = h.ang;
      sn.boosting = h.boosting;
      sn.effects = h.effects;
      if (Math.hypot(h.x - sn.x, h.y - sn.y) > TELEPORT) {
        sn.x = h.x;
        sn.y = h.y;
      } else sn.followTo(h.x, h.y);
    }
  }

  /** Compte à rebours local des bombes entre deux états reçus (le serveur décide de l'explosion). */
  tickBombs(): void {
    for (const b of this.bombs.values()) b.remaining = Math.max(0, b.remaining - 1);
  }

  /** Tout oublier (réapparition : le serveur renvoie tout). */
  clear(): void {
    this.snakes.clear();
    this.samples.clear();
    this.fruits.clear();
    this.bonuses.clear();
    this.bombs.clear();
  }
}
