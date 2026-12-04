import { describe, expect, it } from 'vitest';
import { fruitPoints, fruitScale, fruitScore, SPECIES_MAX } from './fruits';

describe('fruitPoints (Const.fruit_points du vrai jeu)', () => {
  it.each([
    [1, 5],
    [40, 200],
    [41, 210],
    [90, 700],
    [150, 1900],
    [220, 4000],
    [260, 6000],
    [300, 10000],
  ])('le fruit %i rapporte %i points', (kind, points) => {
    expect(fruitPoints(kind)).toBe(points);
  });

  it('plus un fruit est rare, plus il rapporte', () => {
    for (let k = 2; k <= SPECIES_MAX; k++) expect(fruitPoints(k)).toBeGreaterThan(fruitPoints(k - 1));
  });
});

describe('fruitScore', () => {
  it('un fruit naturel rapporte ses points à qui le mange', () => {
    expect(fruitScore({ kind: 40, owner: 0 }, 7)).toBe(200);
  });
  it('un fruit lâché par un autre serpent rapporte ses points : restes d’un éliminé, fruits d’un autre', () => {
    expect(fruitScore({ kind: 3, owner: 5 }, 7)).toBe(15);
  });
  it('mais pas à celui qui l’a lâché en accélérant : pas de points à fabriquer en remangeant sa traîne', () => {
    expect(fruitScore({ kind: 3, owner: 5 }, 5)).toBe(0);
  });
});

describe('fruitScale : plus il est rare, plus il est gros', () => {
  it('croît avec l’espèce, de 0,8 à 1,5', () => {
    expect(fruitScale({ kind: 1, giant: false, dropped: false })).toBeCloseTo(0.8);
    expect(fruitScale({ kind: SPECIES_MAX, giant: false, dropped: false })).toBeCloseTo(1.5);
    for (let k = 2; k <= SPECIES_MAX; k++) {
      expect(fruitScale({ kind: k, giant: false, dropped: false })).toBeGreaterThan(fruitScale({ kind: k - 1, giant: false, dropped: false }));
    }
  });
  it('le fruit géant fait ×3 et un fruit lâché ×0,6, quelle que soit l’espèce', () => {
    expect(fruitScale({ kind: 200, giant: true, dropped: false })).toBe(3);
    expect(fruitScale({ kind: 200, giant: false, dropped: true })).toBe(0.6);
  });
});
