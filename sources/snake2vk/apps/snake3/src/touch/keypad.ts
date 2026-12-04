import { Container, Graphics, Text } from 'pixi.js';
import { FONT } from '../game/context';
import type { Bounds } from '../game/snake';

export const SHIFT = '⇧';
export const BACK = '⌫';
export const SPACE = ' ';
export const OK = 'ok';
export const CANCEL = 'annuler';

/**
 * Clavier du pseudo, dessiné dans le jeu : le clavier du téléphone cacherait l'écran et l'on ne
 * verrait plus ce qu'on écrit. AZERTY, chiffres, - et _ (les caractères permis d'un pseudo).
 */
export const KEY_ROWS: string[][] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['a', 'z', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['q', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm'],
  [SHIFT, 'w', 'x', 'c', 'v', 'b', 'n', '-', '_', BACK],
  [CANCEL, SPACE, OK],
];

export interface KeypadState {
  value: string;
  /** Prochaine lettre en majuscule (début de pseudo, ou ⇧). */
  shift: boolean;
}

/** Effet d'une touche (hors Valider / Annuler) sur le texte, limité à `max` caractères. */
export function pressKey(s: KeypadState, key: string, max: number): KeypadState {
  if (key === SHIFT) return { ...s, shift: !s.shift };
  if (key === BACK) {
    const value = [...s.value].slice(0, -1).join('');
    return { value, shift: value === '' };
  }
  if ([...s.value].length >= max) return s;
  const ch = s.shift ? key.toUpperCase() : key;
  return { value: s.value + ch, shift: false };
}

/** Largeur d'une touche de la dernière rangée, en touches normales. */
const WIDE: Record<string, number> = { [CANCEL]: 2.5, [SPACE]: 5, [OK]: 2.5 };
const LABELS: Record<string, string> = { [CANCEL]: 'Annuler', [SPACE]: 'espace', [OK]: 'Valider' };
const KEY_H = 48;
const GAP = 6;

/** Clavier tactile, posé en bas de `area` (coordonnées du jeu, toute la zone visible). */
export class Keypad {
  readonly container = new Container();
  private readonly letters: { key: string; text: Text }[] = [];

  constructor(parent: Container, area: Bounds, onKey: (key: string) => void) {
    const width = Math.min(area.right - area.left - 24, 860);
    const unit = (width - GAP * 9) / 10;
    const left = (area.left + area.right) / 2 - width / 2;
    let y = area.bottom - 12 - KEY_ROWS.length * (KEY_H + GAP) + GAP;
    for (const row of KEY_ROWS) {
      let x = left;
      for (const key of row) {
        const w = unit * (WIDE[key] ?? 1) + GAP * ((WIDE[key] ?? 1) - 1);
        const v = new Container();
        const special = key === OK || key === CANCEL || key === SHIFT || key === BACK;
        const bg = new Graphics()
          .roundRect(0, 0, w, KEY_H, 9)
          .fill({ color: key === OK ? 0x2f6a00 : special ? 0x1d2a10 : 0xffffff, alpha: key === OK ? 0.95 : special ? 0.75 : 0.9 })
          .stroke({ color: 0xffffff, width: 2, alpha: 0.6 });
        const text = new Text({
          text: LABELS[key] ?? key,
          style: { fontFamily: FONT, fontWeight: 'bold', fontSize: key.length > 1 ? 16 : 22, fill: special ? 0xffffff : 0x1f3a05 },
        });
        text.anchor.set(0.5);
        text.position.set(w / 2, KEY_H / 2);
        v.addChild(bg, text);
        v.position.set(x, y);
        v.eventMode = 'static';
        v.cursor = 'pointer';
        v.on('pointerdown', (e) => {
          e.stopPropagation();
          v.alpha = 0.6;
          onKey(key);
        });
        v.on('pointerup', () => (v.alpha = 1));
        v.on('pointerupoutside', () => (v.alpha = 1));
        this.container.addChild(v);
        if (/^[a-z]$/.test(key)) this.letters.push({ key, text });
        x += w + GAP;
      }
      y += KEY_H + GAP;
    }
    parent.addChild(this.container);
  }

  /** Lettres affichées en majuscules quand la prochaine le sera. */
  setShift(on: boolean): void {
    for (const l of this.letters) l.text.text = on ? l.key.toUpperCase() : l.key;
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
