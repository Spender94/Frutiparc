import { describe, expect, it } from 'vitest';
import { arenaConfig, TICK_TMOD } from './config';

/** Const.SNAKE_DEFAULT_SPEED / TURN, × tmod d'un pas (Std.wantedFPS = 32 pour 40 images/s). */
const SPEED = 3.3 * TICK_TMOD;
const TURN = 0.125 * TICK_TMOD;
import { ArenaSnake, NO_INPUT } from './snake';

const cfg = arenaConfig();

function make(len = 10): ArenaSnake {
  const s = new ArenaSnake(cfg, { id: 1, name: 'moi', isBot: false, colorIndex: 0, pos: { x: 1000, y: 1000 }, ang: 0 });
  if (len !== s.len) {
    s.len = len;
    s.placeAt({ x: 1000, y: 1000 }, 0);
  }
  return s;
}

describe('ArenaSnake', () => {
  it('démarre à 10 tronçons, posé en ligne droite derrière la tête', () => {
    const s = make();
    expect(s.len).toBe(10);
    expect(s.tail().x).toBeCloseTo(1000 - 10 * 25);
  });

  it('avance de 3,3 × 0,8 px par pas (vitesse d\'origine, tmod d\'une image à 40 images/s)', () => {
    const s = make();
    for (let i = 0; i < 10; i++) s.step(NO_INPUT);
    expect(s.x).toBeCloseTo(1000 + 10 * SPEED);
    expect(s.y).toBeCloseTo(1000);
  });

  it('tourne de 0,125 × 0,8 rad par pas', () => {
    const s = make();
    s.step({ turn: 1, boost: false });
    expect(s.ang).toBeCloseTo(TURN);
    s.step({ turn: -1, boost: false });
    s.step({ turn: -1, boost: false });
    expect(s.ang).toBeCloseTo(-TURN);
  });

  it('pose un point de trajectoire tous les 5 px', () => {
    const s = make();
    for (let i = 0; i < 100; i++) s.step(NO_INPUT);
    const q = s.queue;
    expect(q[q.length - 1]!.x - q[q.length - 2]!.x).toBeCloseTo(5);
  });

  it('grandit par fractions', () => {
    const s = make();
    s.grow(0.5);
    expect(s.len).toBe(10);
    s.grow(0.5);
    expect(s.len).toBe(11);
    expect(s.growth).toBeCloseTo(0);
  });

  it('rétrécit sans descendre sous 1 tronçon', () => {
    const s = make();
    s.shrink(0.25);
    expect(s.len).toBe(9);
    expect(s.growth).toBeCloseTo(0.75);
    s.len = 1;
    s.shrink(5);
    expect(s.len).toBe(1);
    expect(s.growth).toBe(0);
  });

  it('accélère au double, perd 0,25 tronçon tous les 8 pas et lâche un fruit', () => {
    const s = make(20);
    let drops = 0;
    for (let i = 0; i < 16; i++) if (s.step({ turn: 0, boost: true })) drops++;
    expect(drops).toBe(2);
    expect(s.len).toBe(19);
    expect(s.growth).toBeCloseTo(0.5);
    expect(s.x).toBeCloseTo(1000 + 16 * 2 * SPEED);
  });

  it("ne peut pas accélérer à la longueur minimale", () => {
    const s = make(10);
    s.step({ turn: 0, boost: true });
    expect(s.boosting).toBe(false);
    expect(s.x).toBeCloseTo(1000 + SPEED);
  });

  it('épaissit avec la longueur, avec un plafond', () => {
    expect(make(10).headWidth).toBeCloseTo(15 + 2 * Math.sqrt(10));
    expect(make(10000).headWidth).toBe(45);
  });

  it('découpe le corps en len tronçons, de plus en plus fins vers la queue', () => {
    const s = make();
    const segs = s.segments();
    expect(segs).toHaveLength(10);
    expect(segs[0]!.from).toEqual({ x: 1000, y: 1000 });
    expect(segs[0]!.rank).toBe(10);
    expect(segs[9]!.borderWidth).toBeLessThan(segs[0]!.borderWidth);
  });

  it('compte à rebours ses effets temporaires', () => {
    const s = make();
    s.addEffect(9, 2);
    expect(s.hasEffect(9)).toBe(true);
    s.tickEffects();
    s.tickEffects();
    expect(s.hasEffect(9)).toBe(false);
  });
});

describe('ArenaSnake : réseau', () => {
  const cfg = arenaConfig();
  const make = () => new ArenaSnake(cfg, { id: 1, name: 'kiwi', isBot: false, colorIndex: 0, pos: { x: 1000, y: 1000 }, ang: 0 });

  it('state() puis restore() redonnent la même suite de pas', () => {
    const a = make();
    const b = make();
    for (let i = 0; i < 30; i++) a.step({ turn: i % 3 === 0 ? 1 : 0, boost: i > 20 });
    b.restore(a.state());
    for (let i = 0; i < 30; i++) {
      a.step({ turn: -1, boost: true });
      b.step({ turn: -1, boost: true });
    }
    expect(b.state()).toEqual(a.state());
  });

  it('followTo avance la tête et complète la trajectoire tous les STEP px', () => {
    const s = make();
    const n = s.queue.length;
    s.followTo(1020, 1000);
    expect(s.x).toBe(1020);
    expect(s.queue.length).toBe(n + 4);
    expect(s.queue.at(-1)!.x).toBeCloseTo(1020);
  });

  it('bodySamples puis setBody reconstruisent les mêmes tronçons', () => {
    const s = make();
    for (let i = 0; i < 80; i++) s.step({ turn: i < 40 ? 1 : -1, boost: false });
    const copy = make();
    copy.len = s.len;
    copy.setBody(s.bodySamples());
    copy.x = s.x;
    copy.y = s.y;
    const a = s.segments(false);
    const b = copy.segments(false);
    expect(b).toHaveLength(a.length);
    a.forEach((seg, i) => expect(Math.hypot(seg.to.x - b[i]!.to.x, seg.to.y - b[i]!.to.y)).toBeLessThan(3));
  });
});
