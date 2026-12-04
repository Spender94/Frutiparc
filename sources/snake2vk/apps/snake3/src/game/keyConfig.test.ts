import { describe, expect, it } from 'vitest';
import { assignKey, isDefaultKeyConfig, isReservedKey, loadKeyConfig } from './keyConfig';

const Q = 81;
const D = 68;
const Z = 90;

describe('isReservedKey', () => {
  it.each([
    [27, 'Échap'],
    [32, 'Espace'],
    [40, '↓'],
    [77, 'M'],
    [13, 'Entrée'],
    [9, 'Tab'],
    [116, 'F5'],
    [229, 'composition'],
    [0, 'inconnue'],
  ])('le code %i (%s) est réservé', (code) => {
    expect(isReservedKey(code)).toBe(true);
  });
  it.each([37, 39, 38, Q, D, Z, 100, 16])('le code %i peut diriger le serpent', (code) => {
    expect(isReservedKey(code)).toBe(false);
  });
});

describe('assignKey', () => {
  it('remplace la touche de l’action choisie', () => {
    expect(assignKey([37, 39, 38], 0, Q)).toEqual([Q, 39, 38]);
    expect(assignKey([Q, 39, 38], 1, D)).toEqual([Q, D, 38]);
    expect(assignKey([Q, D, 38], 2, Z)).toEqual([Q, D, Z]);
  });
  it('une touche déjà prise est échangée avec l’autre action', () => {
    expect(assignKey([37, 39, 38], 0, 39)).toEqual([39, 37, 38]);
    expect(assignKey([37, 39, 38], 2, 37)).toEqual([38, 39, 37]);
  });
  it('reprendre la même touche ne change rien', () => {
    expect(assignKey([37, 39, 38], 1, 39)).toEqual([37, 39, 38]);
  });
  it('refuse une touche réservée sans toucher à la configuration', () => {
    const config = [37, 39, 38];
    expect(assignKey(config, 0, 32)).toBeNull();
    expect(config).toEqual([37, 39, 38]);
  });
});

describe('loadKeyConfig', () => {
  it('sans touches enregistrées : ← → ↑', () => {
    expect(loadKeyConfig(undefined)).toEqual([37, 39, 38]);
  });
  it('reprend les touches enregistrées', () => {
    expect(loadKeyConfig([Q, D, Z])).toEqual([Q, D, Z]);
  });
  it.each([
    ['trop courtes', [Q, D]],
    ['en double', [Q, Q, Z]],
    ['réservées', [Q, D, 32]],
    ['pas des nombres', ['Q', 'D', 'Z']],
    ['pas une liste', 'QDZ'],
  ])('touches %s : celles par défaut', (_, saved) => {
    expect(loadKeyConfig(saved)).toEqual([37, 39, 38]);
  });
});

describe('isDefaultKeyConfig', () => {
  it('reconnaît ← → ↑', () => {
    expect(isDefaultKeyConfig([37, 39, 38])).toBe(true);
    expect(isDefaultKeyConfig([Q, D, Z])).toBe(false);
  });
});
