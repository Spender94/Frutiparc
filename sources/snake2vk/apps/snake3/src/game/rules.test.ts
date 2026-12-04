import { describe, expect, it } from 'vitest';
import { fruitImageIndex, fruitName, fruitPoints, genFruitId, isRotten } from './rules';

describe('fruitPoints (Const.fruit_points)', () => {
  it('suit les paliers d’origine', () => {
    expect(fruitPoints(1)).toBe(5);
    expect(fruitPoints(40)).toBe(200);
    expect(fruitPoints(41)).toBe(210);
    expect(fruitPoints(90)).toBe(700);
    expect(fruitPoints(150)).toBe(1900);
    expect(fruitPoints(220)).toBe(4000);
    expect(fruitPoints(260)).toBe(6000);
    expect(fruitPoints(300)).toBe(10000);
  });

  it('rend les fruits pourris négatifs', () => {
    expect(fruitPoints(321)).toBe(-250);
    expect(fruitPoints(342)).toBe(-5500);
    expect(isRotten(321)).toBe(true);
    expect(isRotten(300)).toBe(false);
  });
});

describe('genFruitId', () => {
  it('reste dans les 60 premiers fruits quand la barre est vide', () => {
    // 1er tirage : id ; 2e tirage : pourri si 0.
    const seq = [0.999, 0.5];
    const id = genFruitId(0, () => seq.shift()!);
    expect(id).toBe(60);
  });

  it('peut atteindre le fruit 300 barre pleine', () => {
    const seq = [0.999, 0.5];
    expect(genFruitId(150, () => seq.shift()!)).toBe(300);
  });

  it('ne tire jamais de fruit pourri : le 1 % est dans gen_fruit, une seule fois (Game.as)', () => {
    // Un seul tirage, celui de l'id : le premier fruit, jamais 321.
    let calls = 0;
    expect(genFruitId(0, () => (calls++, 0))).toBe(1);
    expect(calls).toBe(1);
  });
});

describe('noms et images', () => {
  it('fait correspondre les ids pourris aux images 301..322', () => {
    expect(fruitImageIndex(300)).toBe(300);
    expect(fruitImageIndex(321)).toBe(301);
    expect(fruitImageIndex(342)).toBe(322);
  });

  it('retrouve les noms d’origine', () => {
    expect(fruitName(1)).toBe('pokiros');
    expect(fruitName(300)).toBe('cornette mauve de Malaisie');
    expect(fruitName(321)).toBe('pichte-aigre');
    expect(fruitName(342)).toBe("l'infâme pamplefrousse");
  });
});
