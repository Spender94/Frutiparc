import { describe, expect, it } from 'vitest';
import { applyBonus, BONUS, BONUS_DURATION, type BonusHost, CANNE_MUL, type FruitOptions, pickBonusId } from './bonuses';
import { arenaConfig } from './config';
import { speciesValue } from './fruits';
import { dist } from './geometry';
import { mulberry32 } from './rng';
import { ArenaSnake } from './snake';

function setup(len = 20) {
  const fruits: { x: number; y: number; kind: number; value: number; opts?: FruitOptions }[] = [];
  const bombs: [number, number, number][] = [];
  const cuts: number[] = [];
  const host: BonusHost = {
    rng: mulberry32(3),
    spawnFruit: (x, y, kind, value, opts) => {
      fruits.push({ x, y, kind, value, opts });
    },
    placeBomb: (owner, x, y) => {
      bombs.push([owner, x, y]);
    },
    cutTail: (_s, n) => {
      cuts.push(n);
    },
  };
  const s = new ArenaSnake(arenaConfig(), { id: 7, name: 'moi', isBot: false, colorIndex: 0, pos: { x: 1000, y: 1000 }, ang: 0 });
  s.len = len;
  return { host, s, fruits, bombs, cuts };
}

describe('bonus', () => {
  it('tire les bonus avec les poids d’origine (la dynamite domine) et les trois ajouts en fin de tirage', () => {
    expect(pickBonusId(() => 0)).toBe(BONUS.COFFRE);
    expect(pickBonusId(() => 0.9999)).toBe(BONUS.DOUBLE);
    const rng = mulberry32(5);
    const counts = new Map<number, number>();
    for (let i = 0; i < 1000; i++) {
      const id = pickBonusId(rng);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const max = [...counts.entries()].reduce((a, b) => (b[1] > a[1] ? b : a));
    expect(max[0]).toBe(BONUS.DYNAMITE);
  });

  it('coffre : 10 à 19 fruits jaillissent autour', () => {
    const { host, s, fruits } = setup();
    applyBonus(host, s, BONUS.COFFRE);
    expect(fruits.length).toBeGreaterThanOrEqual(10);
    expect(fruits.length).toBeLessThanOrEqual(19);
    for (const f of fruits) expect(dist(f, s)).toBeLessThanOrEqual(100);
  });

  it('canne : un fruit géant ×10 tombe devant', () => {
    const { host, s, fruits } = setup();
    applyBonus(host, s, BONUS.CANNE);
    expect(fruits).toHaveLength(1);
    const f = fruits[0]!;
    expect(f.opts?.giant).toBe(true);
    expect(f.value).toBeCloseTo(speciesValue(f.kind) * CANNE_MUL);
    expect(f.x).toBeCloseTo(1060);
  });

  it('pilule, potion bleue et poupée : effets temporaires', () => {
    const { host, s } = setup();
    for (const id of [BONUS.PILULE, BONUS.POTION_BLEUE, BONUS.POUPEE]) {
      applyBonus(host, s, id);
      expect(s.effects.find((e) => e.id === id)?.remaining).toBe(BONUS_DURATION[id]);
    }
  });

  it('bombe : posée sous la tête', () => {
    const { host, s, bombs } = setup();
    applyBonus(host, s, BONUS.BOMBE);
    expect(bombs).toEqual([[7, 1000, 1000]]);
  });

  it('dynamite : 20 % de la longueur, au moins 3 tronçons', () => {
    const a = setup(20);
    applyBonus(a.host, a.s, BONUS.DYNAMITE);
    expect(a.cuts).toEqual([4]);
    const b = setup(10);
    applyBonus(b.host, b.s, BONUS.DYNAMITE);
    expect(b.cuts).toEqual([3]);
  });
});
