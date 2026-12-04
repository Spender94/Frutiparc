import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEY_RECORDS_MAX, loadSave, recordFruit, saveKeyRecord, type SaveData } from './save';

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

describe('saveKeyRecord', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('garde le meilleur score de chaque clé, la plus récente en dernier', () => {
    vi.stubGlobal('localStorage', { setItem: () => {} });
    const s = { keyRecords: [['234567', 50], ['AB3K9Z', 80]] } as unknown as SaveData;
    expect(saveKeyRecord(s, '234567', 30)).toEqual({ score: 30, oldRecord: 50, record: 50 });
    expect(s.keyRecords).toEqual([['AB3K9Z', 80], ['234567', 50]]);
    expect(saveKeyRecord(s, 'QWERTY', 12).oldRecord).toBe(0);
    expect(saveKeyRecord(s, 'AB3K9Z', 90).record).toBe(90);
  });

  it('oublie les clés les plus anciennes au-delà de la limite', () => {
    vi.stubGlobal('localStorage', { setItem: () => {} });
    const s = {} as SaveData;
    for (let i = 0; i < KEY_RECORDS_MAX + 5; i++) saveKeyRecord(s, `K${i}`, i);
    expect(s.keyRecords!.length).toBe(KEY_RECORDS_MAX);
    expect(s.keyRecords![0]![0]).toBe('K5');
  });
});
