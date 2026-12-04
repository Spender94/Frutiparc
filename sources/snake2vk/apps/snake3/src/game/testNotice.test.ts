import { describe, expect, it } from 'vitest';
import { OFFLINE_NOTICE } from '../arena/offlineNotice';
import { TEST_NOTICE, launchNotice, testIntro } from './testNotice';


describe('TEST_NOTICE', () => {
  it('dit que c’est une version test sans score', () => {
    expect(TEST_NOTICE).toBe('Version test, aucun score n’est enregistré');
  });
});

describe('testIntro', () => {
  it('explique la version test et renvoie au forum', () => {
    const t = testIntro(false);
    expect(t.startsWith(TEST_NOTICE)).toBe(true);
    expect(t).toContain('nouvelle technologie');
    expect(t).toContain('forum «\u00a0Jeux Frutiparc\u00a0»');
    expect(t).not.toContain('bots');
  });
  it('prévient en plus des bots dans l’Arène hors ligne', () => {
    expect(testIntro(true)).toContain('contre des bots');
  });
});

describe('launchNotice', () => {
  it('build sans scores : le message de version test avant Challenge et Entraînement', () => {
    expect(launchNotice('game', true, true)).toBe(testIntro(false));
  });
  it('build sans scores : un seul message avant l’Arène hors ligne, bots compris', () => {
    expect(launchNotice('arena', true, true)).toBe(testIntro(true));
  });
  it('build normal : rien avant une partie, l’avis des bots seul avant l’Arène hors ligne', () => {
    expect(launchNotice('game', false, true)).toBeNull();
    expect(launchNotice('arena', false, true)).toBe(OFFLINE_NOTICE);
    expect(launchNotice('arena', false, false)).toBeNull();
  });
});
