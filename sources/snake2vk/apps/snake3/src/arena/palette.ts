import { ARENA_COLORS, type SnakeColors } from '@frutiback/arena-core';

/** Couleur d'un serpent de l'arène, avec la tête qui va avec. */
export interface PaletteEntry extends SnakeColors {
  /** Frame du clip « tete » : 1 verte, 11 à 13 les têtes du Battle (rouge, jaune, orange). */
  headFrame: number;
  /** Rotation de teinte (degrés) appliquée à la tête verte pour les couleurs sans tête dessinée. */
  hue: number;
}

/** Têtes des 7 couleurs d'ARENA_COLORS, dans le même ordre. */
const HEADS: readonly { headFrame: number; hue: number }[] = [
  { headFrame: 1, hue: 0 },
  { headFrame: 11, hue: 0 },
  { headFrame: 12, hue: 0 },
  { headFrame: 13, hue: 0 },
  { headFrame: 1, hue: 100 },
  { headFrame: 1, hue: 160 },
  { headFrame: 1, hue: -140 },
];

/** Index 0 : le vert (le joueur hors ligne). Les suivantes : les bots, et les joueurs en ligne. */
export const ARENA_PALETTE: readonly PaletteEntry[] = ARENA_COLORS.map((c, i) => ({ ...c, ...HEADS[i]! }));
