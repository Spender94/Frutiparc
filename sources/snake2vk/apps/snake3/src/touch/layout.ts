import { HEIGHT, WIDTH } from '../game/const';

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Bouton rond : centre, rayon du dessin, rayon de la zone sensible (plus large). */
export interface Circle {
  x: number;
  y: number;
  r: number;
  hit: number;
}

export interface Layout {
  width: number;
  height: number;
  game: { x: number; y: number; scale: number };
  /** Moitié d'écran du joystick (gauche, ou droite en gaucher). */
  stickSide: 'left' | 'right';
  stickRadius: number;
  /** Position du joystick au repos (dessin discret quand aucun doigt n'est posé). */
  stickRest: { x: number; y: number };
  boost: Circle;
  action: Circle;
  reverse: Circle;
  pause: Circle;
}

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
/** Écart aux bords de la zone sûre (px CSS). */
const MARGIN = 14;

export function inCircle(c: Circle, x: number, y: number): boolean {
  return Math.hypot(x - c.x, y - c.y) <= c.hit;
}

/**
 * Terrain 700×480 agrandi au maximum dans la zone sûre (hors encoche et barre d'accueil) et centré ;
 * commandes dans les bandes latérales : joystick d'un côté, Accélérer / Action / Inverser de
 * l'autre, en bas, Pause en haut côté joystick. Calculé côté droitier puis retourné en miroir.
 */
export function layoutFor(width: number, height: number, insets: Insets, leftHanded: boolean): Layout {
  const sw = width - insets.left - insets.right;
  const sh = height - insets.top - insets.bottom;
  const scale = Math.min(sw / WIDTH, sh / HEIGHT);
  const game = {
    x: insets.left + (sw - WIDTH * scale) / 2,
    y: insets.top + (sh - HEIGHT * scale) / 2,
    scale,
  };
  // Taille de référence : hauteur de l'écran, bornée (petits téléphones, tablettes).
  const R = Math.max(30, Math.min(54, sh * 0.11));
  const right = width - insets.right - MARGIN;
  const bottom = height - insets.bottom - MARGIN;
  const circle = (x: number, y: number, r: number): Circle => ({ x, y, r, hit: Math.max(24, r * 1.2) });
  const boost = circle(right - R, bottom - R, R);
  // Empilés au-dessus d'Accélérer, dans la bande latérale des téléphones allongés : le pouce ne
  // cache pas le terrain.
  const action = circle(boost.x - R * 0.6, boost.y - R * 2.35, R * 0.85);
  const reverse = circle(boost.x, action.y - R * 2, R * 0.7);
  const pr = Math.max(20, R * 0.5);
  const pause = circle(insets.left + MARGIN + pr, insets.top + MARGIN + pr, pr);
  const stickRadius = R * 1.25;
  const stickRest = { x: insets.left + MARGIN + stickRadius + R * 0.4, y: bottom - stickRadius - R * 0.2 };

  const flip = (c: Circle): Circle => (leftHanded ? { ...c, x: width - c.x } : c);
  return {
    width,
    height,
    game,
    stickSide: leftHanded ? 'right' : 'left',
    stickRadius,
    stickRest: leftHanded ? { x: width - stickRest.x, y: stickRest.y } : stickRest,
    boost: flip(boost),
    action: flip(action),
    reverse: flip(reverse),
    pause: flip(pause),
  };
}

/** Partie de l'écran visible, en coordonnées du jeu (le terrain 700×480 sur ordinateur, plus large sur téléphone). */
export function visibleArea(l: Layout): { left: number; top: number; right: number; bottom: number } {
  const { x, y, scale } = l.game;
  return { left: (0 - x) / scale, top: (0 - y) / scale, right: (l.width - x) / scale, bottom: (l.height - y) / scale };
}

/**
 * Zone dessinée par les écrans : le terrain 700×480 seul (`fieldOnly`, comme le Snake d'origine dans une
 * fenêtre), ou toute la zone visible (l'Arène, dont le monde dépasse le terrain).
 */
export function sceneView(l: Layout, fieldOnly: boolean): { left: number; top: number; right: number; bottom: number } {
  return fieldOnly ? { left: 0, top: 0, right: WIDTH, bottom: HEIGHT } : visibleArea(l);
}

/** Bouton converti en coordonnées du jeu. */
export function toGame(l: Layout, c: Circle): Circle {
  const { x, y, scale } = l.game;
  return { x: (c.x - x) / scale, y: (c.y - y) / scale, r: c.r / scale, hit: c.hit / scale };
}

/** Rectangle d'une image w×h agrandie pour couvrir toute la zone (centrée, proportions gardées). */
export function coverRect(area: { left: number; top: number; right: number; bottom: number }, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const aw = area.right - area.left;
  const ah = area.bottom - area.top;
  const k = Math.max(aw / w, ah / h);
  return { x: area.left + (aw - w * k) / 2, y: area.top + (ah - h * k) / 2, w: w * k, h: h * k };
}
