import { describe, expect, it } from 'vitest';
import { BONUS_MAX, UNIQUE_BONUSES } from './const';
import { BonusMap, findKey, KEY_ALPHABET, keyRng, newKey, normalizeKey, type MapEntry } from './seedMap';

const size = () => ({ w: 20, h: 20 });
/** Vingt minutes de jeu. */
const HORIZON = 20 * 60 * 32;

function whole(key: string, horizon = HORIZON): MapEntry[] {
  return new BonusMap(key, size).until(horizon);
}

describe('clés de partie', () => {
  it('une clé neuve a six caractères de l’alphabet sans confusion', () => {
    for (let i = 0; i < 200; i++) {
      const k = newKey();
      expect(k).toMatch(/^[2-9A-HJKMNP-Z]{6}$/);
      expect(normalizeKey(k)).toBe(k);
    }
    expect(KEY_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it('la saisie est tolérante sur la casse et les séparateurs, stricte sur le reste', () => {
    expect(normalizeKey(' ab3-k9z ')).toBe('AB3K9Z');
    expect(normalizeKey('AB3K9')).toBeNull();
    expect(normalizeKey('AB3K9ZZ')).toBeNull();
    expect(normalizeKey('AB0K9Z')).toBeNull();
    expect(normalizeKey('ABOK9Z')).toBeNull();
  });
});

describe('clé collée', () => {
  it('retrouve la clé dans le texte copié de l’écran de score ou tapé à la main', () => {
    expect(findKey('QKMN7V')).toBe('QKMN7V');
    expect(findKey('  qkmn-7v\n')).toBe('QKMN7V');
    expect(findKey('Clé de la partie : QKMN7V (record : 65)')).toBe('QKMN7V');
    expect(findKey('Bonjour tout le monde')).toBeNull();
    expect(findKey('')).toBeNull();
  });
});

describe('carte des options', () => {
  it('même clé, même carte ; autre clé, autre carte', () => {
    expect(whole('AB3K9Z')).toEqual(whole('AB3K9Z'));
    expect(whole('AB3K9Z')).not.toEqual(whole('AB3K9Y'));
  });

  it('la carte ne dépend pas du rythme auquel on la déroule', () => {
    const m = new BonusMap('QWERTY', size);
    const pieces: MapEntry[] = [];
    // Pas irréguliers, comme un tmod qui varie d'une image à l'autre.
    let time = 0;
    for (let i = 0; time < 6000; i++) {
      time += 0.4 + (i % 7) * 0.31;
      pieces.push(...m.until(time));
    }
    expect(pieces).toEqual(whole('QWERTY', Math.floor(time)));
  });

  it('les uniques tombent au plus une fois', () => {
    for (const key of ['AB3K9Z', 'QWERTY', 'ZZZZZZ', '234567']) {
      const ids = whole(key).map((e) => e.id);
      for (const u of UNIQUE_BONUSES) expect(ids.filter((id) => id === u).length).toBeLessThanOrEqual(1);
    }
  });

  it('jamais plus de dix options vivantes à la fois', () => {
    const entries = whole('AB3K9Z');
    for (const e of entries) {
      const alive = entries.filter((o) => o.t <= e.t && o.t + o.life > e.t).length;
      expect(alive).toBeLessThanOrEqual(BONUS_MAX);
    }
  });

  it('les options tombent dans le terrain, avec une durée de vie de 300 à 449', () => {
    const entries = whole('AB3K9Z');
    expect(entries.length).toBeGreaterThan(20);
    for (const e of entries) {
      expect(e.id).toBeGreaterThanOrEqual(1);
      expect(e.id).toBeLessThanOrEqual(37);
      expect(e.life).toBeGreaterThanOrEqual(300);
      expect(e.life).toBeLessThan(450);
      expect(e.x).toBeGreaterThan(20);
      expect(e.x).toBeLessThan(680);
      expect(e.y).toBeGreaterThan(80);
    }
  });

  it('les suites d’une clé sont indépendantes', () => {
    const a = keyRng('AB3K9Z', 'options');
    const b = keyRng('AB3K9Z', 'coffre');
    expect([a(), a(), a()]).not.toEqual([b(), b(), b()]);
  });
});
