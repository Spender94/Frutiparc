import { Key, type Keyboard } from '@frutiback/mt-engine';
import { describe, expect, it } from 'vitest';
import { ControlKeys, TouchControls } from './controls';
import { layoutFor, NO_INSETS } from './layout';
import type { ControlState } from './steer';

const KEYS = [37, 39, 38] as const;
const state = (heading: number, extra: Partial<ControlState> = {}): ControlState => ({ heading, turnStep: 0.1, fourWay: false, canReverse: false, ...extra });

describe('ControlKeys', () => {
  it('tient → pour tourner vers la droite, rien dans l’axe', () => {
    const k = new ControlKeys(KEYS);
    expect(k.held(state(0), Math.PI / 2, false)).toEqual(new Set([39]));
    expect(k.held(state(Math.PI / 2), Math.PI / 2, false)).toEqual(new Set());
  });

  it('Accélérer tient ↑', () => {
    const k = new ControlKeys(KEYS);
    expect(k.held(state(0), null, true)).toEqual(new Set([38]));
  });

  it('Potion jaune : la flèche de la direction', () => {
    const k = new ControlKeys(KEYS);
    expect(k.held(state(0, { fourWay: true }), -Math.PI / 2, false)).toEqual(new Set([Key.UP]));
    expect(k.held(state(0, { fourWay: true }), Math.PI, false)).toEqual(new Set([Key.LEFT]));
  });

  it('plus de partie à piloter : rien n’est tenu', () => {
    const k = new ControlKeys(KEYS);
    k.held(state(0), 1, true);
    expect(k.held(null, 1, true)).toEqual(new Set());
  });

  it('Potion jaune : Accélérer ne tient pas ↑ (ce serait une direction)', () => {
    const k = new ControlKeys(KEYS);
    expect(k.held(state(0, { fourWay: true }), 0, true)).toEqual(new Set([Key.RIGHT]));
  });
});

describe('TouchControls', () => {
  it('annulation d’un doigt (geste système) : joystick et Accélérer relâchés', () => {
    const pressed = new Set<number>();
    const keys = { press: (c: number) => pressed.add(c), release: (c: number) => pressed.delete(c), tap: () => undefined } as unknown as Keyboard;
    const c = new TouchControls(keys, KEYS, () => true);
    const l = layoutFor(844, 390, NO_INSETS, false);
    c.setLayout(l);
    c.update(state(0));
    c.pointerDown(1, 100, 300);
    c.pointerMove(1, 100, 360);
    c.pointerDown(2, l.boost.x, l.boost.y);
    c.update(state(0));
    expect(pressed).toEqual(new Set([39, 38]));
    c.cancel(1);
    c.cancel(2);
    c.update(state(0));
    expect(pressed).toEqual(new Set());
  });

  it('perte de focus : tout est relâché', () => {
    const pressed = new Set<number>();
    const keys = { press: (c: number) => pressed.add(c), release: (c: number) => pressed.delete(c), tap: () => undefined } as unknown as Keyboard;
    const c = new TouchControls(keys, KEYS, () => true);
    c.setLayout(layoutFor(844, 390, NO_INSETS, false));
    c.update(state(0));
    c.pointerDown(1, 100, 300);
    c.pointerMove(1, 100, 360);
    c.update(state(0));
    c.cancelAll();
    c.update(state(0));
    expect(pressed).toEqual(new Set());
  });
});
