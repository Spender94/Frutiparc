import { arenaConfig, ArenaSnake } from '@frutiback/arena-core';
import { describe, expect, it } from 'vitest';
import { Prediction, SNAP_DISTANCE } from './prediction';

const cfg = arenaConfig();
const make = () => new ArenaSnake(cfg, { id: 1, name: 'moi', isBot: false, colorIndex: 0, pos: { x: 1000, y: 1000 }, ang: 0 });

describe('Prediction', () => {
  it('avec 5 pas de latence, retombe exactement sur le serveur une fois tout acquitté', () => {
    const server = make();
    const p = new Prediction(make());
    const LAT = 5;
    const inFlight: { seq: number; turn: -1 | 0 | 1; boost: boolean }[] = [];
    const states: { at: number; state: ReturnType<ArenaSnake['state']>; ack: number }[] = [];
    for (let t = 0; t < 200; t++) {
      if (t < 150) {
        const sent = p.step({ turn: t % 20 < 7 ? 1 : t % 20 < 12 ? -1 : 0, boost: t % 50 > 40 });
        inFlight.push(sent);
      }
      // Le serveur reçoit les touches LAT pas plus tard et en applique une par pas.
      const arrived = inFlight.filter((i) => i.seq <= t - LAT + 1);
      const next = arrived.shift();
      if (next) {
        inFlight.splice(inFlight.indexOf(next), 1);
        server.step(next);
        states.push({ at: t + LAT, state: server.state(), ack: next.seq });
      }
      for (const s of states.filter((x) => x.at === t)) p.reconcile(s.state, s.ack);
    }
    for (const s of states) if (s.at >= 200) p.reconcile(s.state, s.ack);
    expect(p.ghost.state()).toEqual(server.state());
  });

  it('un petit écart est rattrapé en douceur, un grand écart d’un coup', () => {
    const p = new Prediction(make());
    p.step({ turn: 0, boost: false });
    const near = { ...p.ghost.state(), x: p.ghost.x + 20 };
    p.reconcile(near, 1);
    expect(Math.abs(p.offsetX)).toBeCloseTo(20);
    const d1 = p.display(1);
    expect(d1.x).toBeCloseTo(p.ghost.x - 20);
    p.display(10);
    expect(Math.abs(p.offsetX)).toBeLessThan(20);
    const far = { ...p.ghost.state(), x: p.ghost.x + SNAP_DISTANCE + 100 };
    p.reconcile(far, 1);
    expect(p.offsetX).toBe(0);
  });

  it("onglet revenu après une longue absence : l'écart accumulé est appliqué d'un coup", () => {
    const p = new Prediction(make());
    p.step({ turn: 0, boost: false });
    p.display(1, 0);
    // Onglet caché : des recalages arrivent mais l'affichage ne tourne plus.
    for (let i = 0; i < 3; i++) p.reconcile({ ...p.ghost.state(), x: p.ghost.x + 100 }, 1);
    const d = p.display(1, 5000);
    expect(d.x).toBeCloseTo(p.ghost.x);
    expect(p.offsetX).toBe(0);
  });
});
