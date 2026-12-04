import type { SoundManager } from '@frutiback/mt-engine';
import { describe, expect, it, vi } from 'vitest';
import { applySoundOptions, keyName, onOffLabel, textResolution } from './menuOptions';
import { CHANNEL_MUSIC_1, CHANNEL_MUSIC_2, CHANNEL_SOUNDS } from './context';
import type { SaveData } from './save';

describe('keyName', () => {
  it.each([
    [37, 'gauche'],
    [39, 'droite'],
    [38, 'haut'],
    [40, 'bas'],
    [32, 'espace'],
    [49, '1'],
    [75, 'K'],
    [103, 'pav 7'],
    [999, '999'],
  ])('le code %i s’écrit %s', (code, name) => {
    expect(keyName(code)).toBe(name);
  });
});

describe('onOffLabel', () => {
  it('musique : au féminin singulier', () => {
    expect(onOffLabel('music', true)).toBe('activée');
    expect(onOffLabel('music', false)).toBe('désactivée');
  });
  it('effets sonores : au masculin pluriel', () => {
    expect(onOffLabel('effects', true)).toBe('activés');
    expect(onOffLabel('effects', false)).toBe('désactivés');
  });
});

describe('textResolution', () => {
  it('suit l’échelle d’affichage pour que le texte reste net', () => {
    expect(textResolution(1, 1)).toBe(1);
    expect(textResolution(2, 1.5)).toBe(3);
  });
  it('ne descend pas sous 1 et reste bornée à 4', () => {
    expect(textResolution(1, 0.5)).toBe(1);
    expect(textResolution(3, 3)).toBe(4);
  });
});

describe('textResolution', () => {
  it('suit l’échelle d’affichage pour que le texte reste net', () => {
    expect(textResolution(1, 1)).toBe(1);
    expect(textResolution(2, 1.5)).toBe(3);
  });
  it('ne descend pas sous 1 et reste bornée à 4', () => {
    expect(textResolution(1, 0.5)).toBe(1);
    expect(textResolution(3, 3)).toBe(4);
  });
});

describe('applySoundOptions', () => {
  const run = (music: boolean, effects: boolean) => {
    const enable = vi.fn();
    applySoundOptions({ enable } as unknown as SoundManager, { music, effects } as SaveData);
    return Object.fromEntries(enable.mock.calls as [number, boolean][]);
  };

  it('la musique règle les deux canaux de musique (menu, Challenge, Arène), les effets le canal des bruitages', () => {
    expect(run(false, true)).toEqual({ [CHANNEL_MUSIC_1]: false, [CHANNEL_MUSIC_2]: false, [CHANNEL_SOUNDS]: true });
    expect(run(true, false)).toEqual({ [CHANNEL_MUSIC_1]: true, [CHANNEL_MUSIC_2]: true, [CHANNEL_SOUNDS]: false });
  });
  it('tout activé, tout désactivé', () => {
    expect(Object.values(run(true, true)).every(Boolean)).toBe(true);
    expect(Object.values(run(false, false)).some(Boolean)).toBe(false);
  });
});
