import type { Rng } from '@frutiback/mt-engine';
import { type ArenaBomb, BLACK_BOMB_RADIUS, BOMB_RADIUS } from './bonuses';
import type { ArenaFruit } from './fruits';
import { angleDiff, dist, type Point } from './geometry';
import type { ArenaInput, ArenaSnake } from './snake';

/** Ce qu'un bot peut observer de l'arène (implémenté par Arena). */
export interface BotView {
  /** Mur ou corps d'un autre serpent à cet endroit, avec une marge pour la tête de `self`. */
  isBlocked(p: Point, self: ArenaSnake): boolean;
  fruitsNear(p: Point, r: number): ArenaFruit[];
  /** Bombes posées (bonus et noires) à moins de `r` px. */
  bombsNear(p: Point, r: number): ArenaBomb[];
  /** Têtes des autres serpents à moins de `r` px. */
  enemyHeadsNear(p: Point, r: number, self: ArenaSnake): Point[];
}

/** Personnalité tirée à l'apparition, et décision en cours. */
export interface BotBrain {
  /** Bruit sur l'angle visé (rad) : les maladroits ratent leur cible. */
  accuracy: number;
  /** Portée des sondes (px) : les prudents voient venir les obstacles de plus loin. */
  caution: number;
  targetAng: number;
  boost: boolean;
  /** Poser la bombe noire au prochain pas. */
  drop: boolean;
}

/** Un bot réfléchit tous les 4 pas ; entre deux, il tourne vers l'angle choisi. */
export const THINK_EVERY = 4;

const SIDE = Math.PI / 6;
const PROBE_STEP = 20;
const FOOD_RADIUS = 400;
const BOOST_RANGE = 200;
const BOOST_MIN_LENGTH = 20;
/** Les restes d'un serpent mort attirent davantage. */
const DROPPED_BONUS = 1.5;
const WANDER = 0.3;
/** Marge de sécurité autour du rayon d'une bombe, pour la fuir à temps. */
const BOMB_MARGIN = 80;
/** Un bot pose sa bombe noire quand une tête adverse passe à moins de cette distance. */
const DROP_RANGE = 160;

export function makeBrain(rng: Rng, ang: number): BotBrain {
  return { accuracy: rng() * 0.3, caution: 100 + rng() * 100, targetAng: ang, boost: false, drop: false };
}

/** Distance libre dans la direction `ang`, jusqu'à `max`, testée par pas de 20 px. */
export function freeDistance(view: BotView, s: ArenaSnake, ang: number, max: number): number {
  for (let d = PROBE_STEP; d <= max; d += PROBE_STEP) {
    if (view.isBlocked({ x: s.x + Math.cos(ang) * d, y: s.y + Math.sin(ang) * d }, s)) return d - PROBE_STEP;
  }
  return max;
}

/**
 * Choisit où aller : éviter d'abord, puis fuir les bombes, sinon manger, et accélérer à
 * l'occasion. Pose sa bombe noire quand un adversaire passe tout près (puis la fuit).
 */
export function think(brain: BotBrain, s: ArenaSnake, view: BotView, rng: Rng): void {
  brain.boost = false;
  brain.drop = s.blackBomb && view.enemyHeadsNear(s, DROP_RANGE, s).length > 0;
  const reach = brain.caution;
  if (freeDistance(view, s, s.ang, reach) < reach) {
    const left = freeDistance(view, s, s.ang - SIDE, reach);
    const right = freeDistance(view, s, s.ang + SIDE, reach);
    // Coin (les deux côtés bouchés) : un quart de tour mènerait droit dans l'autre mur, demi-tour.
    const turn = Math.max(left, right) < reach / 2 ? Math.PI : Math.PI / 2;
    brain.targetAng = s.ang + (left > right ? -turn : turn);
    return;
  }
  const danger = view
    .bombsNear(s, BLACK_BOMB_RADIUS + BOMB_MARGIN)
    .find((b) => dist(b, s) < (b.black ? BLACK_BOMB_RADIUS : BOMB_RADIUS) + BOMB_MARGIN);
  if (danger) {
    brain.targetAng = Math.atan2(s.y - danger.y, s.x - danger.x);
    brain.boost = s.canBoost;
    return;
  }
  let best: ArenaFruit | null = null;
  let bestScore = 0;
  for (const f of view.fruitsNear(s, FOOD_RADIUS)) {
    const score = (f.value * (f.dropped ? DROPPED_BONUS : 1)) / Math.max(dist(f, s), 1);
    if (score > bestScore) {
      best = f;
      bestScore = score;
    }
  }
  if (!best) {
    brain.targetAng = s.ang + (rng() * 2 - 1) * WANDER;
    return;
  }
  brain.targetAng = Math.atan2(best.y - s.y, best.x - s.x) + (rng() * 2 - 1) * brain.accuracy;
  brain.boost =
    s.len > BOOST_MIN_LENGTH && dist(best, s) < BOOST_RANGE && Math.abs(angleDiff(s.ang, brain.targetAng)) < SIDE;
}

/** Touches du pas courant : tourner vers l'angle visé, comme un joueur au clavier. */
export function botInput(brain: BotBrain, s: ArenaSnake, turn: number): ArenaInput {
  const d = angleDiff(s.ang, brain.targetAng);
  return { turn: Math.abs(d) < turn / 2 ? 0 : d > 0 ? 1 : -1, boost: brain.boost && s.canBoost, drop: brain.drop };
}
