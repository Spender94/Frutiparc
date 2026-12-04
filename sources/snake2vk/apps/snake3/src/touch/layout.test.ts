import { describe, expect, it } from 'vitest';
import { coverRect, inCircle, layoutFor, NO_INSETS, sceneView, toGame, visibleArea, type Circle, type Layout } from './layout';

const SCREENS: [string, number, number][] = [
  ['19,5:9', 844, 390],
  ['16:9', 667, 375],
  ['4:3', 1024, 768],
];
const NOTCH = { top: 0, right: 47, bottom: 21, left: 47 };
const buttons = (l: Layout): Circle[] => [l.boost, l.action, l.reverse, l.pause];

describe('layoutFor', () => {
  it('ordinateur (fenêtre 700×480 agrandie) : terrain plein cadre', () => {
    const l = layoutFor(875, 600, NO_INSETS, false);
    expect(l.game).toEqual({ x: 0, y: 0, scale: 1.25 });
  });

  for (const [name, w, h] of SCREENS) {
    for (const insets of [NO_INSETS, NOTCH]) {
      for (const left of [false, true]) {
        it(`${name}, ${insets === NOTCH ? 'encoche' : 'sans encoche'}, ${left ? 'gaucher' : 'droitier'}`, () => {
          const l = layoutFor(w, h, insets, left);
          // Terrain entier, centré, aussi grand que possible dans la zone sûre.
          const gw = 700 * l.game.scale;
          const gh = 480 * l.game.scale;
          expect(gw).toBeLessThanOrEqual(w - insets.left - insets.right + 0.01);
          expect(gh).toBeLessThanOrEqual(h - insets.top - insets.bottom + 0.01);
          expect(Math.max(gw / (w - insets.left - insets.right), gh / (h - insets.top - insets.bottom))).toBeCloseTo(1);
          // Boutons dans la zone sûre, zones sensibles ≥ 48 px, sans chevauchement.
          for (const c of buttons(l)) {
            expect(c.hit).toBeGreaterThanOrEqual(24);
            expect(c.x - c.r).toBeGreaterThanOrEqual(insets.left);
            expect(c.x + c.r).toBeLessThanOrEqual(w - insets.right);
            expect(c.y - c.r).toBeGreaterThanOrEqual(insets.top);
            expect(c.y + c.r).toBeLessThanOrEqual(h - insets.bottom);
          }
          const bs = buttons(l);
          for (let i = 0; i < bs.length; i++)
            for (let j = i + 1; j < bs.length; j++) {
              const a = bs[i]!;
              const b = bs[j]!;
              expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.hit + b.hit);
            }
          // Joystick d'un côté, boutons d'action de l'autre, pause en haut côté joystick.
          expect(l.boost.x > w / 2).toBe(!left);
          expect(l.stickSide).toBe(left ? 'right' : 'left');
          expect(l.action.x > w / 2).toBe(!left);
          expect(l.pause.x > w / 2).toBe(left);
          expect(l.pause.y).toBeLessThan(h / 2);
        });
      }
    }
  }

  it('gaucher = miroir du droitier', () => {
    const r = layoutFor(844, 390, NO_INSETS, false);
    const l = layoutFor(844, 390, NO_INSETS, true);
    expect(l.boost.x).toBeCloseTo(844 - r.boost.x);
    expect(l.boost.y).toBeCloseTo(r.boost.y);
    expect(l.stickRest.x).toBeCloseTo(844 - r.stickRest.x);
  });
});

describe('inCircle', () => {
  it('utilise la zone sensible, plus large que le dessin', () => {
    const c = { x: 0, y: 0, r: 20, hit: 30 };
    expect(inCircle(c, 25, 0)).toBe(true);
    expect(inCircle(c, 31, 0)).toBe(false);
  });
});

describe('visibleArea', () => {
  it('ordinateur : exactement le terrain', () => {
    expect(visibleArea(layoutFor(875, 600, NO_INSETS, false))).toEqual({ left: 0, top: 0, right: 700, bottom: 480 });
  });

  it('téléphone allongé : tout l’écran, au-delà du terrain sur les côtés', () => {
    const l = layoutFor(844, 390, NO_INSETS, false);
    const v = visibleArea(l);
    expect(v.left).toBeLessThan(0);
    expect(v.right).toBeGreaterThan(700);
    expect(v.top).toBeCloseTo(0);
    expect(v.bottom).toBeCloseTo(480);
    expect((v.right - v.left) / (v.bottom - v.top)).toBeCloseTo(844 / 390);
  });

  it('toGame : bouton en coordonnées du jeu', () => {
    const l = layoutFor(844, 390, NO_INSETS, false);
    const c = toGame(l, l.pause);
    expect(c.x).toBeCloseTo((l.pause.x - l.game.x) / l.game.scale);
    expect(c.r).toBeCloseTo(l.pause.r / l.game.scale);
  });
});

describe('coverRect', () => {
  it('couvre toute la zone en gardant les proportions, centré', () => {
    const r = coverRect({ left: -170, top: 0, right: 870, bottom: 480 }, 700, 480);
    expect(r.w).toBeCloseTo(1040);
    expect(r.h).toBeCloseTo(1040 * (480 / 700));
    expect(r.x).toBeCloseTo(-170);
    expect(r.y + r.h / 2).toBeCloseTo(240);
  });
});

describe('sceneView', () => {
  it('limite la vue au terrain 700×480 quand on le demande', () => {
    const l = layoutFor(880, 740, NO_INSETS, false);
    expect(sceneView(l, true)).toEqual({ left: 0, top: 0, right: 700, bottom: 480 });
  });
  it('sinon : toute la zone visible, plus large que le terrain dans une fenêtre carrée', () => {
    const l = layoutFor(880, 740, NO_INSETS, false);
    expect(sceneView(l, false)).toEqual(visibleArea(l));
    expect(sceneView(l, false).bottom - sceneView(l, false).top).toBeGreaterThan(480);
  });
});
