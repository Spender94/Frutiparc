import { describe, expect, it } from 'vitest';
import { type ArenaFruit, fruitEaten, fruitScale, FRUIT_REACH_MAX } from './fruits';
import { FRUIT_BOXES } from './fruitShapes';

const fruit = (kind: number, extra: Partial<ArenaFruit> = {}): ArenaFruit => ({
  uid: 1, kind, x: 1000, y: 1000, value: 1, giant: false, dropped: false, owner: 0, ...extra,
});
const box = (kind: number) => FRUIT_BOXES.slice((kind - 1) * 4, kind * 4) as [number, number, number, number];

describe('fruitEaten', () => {
  it('avale un gros fruit rare quand la tête passe sur son bord, loin de son centre', () => {
    const f = fruit(297);
    const right = f.x + box(297)[2] * fruitScale(f);
    // Tête posée juste à l'intérieur du bord droit du dessin : bien au-delà de l'ancienne portée (15 + 10).
    expect(right - f.x).toBeGreaterThan(60);
    expect(fruitEaten({ x: right - 6, y: f.y }, 15, f)).toBe(true);
  });

  it('ne l’avale pas quand la tête reste franchement à côté du dessin', () => {
    const f = fruit(297);
    const right = f.x + box(297)[2] * fruitScale(f);
    expect(fruitEaten({ x: right + 40, y: f.y }, 15, f)).toBe(false);
  });

  it('un petit fruit reste aussi facile qu’avant (portée tête + 10 depuis le centre)', () => {
    const f = fruit(4);
    expect(fruitEaten({ x: f.x + 24, y: f.y }, 15, f)).toBe(true);
    expect(fruitEaten({ x: f.x + 60, y: f.y }, 15, f)).toBe(false);
  });

  it('un fruit géant (×3) s’avale sur toute sa taille', () => {
    const f = fruit(150, { giant: true });
    const bottom = f.y + box(150)[3] * 3;
    expect(fruitEaten({ x: f.x, y: bottom - 8 }, 15, f)).toBe(true);
  });
});

describe('FRUIT_REACH_MAX', () => {
  it('couvre le plus grand dessin à l’échelle d’un fruit géant', () => {
    const extent = Math.max(...FRUIT_BOXES.map(Math.abs));
    expect(FRUIT_REACH_MAX).toBeGreaterThanOrEqual(extent * 3);
  });
});
