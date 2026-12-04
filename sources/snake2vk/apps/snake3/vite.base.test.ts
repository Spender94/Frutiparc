import { describe, expect, it } from 'vitest';
import { resolveBase } from './vite.base';

describe('resolveBase', () => {
  it('garde le chemin du déploiement autonome par défaut', () => {
    expect(resolveBase({})).toBe('/frutisnake3/');
  });
  it('prend VITE_BASE quand il est fourni', () => {
    expect(resolveBase({ VITE_BASE: '/snake3-v2/' })).toBe('/snake3-v2/');
  });
  it('ajoute la barre finale manquante', () => {
    expect(resolveBase({ VITE_BASE: '/snake3-v2' })).toBe('/snake3-v2/');
  });
  it('ignore une valeur vide', () => {
    expect(resolveBase({ VITE_BASE: '' })).toBe('/frutisnake3/');
  });
});
