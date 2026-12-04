import { random, type Rng } from '@frutiback/mt-engine';
import type { ArenaConfig } from './config';
import { FRUIT_BOXES } from './fruitShapes';

export interface ArenaFruit {
  uid: number;
  /** Espèce = image du clip fruit_type (1..300), comme dans le mode solo. */
  kind: number;
  x: number;
  y: number;
  /** Tronçons gagnés en le mangeant (fractions accumulées). */
  value: number;
  /** Fruit géant de la canne (affiché ×3). */
  giant: boolean;
  /** Lâché par un serpent (accélération, mort, bombe) : plus petit à l'écran. */
  dropped: boolean;
  /** Serpent qui l'a lâché en accélérant (0 : aucun). Il ne lui rapporte aucun point. */
  owner: number;
}

export const SPECIES_MAX = 300;

/** Espèce d'un fruit naturel : les courantes (petits ids) sortent bien plus souvent que les rares. */
export function randomSpecies(rng: Rng): number {
  return 1 + Math.floor(SPECIES_MAX * rng() ** 3);
}

/** Valeur en croissance : de 0,5 tronçon (fruit courant) à 3 tronçons (le plus rare). */
export function speciesValue(kind: number): number {
  return 0.5 + (2.5 * (kind - 1)) / (SPECIES_MAX - 1);
}

/** Points d'un fruit : la table du vrai jeu (Const.fruit_points). Plus l'espèce est rare, plus elle rapporte. */
export function fruitPoints(id: number): number {
  if (id <= 40) return id * 5;
  if (id <= 90) return 200 + (id - 40) * 10;
  if (id <= 150) return 700 + (id - 90) * 20;
  if (id <= 220) return 1900 + (id - 150) * 30;
  if (id <= 260) return 4000 + (id - 220) * 50;
  if (id <= 300) return 6000 + (id - 260) * 100;
  return -(id - 320) * 250;
}

/**
 * Points gagnés par `eaterId` en mangeant ce fruit : ceux de son espèce, pour tous les fruits. Seule
 * exception : les fruits qu'on a soi-même lâchés en accélérant, sinon on fabriquerait des points en
 * accélérant pour remanger sa traîne.
 */
export function fruitScore(f: Pick<ArenaFruit, 'kind' | 'owner'>, eaterId: number): number {
  return f.owner !== 0 && f.owner === eaterId ? 0 : fruitPoints(f.kind);
}

/** Échelle d'affichage : plus un fruit est rare, plus il est gros (de ×0,8 à ×1,5) ; géant ×3, lâché ×0,6. */
export function fruitScale(f: Pick<ArenaFruit, 'kind' | 'giant' | 'dropped'>): number {
  if (f.giant) return 3;
  if (f.dropped) return 0.6;
  return 0.8 + (0.7 * (f.kind - 1)) / (SPECIES_MAX - 1);
}

/** Apparence des fruits lâchés : une espèce courante. */
export function commonSpecies(rng: Rng): number {
  return 1 + random(20, rng);
}

/** Nombre de fruits naturels visé sur la carte. */
export function fruitTarget(cfg: Pick<ArenaConfig, 'width' | 'height' | 'fruitDensity'>): number {
  return Math.floor((cfg.width * cfg.height) / cfg.fruitDensity);
}

/** Ancienne portée, gardée en plancher : tête + cette marge depuis le centre (les petits fruits). */
export const EAT_MARGIN = 10;

/** Plus grand écart entre le centre d'un fruit et le bord de son dessin, à l'échelle d'un géant (×3). */
export const FRUIT_REACH_MAX = Math.max(...FRUIT_BOXES.map(Math.abs)) * 3;

/**
 * Le serpent avale le fruit quand sa tête (cercle de `headWidth / 2`) touche le DESSIN du fruit : sa boîte
 * dans l'atlas, à l'échelle de l'écran (`fruitScale`). Un gros fruit rare s'avale donc en passant sur son
 * bord, pas seulement près de son centre. L'ancienne règle (centre à moins de tête + 10) reste valable :
 * aucun fruit n'est plus dur à attraper qu'avant.
 */
export function fruitEaten(head: { x: number; y: number }, headWidth: number, f: ArenaFruit): boolean {
  const dx = f.x - head.x;
  const dy = f.y - head.y;
  const floor = headWidth + EAT_MARGIN;
  if (dx * dx + dy * dy <= floor * floor) return true;
  const i = (f.kind - 1) * 4;
  if (i < 0 || i + 3 >= FRUIT_BOXES.length) return false;
  const k = fruitScale(f);
  const left = f.x + FRUIT_BOXES[i]! * k;
  const top = f.y + FRUIT_BOXES[i + 1]! * k;
  const right = f.x + FRUIT_BOXES[i + 2]! * k;
  const bottom = f.y + FRUIT_BOXES[i + 3]! * k;
  const ex = head.x < left ? left - head.x : head.x > right ? head.x - right : 0;
  const ey = head.y < top ? top - head.y : head.y > bottom ? head.y - bottom : 0;
  const r = headWidth / 2;
  return ex * ex + ey * ey <= r * r;
}
