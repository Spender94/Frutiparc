import { describe, expect, it } from 'vitest';
import { ARENA_COLORS, BATTLE_COLORS } from './config';
import { angleDiff, dist, distToSegment } from './geometry';
import { normalizePseudo } from './pseudo';
import { mulberry32 } from './rng';

describe('mulberry32', () => {
  it('donne la même suite pour la même graine', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
  });

  it('reste dans [0, 1[ et dépend de la graine', () => {
    const r = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe('géométrie', () => {
  it('mesure les distances', () => {
    expect(dist({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(distToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3);
    expect(distToSegment({ x: 13, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
  });

  it("ramène l'écart d'angle dans ]-π, π]", () => {
    expect(angleDiff(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(angleDiff(0, (3 * Math.PI) / 2)).toBeCloseTo(-Math.PI / 2);
    expect(angleDiff(3, -3)).toBeCloseTo(2 * Math.PI - 6);
  });
});

describe('normalizePseudo', () => {
  it('accepte lettres (accentuées comprises), chiffres, espace, - et _', () => {
    expect(normalizePseudo('Kiwi')).toBe('Kiwi');
    expect(normalizePseudo('Pomme chauve')).toBe('Pomme chauve');
    expect(normalizePseudo('  Gérôme_42 ')).toBe('Gérôme_42');
    expect(normalizePseudo('pain-pêche')).toBe('pain-pêche');
  });

  it('refuse les pseudos trop courts, trop longs, vides ou avec des symboles', () => {
    expect(normalizePseudo('ab')).toBeNull();
    expect(normalizePseudo('a'.repeat(17))).toBeNull();
    expect(normalizePseudo('   ')).toBeNull();
    expect(normalizePseudo('Kiwi🍎')).toBeNull();
    expect(normalizePseudo('<b>moi</b>')).toBeNull();
  });
});

describe('ARENA_COLORS', () => {
  it('les 4 couleurs du Battle puis bleu, violet et rose', () => {
    expect(ARENA_COLORS.slice(0, 4)).toEqual(BATTLE_COLORS);
    expect(ARENA_COLORS).toHaveLength(7);
  });
});
