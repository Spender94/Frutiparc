import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { GameContext } from './context';
import { Thunder } from './scares';

describe('Thunder', () => {
  it('l’éclair couvre tout l’écran d’un téléphone, au-delà du terrain 700×480', () => {
    const ctx = { sound: { play: () => undefined } } as unknown as GameContext;
    const sky = new Container();
    const thunder = new Thunder(ctx, sky, null, [10, 20], true, false);
    thunder.strike();
    const b = sky.children[0]!.getLocalBounds();
    // iPhone en paysage : zone visible d'environ -170 à 870 sur 0 à 480.
    expect(b.minX).toBeLessThanOrEqual(-400);
    expect(b.maxX).toBeGreaterThanOrEqual(1100);
    expect(b.minY).toBeLessThanOrEqual(-200);
    expect(b.maxY).toBeGreaterThanOrEqual(700);
  });
});
