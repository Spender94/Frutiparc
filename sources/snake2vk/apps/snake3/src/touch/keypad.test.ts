import { describe, expect, it } from 'vitest';
import { BACK, KEY_ROWS, pressKey, SHIFT, SPACE } from './keypad';

const type = (keys: string[], start = '') => keys.reduce((s, k) => pressKey(s, k, 12), { value: start, shift: start === '' });

describe('pressKey', () => {
  it('majuscule automatique en début de pseudo, puis minuscules', () => {
    expect(type(['p', 'o', 'u']).value).toBe('Pou');
  });

  it('⇧ ne vaut que pour la lettre suivante', () => {
    const s = type(['a', SHIFT, 'b', 'c']);
    expect(s.value).toBe('ABc');
    expect(s.shift).toBe(false);
  });

  it('espace, chiffres et symboles', () => {
    expect(type(['a', SPACE, '4', '-', '_']).value).toBe('A 4-_');
  });

  it('effacer, et majuscule de nouveau quand le pseudo est vide', () => {
    const s = type(['a', 'b', BACK, BACK]);
    expect(s.value).toBe('');
    expect(s.shift).toBe(true);
    expect(type(['x', 'y', BACK]).value).toBe('X');
  });

  it('longueur maximale', () => {
    expect(type(Array(20).fill('z')).value).toHaveLength(12);
  });

  it('le clavier contient lettres, chiffres, - _ espace et effacement', () => {
    const all = KEY_ROWS.flat();
    for (const k of ['a', 'z', 'm', 'w', '0', '9', '-', '_', SPACE, BACK, SHIFT]) expect(all).toContain(k);
  });
});
