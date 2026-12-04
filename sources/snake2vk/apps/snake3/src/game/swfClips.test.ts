import { describe, expect, it } from 'vitest';
import { clipFrame } from './entities';
import { BOMBE_IDLE, BONUS_ANIM, EXPLOSION, EXPLOSION_HIT } from './swfClips';

import bombeFxJson from '../../public/assets/hd/bombe_fx.json?raw';
import bombeJson from '../../public/assets/hd/bombe.json?raw';
import bonusAnimJson from '../../public/assets/hd/bonus_anim.json?raw';

/** Manifestes HD écrits par scripts/swf/export_clips.py, en même temps que swfClips.ts. */
const MANIFESTS: Record<string, string> = { bonus_anim: bonusAnimJson, bombe: bombeJson, bombe_fx: bombeFxJson };
const hd = (name: string) => JSON.parse(MANIFESTS[name]!) as { frames: number[][] };

describe('clipFrame', () => {
  it('joue le clip jusqu’au bout, puis reprend à l’image de boucle', () => {
    // Étincelle de la mèche : 7 images, puis `gotoAndPlay(2)`.
    expect(Array.from({ length: 14 }, (_, t) => clipFrame(t, 7, 2))).toEqual([0, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 1]);
    // Lames des ciseaux : 21 images en boucle.
    expect(clipFrame(21, 21, 1)).toBe(0);
    expect(clipFrame(20.9, 21, 1)).toBe(20);
  });
});

describe('clips du SWF', () => {
  it('ciseaux, 9 potions et mèche de la bombe sont animés sur le terrain', () => {
    expect(Object.keys(BONUS_ANIM).map(Number).sort((a, b) => a - b)).toEqual([1, 2, 3, 6, 9, 10, 11, 15, 19, 20, 25, 26, 37]);
    expect(BONUS_ANIM[1]![1]).toBe(21);
    expect(BONUS_ANIM[19]).toEqual([expect.any(Number), 7, 2]);
  });
  it('les tables tombent dans les atlas (une image dessinée pour chaque image de clip)', () => {
    const frames = hd('bonus_anim').frames;
    for (const [start, n] of Object.values(BONUS_ANIM)) {
      for (let k = 0; k < n; k++) expect(frames[start - 1 + k]![3]).toBeGreaterThan(0);
    }
    expect(hd('bombe').frames).toHaveLength(BOMBE_IDLE[0]);
    expect(hd('bombe_fx').frames).toHaveLength(2);
  });
  it('explosion : 21 images, le serpent saute à la 6e image du clip, l’onde passe au rouge-orange puis au jaune', () => {
    expect(EXPLOSION).toHaveLength(21);
    expect(EXPLOSION_HIT).toBe(4);
    const red = (c: number) => c >> 16;
    const green = (c: number) => (c >> 8) & 0xff;
    const blue = (c: number) => c & 0xff;
    const peak = EXPLOSION[4]!.onde![1];
    expect(red(peak)).toBe(255);
    expect(green(peak)).toBeGreaterThan(150);
    expect(blue(peak)).toBeLessThan(20);
    // Boule de feu tout du long, qui pâlit ; anneau de la 5e à la 13e image.
    expect(EXPLOSION.every((s) => s.feu)).toBe(true);
    expect(EXPLOSION.at(-1)!.feu![1]).toBe(0);
    expect(EXPLOSION.findIndex((s) => s.anneau)).toBe(3);
  });
});
