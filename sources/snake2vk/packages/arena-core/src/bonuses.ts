import { random, randomProbas, type Rng } from '@frutiback/mt-engine';
import { TICKS_PER_SECOND } from './config';
import { randomSpecies, speciesValue } from './fruits';
import type { ArenaSnake } from './snake';

/** Ids d'origine (frames de bonus_type) : sprites, noms et sons sont ceux du mode solo. */
export const BONUS = {
  COFFRE: 5,
  PILULE: 7,
  /** Potion violette (icône d'origine) : points ×2 pour le porteur. */
  DOUBLE: 11,
  POTION_BLEUE: 9,
  /** Inverseur (icône d'origine) : inverse les virages des serpents proches du porteur. */
  INVERSEUR: 14,
  CANNE: 16,
  BOMBE: 19,
  /** Potion verte (icône d'origine) : ralentit les serpents proches du porteur. */
  MELASSE: 20,
  DYNAMITE: 27,
  POUPEE: 28,
} as const;

export const ARENA_BONUS_IDS: readonly number[] = [
  BONUS.COFFRE,
  BONUS.CANNE,
  BONUS.PILULE,
  BONUS.POTION_BLEUE,
  BONUS.POUPEE,
  BONUS.BOMBE,
  BONUS.DYNAMITE,
  BONUS.INVERSEUR,
  BONUS.MELASSE,
  BONUS.DOUBLE,
];

/** Poids d'origine (Const.PROBABILITIES) des 7 bonus, dans l'ordre de ARENA_BONUS_IDS (les trois derniers sont des ajouts Frutiback). */
const WEIGHTS: readonly number[] = [100, 7, 60, 15, 3, 5, 400, 25, 25, 25];

/** Durée des effets temporaires, en pas. */
export const BONUS_DURATION: Readonly<Record<number, number>> = {
  [BONUS.PILULE]: 8 * TICKS_PER_SECOND,
  [BONUS.POTION_BLEUE]: 5 * TICKS_PER_SECOND,
  [BONUS.POUPEE]: 10 * TICKS_PER_SECOND,
  [BONUS.INVERSEUR]: 8 * TICKS_PER_SECOND,
  [BONUS.MELASSE]: 8 * TICKS_PER_SECOND,
  [BONUS.DOUBLE]: 8 * TICKS_PER_SECOND,
};

/**
 * Effets subis (jamais ramassés) par les serpents proches d'un porteur d'inverseur ou de mélasse.
 * Réarmés à chaque pas dans la zone : ils s'éteignent une seconde après en être sorti.
 */
export const DEBUFF = { INVERSE: 60, LENT: 61 } as const;
export const DEBUFF_TICKS = TICKS_PER_SECOND;
/** Portée des deux auras (px), vitesse d'un serpent ralenti, multiplicateur du double points. */
export const AURA_RADIUS = 250;
export const MELASSE_SPEED = 0.6;
export const DOUBLE_MUL = 2;

export const PILULE_SPEED = 1.5;
export const BOMB_DELAY = 3 * TICKS_PER_SECOND;
export const BOMB_RADIUS = 150;
/** Bombe noire (ajout Frutiback) : gagnée toutes les BLACK_BOMB_KILLS éliminations, posée à la demande. */
export const BLACK_BOMB_KILLS = 3;
export const BLACK_BOMB_DELAY = 3 * TICKS_PER_SECOND;
export const BLACK_BOMB_RADIUS = 220;
export const POUPEE_RADIUS = 250;
/** Distance parcourue par pas par un fruit attiré par la poupée. */
export const POUPEE_PULL = 6;
export const CANNE_MUL = 10;

export interface ArenaBonus {
  uid: number;
  id: number;
  x: number;
  y: number;
}

export interface ArenaBomb {
  uid: number;
  /** Serpent qui l'a posée : la bombe bonus l'épargne, la bombe noire non. */
  owner: number;
  /** Bombe noire : plus grand rayon, chrono visible de tous, n'épargne personne. */
  black: boolean;
  x: number;
  y: number;
  remaining: number;
}

export interface FruitOptions {
  giant?: boolean;
  dropped?: boolean;
  /** Serpent qui l'a lâché en accélérant : il ne marque aucun point en le mangeant. */
  owner?: number;
}

/** Ce dont les bonus ont besoin de l'arène (implémenté par Arena). */
export interface BonusHost {
  readonly rng: Rng;
  spawnFruit(x: number, y: number, kind: number, value: number, opts?: FruitOptions): void;
  placeBomb(owner: number, x: number, y: number): void;
  /** Retire n tronçons côté queue, lâchés en fruits. */
  cutTail(s: ArenaSnake, n: number): void;
}

export function pickBonusId(rng: Rng): number {
  return ARENA_BONUS_IDS[randomProbas(WEIGHTS, rng)]!;
}

/** Effet d'un bonus ramassé : il s'applique tout de suite, sans touche supplémentaire. */
export function applyBonus(host: BonusHost, s: ArenaSnake, id: number): void {
  const rng = host.rng;
  switch (id) {
    case BONUS.COFFRE: {
      for (let i = 0, n = 10 + random(10, rng); i < n; i++) {
        const a = rng() * Math.PI * 2;
        const r = 30 + rng() * 70;
        const kind = randomSpecies(rng);
        host.spawnFruit(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, kind, speciesValue(kind));
      }
      break;
    }
    case BONUS.CANNE: {
      const kind = randomSpecies(rng);
      const x = s.x + Math.cos(s.ang) * 60;
      const y = s.y + Math.sin(s.ang) * 60;
      host.spawnFruit(x, y, kind, speciesValue(kind) * CANNE_MUL, { giant: true });
      break;
    }
    case BONUS.PILULE:
    case BONUS.POTION_BLEUE:
    case BONUS.POUPEE:
    case BONUS.INVERSEUR:
    case BONUS.MELASSE:
    case BONUS.DOUBLE:
      s.addEffect(id, BONUS_DURATION[id]!);
      break;
    case BONUS.BOMBE:
      host.placeBomb(s.id, s.x, s.y);
      break;
    case BONUS.DYNAMITE:
      host.cutTail(s, Math.max(3, Math.round(s.len * 0.2)));
      break;
  }
}
