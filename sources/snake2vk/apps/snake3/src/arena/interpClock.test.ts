import { describe, expect, it } from 'vitest';
import { InterpClock } from './interpClock';

/** États reçus tous les 2 pas (50 ms) ; `late(i)` : retard de livraison de l'état n° i (ms). */
function run(clock: InterpClock, from: number, count: number, late: (i: number) => number = () => 0) {
  const arrivals = Array.from({ length: count }, (_, i) => ({ tick: 2 * (from + i), at: 50 * (from + i) + late(from + i) })).sort((a, b) => a.at - b.at);
  const seen: { at: number; render: number; newest: number }[] = [];
  let newest = 0;
  let k = 0;
  for (let t = 50 * from; t < 50 * (from + count); t += 16) {
    while (k < arrivals.length && arrivals[k]!.at <= t) {
      clock.onSnapshot(arrivals[k]!.tick, arrivals[k]!.at);
      newest = Math.max(newest, arrivals[k]!.tick);
      k++;
    }
    if (newest > 0) seen.push({ at: t, render: clock.renderTick(t), newest });
  }
  return seen;
}

describe('InterpClock', () => {
  it('livraison régulière : 4 pas (100 ms) derrière le dernier état, au rythme de 40 pas/s', () => {
    const c = new InterpClock();
    const seen = run(c, 1, 100);
    const end = seen.at(-1)!;
    // Le serveur est au pas « heure / 25 » : on affiche 4 pas plus tôt, jamais au-delà du reçu.
    expect(end.at / 25 - end.render).toBeCloseTo(4, 1);
    expect(seen.every((x) => x.render <= x.newest)).toBe(true);
    const mid = seen[150]!;
    expect((end.render - mid.render) / ((end.at - mid.at) / 25)).toBeCloseTo(1, 1);
  });

  it('livraison par à-coups (jusqu’à 200 ms) : le délai grandit, on ne dépasse jamais le dernier état reçu', () => {
    const c = new InterpClock();
    // Un état sur 4 arrive 200 ms en retard, les autres à l'heure : le serveur se fige par moments.
    const seen = run(c, 1, 200, (i) => (i % 4 === 0 ? 200 : 0));
    const settled = seen.filter((s) => s.at > 3000);
    expect(settled.every((s) => s.render <= s.newest)).toBe(true);
  });

  it('ne recule jamais', () => {
    const c = new InterpClock();
    const seen = run(c, 1, 200, (i) => (i % 7 === 0 ? 150 : i % 5 === 0 ? 60 : 0));
    for (let i = 1; i < seen.length; i++) expect(seen[i]!.render).toBeGreaterThanOrEqual(seen[i - 1]!.render);
  });

  it('les à-coups passés, le délai redescend', () => {
    const c = new InterpClock();
    run(c, 1, 100, (i) => (i % 4 === 0 ? 200 : 0));
    const seen = run(c, 101, 200);
    const end = seen.at(-1)!;
    expect(end.at / 25 - end.render).toBeLessThan(4.5);
  });

  it('reset : repart du prochain état reçu', () => {
    const c = new InterpClock();
    run(c, 1, 40);
    c.reset();
    c.onSnapshot(10_000, 5000);
    expect(c.renderTick(5000)).toBeCloseTo(10_000 - 4, 0);
  });
});
