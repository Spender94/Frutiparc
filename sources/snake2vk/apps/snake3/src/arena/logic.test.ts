import { mulberry32 } from '@frutiback/arena-core';
import { describe, expect, it } from 'vitest';
import { playersLabel } from './arenaHud';
import { scatterDecor } from './decor';
import { rankMoves } from './ranking';

describe('rankMoves', () => {
  it('dit qui monte et qui descend entre deux classements', () => {
    const moves = rankMoves([1, 2, 3, 4], [2, 1, 3, 4]);
    expect(moves.get(2)).toBe('up');
    expect(moves.get(1)).toBe('down');
    expect(moves.has(3)).toBe(false);
  });

  it("ne marque pas un serpent qui vient d'entrer ou de disparaître", () => {
    const moves = rankMoves([1, 2], [3, 2]);
    expect(moves.has(3)).toBe(false);
    expect(moves.has(1)).toBe(false);
    expect(moves.has(2)).toBe(false);
  });
});

describe('scatterDecor', () => {
  it('sème le nombre de décors voulu, dans l’arène, de façon reproductible', () => {
    const a = scatterDecor(4000, 2000, 2, 3, mulberry32(7));
    expect(a).toHaveLength(16);
    for (const d of a) {
      expect(d.x).toBeGreaterThanOrEqual(0);
      expect(d.x).toBeLessThanOrEqual(4000);
      expect(d.y).toBeGreaterThanOrEqual(0);
      expect(d.y).toBeLessThanOrEqual(2000);
      expect(d.index).toBeGreaterThanOrEqual(0);
      expect(d.index).toBeLessThan(3);
    }
    expect(scatterDecor(4000, 2000, 2, 3, mulberry32(7))).toEqual(a);
  });

  it('ne sème rien sans décor disponible', () => {
    expect(scatterDecor(4000, 2000, 2, 0, mulberry32(7))).toEqual([]);
  });
});

describe('playersLabel', () => {
  it('accorde joueur et bot', () => {
    expect(playersLabel(1, 1)).toBe('1 joueur · 1 bot');
    expect(playersLabel(3, 17)).toBe('3 joueurs · 17 bots');
    expect(playersLabel(20, 0)).toBe('20 joueurs');
  });
});
