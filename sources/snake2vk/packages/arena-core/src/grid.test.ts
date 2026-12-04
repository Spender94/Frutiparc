import { describe, expect, it } from 'vitest';
import { arenaConfig } from './config';
import { commonSpecies, fruitTarget, randomSpecies, SPECIES_MAX, speciesValue } from './fruits';
import { SpatialGrid } from './grid';
import { mulberry32 } from './rng';

describe('SpatialGrid', () => {
  it('retrouve les objets proches, y compris en coordonnées négatives', () => {
    const g = new SpatialGrid<string>(200);
    g.insert(10, 10, 'a');
    g.insert(450, 10, 'b');
    g.insert(-30, -30, 'c');
    expect(g.near(0, 0, 50).sort()).toEqual(['a', 'c']);
    expect(g.near(450, 10, 5)).toEqual(['b']);
    g.clear();
    expect(g.near(0, 0, 50)).toEqual([]);
  });
});

describe('fruits', () => {
  it('tire surtout des espèces courantes, parfois des rares', () => {
    const rng = mulberry32(1);
    let sum = 0;
    for (let i = 0; i < 1000; i++) {
      const k = randomSpecies(rng);
      expect(k).toBeGreaterThanOrEqual(1);
      expect(k).toBeLessThanOrEqual(SPECIES_MAX);
      sum += k;
    }
    expect(sum / 1000).toBeLessThan(100);
  });

  it('donne de 0,5 à 3 tronçons selon la rareté', () => {
    expect(speciesValue(1)).toBe(0.5);
    expect(speciesValue(SPECIES_MAX)).toBe(3);
  });

  it('habille les fruits lâchés en espèce courante', () => {
    const rng = mulberry32(2);
    for (let i = 0; i < 100; i++) {
      const k = commonSpecies(rng);
      expect(k).toBeGreaterThanOrEqual(1);
      expect(k).toBeLessThanOrEqual(20);
    }
  });

  it('vise 900 fruits sur la carte par défaut', () => {
    expect(fruitTarget(arenaConfig())).toBe(900);
    expect(fruitTarget(arenaConfig({ fruitDensity: Infinity }))).toBe(0);
  });
});
