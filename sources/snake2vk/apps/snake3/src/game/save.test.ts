import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSave, recordFruit, type SaveData } from './save';

describe('loadSave', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('une ancienne sauvegarde sans leftHanded donne droitier', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ record: 12 }) });
    const s = loadSave();
    expect(s.leftHanded).toBe(false);
    expect(s.record).toBe(12);
  });

  it('une ancienne sauvegarde garde musique et effets sonores activés', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ record: 12 }) });
    const s = loadSave();
    expect(s.music).toBe(true);
    expect(s.effects).toBe(true);
  });
});

describe('recordFruit', () => {
  it('compte le fruit mangé pour l’Encyclopéfruit', () => {
    const s = { fruits: { 3: 2 } } as unknown as SaveData;
    recordFruit(s, 3, true);
    recordFruit(s, 7, true);
    expect(s.fruits).toEqual({ 3: 3, 7: 1 });
  });
  it('version test (sans scores) : aucun fruit n’est compté', () => {
    const s = { fruits: { 3: 2 } } as unknown as SaveData;
    recordFruit(s, 3, false);
    recordFruit(s, 7, false);
    expect(s.fruits).toEqual({ 3: 2 });
  });
});
