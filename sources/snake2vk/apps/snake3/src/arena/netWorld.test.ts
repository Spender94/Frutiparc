import { ARENA_COLORS, arenaConfig } from '@frutiback/arena-core';
import type { NetSnakeEnter, Snapshot } from '@frutiback/arena-protocol';
import { describe, expect, it } from 'vitest';
import { interpolate, NetWorld } from './netWorld';

function snap(tick: number, over: Partial<Snapshot> = {}): Snapshot {
  return { t: 'snapshot', tick, ack: 0, self: null, enter: [], update: [], leave: [], fruitsAdd: [], fruitsRemove: [], fruitsMove: [], bonusesAdd: [], bonusesRemove: [], bombsAdd: [], bombsRemove: [], events: [], ...over };
}

const enter: NetSnakeEnter = {
  id: 5,
  name: 'Kiwi',
  isBot: false,
  colorIndex: 3,
  skin: null,
  x: 1000,
  y: 1000,
  ang: 0,
  len: 10,
  boosting: false,
  effects: [],
  body: Array.from({ length: 11 }, (_, i) => ({ x: 750 + i * 25, y: 1000 })),
};

describe('NetWorld', () => {
  const cfg = arenaConfig({ colors: ARENA_COLORS });

  it('un serpent entre avec son corps, puis glisse entre deux états reçus', () => {
    const w = new NetWorld(cfg);
    w.apply(snap(100, { enter: [enter] }));
    const s = w.snakes.get(5)!;
    expect(s.colorIndex).toBe(3);
    expect(s.segments(false)).toHaveLength(10);
    w.apply(snap(102, { update: [{ id: 5, x: 1020, y: 1000, ang: 0, len: 11, boosting: true, effects: [] }] }));
    w.render(101, null);
    expect(s.x).toBeCloseTo(1010);
    w.render(102, null);
    expect(s.x).toBeCloseTo(1020);
    expect(s.len).toBe(11);
  });

  it('ignore la mise à jour d’un serpent jamais annoncé', () => {
    const w = new NetWorld(cfg);
    expect(() => w.apply(snap(1, { update: [{ id: 99, x: 1, y: 1, ang: 0, len: 10, boosting: false, effects: [] }] }))).not.toThrow();
    w.render(1, null);
    expect(w.snakes.size).toBe(0);
  });

  it('leave retire le serpent ; fruits, bonus et bombes suivent les ajouts et retraits', () => {
    const w = new NetWorld(cfg);
    w.apply(snap(1, {
      enter: [enter],
      fruitsAdd: [{ uid: 1, kind: 2, x: 5, y: 6, value: 1, giant: false, dropped: false, owner: 0 }],
      bonusesAdd: [{ uid: 2, id: 5, x: 1, y: 1 }],
      bombsAdd: [{ uid: 3, owner: 5, x: 1, y: 1, black: true, remaining: 10 }],
    }));
    w.tickBombs();
    expect(w.bombs.get(3)!.remaining).toBe(9);
    w.apply(snap(3, { leave: [5], fruitsMove: [{ uid: 1, x: 50, y: 60 }] }));
    expect(w.snakes.has(5)).toBe(false);
    expect(w.fruits.get(1)).toMatchObject({ x: 50, y: 60 });
    w.apply(snap(5, { fruitsRemove: [1], bonusesRemove: [2], bombsRemove: [3] }));
    expect(w.fruits.size + w.bonuses.size + w.bombs.size).toBe(0);
  });

  it('interpole l’angle par le plus court chemin', () => {
    const a = { tick: 0, x: 0, y: 0, ang: 3.1, len: 10, boosting: false, effects: [] };
    const b = { tick: 2, x: 0, y: 0, ang: -3.1, len: 10, boosting: false, effects: [] };
    expect(Math.abs(interpolate([a, b], 1).ang)).toBeGreaterThan(3.1);
  });
});
