import { afterEach, describe, expect, it, vi } from 'vitest';
import { GroundQuake } from './quake';

describe('GroundQuake', () => {
  afterEach(() => vi.restoreAllMocks());

  it("un fruit attend sa place de départ, s'envole, puis se pose à sa nouvelle place", () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const q = new GroundQuake();
    const f = { uid: 1, x: 515, y: 500 };
    q.hop(1, 500, 500, 5, false);
    expect(q.fruitPos(f)).toEqual({ x: 500, y: 500 });
    let lifted = false;
    for (let i = 0; i < 40; i++) {
      q.update(1);
      if (q.fruitPos(f).y < 500 - 3) lifted = true;
    }
    expect(lifted).toBe(true);
    expect(q.fruitPos(f)).toEqual({ x: 515, y: 500 });
  });

  it('fait trembler le sol au début, plus du tout à la fin', () => {
    const q = new GroundQuake();
    q.rumble();
    q.update(1);
    const early = [...Array(20)].some(() => {
      const p = q.shake({ x: 100, y: 100 });
      return p.x !== 100 || p.y !== 100;
    });
    expect(early).toBe(true);
    for (let i = 0; i < 60; i++) q.update(1);
    expect(q.shake({ x: 100, y: 100 })).toEqual({ x: 100, y: 100 });
  });
});
