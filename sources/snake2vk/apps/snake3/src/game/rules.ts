import { random, type Rng } from '@frutiback/mt-engine';
import { FBARRE_MAX, FRUIT_BASE, FRUIT_MAX } from './const';
import { FRUIT_NAMES } from './fruitNames';

/** Points d'un fruit (Const.fruit_points) : la table est celle de l'Arène, partagée avec le serveur. */
export { fruitPoints } from '@frutiback/arena-core';

export function isRotten(id: number): boolean {
  return id > FRUIT_MAX;
}

/**
 * Game.gen_fruit_id : plus la frutibarre est remplie, plus les fruits rares (et donc chers) peuvent
 * sortir. Jamais de fruit pourri ici : le 1 % de pourris est tiré par Game.gen_fruit (`Game.genFruit`),
 * une seule fois. Les Flèches, la Croix et l'Auréole prennent leur fruit de base ici, sans pourri.
 */
export function genFruitId(fbarre: number, rng: Rng = Math.random): number {
  return Math.min(1 + random(Math.round(FRUIT_BASE + fbarre * 1.6), rng), FRUIT_MAX);
}

/** Les images sont numérotées 1..322 : les pourris 321..342 occupent 301..322. */
export function fruitImageIndex(id: number): number {
  return id >= 320 ? id - 20 : id;
}

export function fruitName(id: number): string {
  return FRUIT_NAMES[fruitImageIndex(id) - 1] ?? '?';
}

/** Largeur affichée de la frutibarre (Game.main). */
export function fbarreWidth(fbarre: number, maxWidth: number): number {
  return (fbarre / FBARRE_MAX) * maxWidth;
}
