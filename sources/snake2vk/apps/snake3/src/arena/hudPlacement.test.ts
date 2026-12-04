import { describe, expect, it } from 'vitest';
import { hudPlacement } from './hudPlacement';

const FIELD = { left: 0, top: 0, right: 700, bottom: 480 };
const WIDE = { left: -170, top: 0, right: 870, bottom: 480 };

describe('hudPlacement', () => {
  it('ordinateur : comme avant (coins du terrain, carte en bas à droite)', () => {
    expect(hudPlacement(FIELD, null)).toEqual({ top: 0, leftX: 0, rightX: 700, bottom: 480, mapTop: false });
  });

  it('au toucher, pause à gauche : colonne de gauche après la pause, carte en haut', () => {
    const p = hudPlacement(WIDE, { x: -130, y: 40, r: 25, hit: 30 });
    expect(p.leftX).toBeGreaterThanOrEqual(-130 + 30);
    expect(p.rightX).toBe(870);
    expect(p.mapTop).toBe(true);
  });

  it('au toucher, pause à droite (gaucher) : classement avant la pause', () => {
    const p = hudPlacement(WIDE, { x: 830, y: 40, r: 25, hit: 30 });
    expect(p.leftX).toBe(-170);
    expect(p.rightX).toBeLessThanOrEqual(830 - 30);
    expect(p.mapTop).toBe(true);
  });
});
