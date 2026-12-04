/**
 * Couleurs des panneaux d'aide. Pendant un événement (Halloween…), ils prennent celles de l'événement ;
 * sinon ils gardent les couleurs normales du jeu, comme les autres panneaux (vert et blanc).
 */
export interface PanelStyle {
  kind: 'event' | 'game';
  /** Titre du panneau. */
  title: number;
  /** Contour du titre. */
  titleStroke: number;
  /** Titres de section et puces. */
  accent: number;
  /** Texte des puces. */
  text: number;
  /** Introduction, séparateur et pied de page. */
  muted: number;
}

// Mêmes valeurs que ORANGE, LAVENDER et INK de difficulty.ts (ce fichier évite d'importer Pixi).
const EVENT: PanelStyle = { kind: 'event', title: 0xffb45a, titleStroke: 0x140c24, accent: 0xff9a3c, text: 0xece4ff, muted: 0xc9b6f0 };
const GAME: PanelStyle = { kind: 'game', title: 0xffffff, titleStroke: 0x2f6a00, accent: 0xfff6a8, text: 0xffffff, muted: 0xffffff };

export function panelStyleFor(hasEvent: boolean): PanelStyle {
  return hasEvent ? EVENT : GAME;
}
