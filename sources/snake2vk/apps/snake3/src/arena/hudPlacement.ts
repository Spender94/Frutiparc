import type { Circle } from '../touch/layout';
import type { Bounds } from '../game/snake';

/** Où poser le HUD de l'arène (coordonnées du jeu). */
export interface HudPlacement {
  top: number;
  bottom: number;
  /** Bord gauche de la colonne longueur / éliminations / bombe. */
  leftX: number;
  /** Bord droit du classement (et de la carte). */
  rightX: number;
  /** Carte en haut, à gauche du classement (au toucher : les coins du bas sont aux commandes). */
  mapTop: boolean;
}

/**
 * HUD sur toute la zone visible. Au toucher (`pause` donné), les coins du bas portent le joystick et
 * les boutons : la carte monte à côté du classement, et le HUD s'écarte du bouton pause.
 */
export function hudPlacement(view: Bounds, pause: Circle | null): HudPlacement {
  const p: HudPlacement = { top: view.top, bottom: view.bottom, leftX: view.left, rightX: view.right, mapTop: false };
  if (!pause) return p;
  p.mapTop = true;
  if (pause.x < (view.left + view.right) / 2) p.leftX = Math.max(view.left, pause.x + pause.hit);
  else p.rightX = Math.min(view.right, pause.x - pause.hit);
  return p;
}
