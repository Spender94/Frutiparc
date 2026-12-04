import { describe, expect, it } from 'vitest';
import type { ArenaBomb } from './bonuses';
import { type BotBrain, botInput, type BotView, freeDistance, think } from './bots';
import { arenaConfig } from './config';
import type { ArenaFruit } from './fruits';
import type { Point } from './geometry';
import { ArenaSnake } from './snake';

const cfg = arenaConfig();

function bot(len = 10): ArenaSnake {
  const s = new ArenaSnake(cfg, { id: 1, name: 'kiwi', isBot: true, colorIndex: 1, pos: { x: 1000, y: 1000 }, ang: 0 });
  s.len = len;
  return s;
}

function view(
  blocked: (p: Point) => boolean,
  fruits: ArenaFruit[] = [],
  bombs: ArenaBomb[] = [],
  heads: Point[] = [],
): BotView {
  return { isBlocked: (p) => blocked(p), fruitsNear: () => fruits, bombsNear: () => bombs, enemyHeadsNear: () => heads };
}

function bomb(x: number, y: number, black = true): ArenaBomb {
  return { uid: 1, owner: 2, black, x, y, remaining: 40 };
}

function fruit(x: number, y: number, value = 1, dropped = false): ArenaFruit {
  return { uid: x * 10000 + y, kind: 1, x, y, value, giant: false, dropped, owner: 0 };
}

function brain(caution = 150): BotBrain {
  return { accuracy: 0, caution, targetAng: 0, boost: false, drop: false };
}

const half = () => 0.5;

describe('bots', () => {
  it('mesure la distance libre devant lui, par pas de 20 px', () => {
    expect(freeDistance(view((p) => p.x >= 1100), bot(), 0, 200)).toBe(80);
    expect(freeDistance(view(() => false), bot(), 0, 200)).toBe(200);
  });

  it("tourne du côté le plus dégagé quand un obstacle approche", () => {
    const b = brain();
    // Mur à droite de l'écran (x ≥ 1100) et en haut (y ≤ 950) : la voie la plus libre est en bas.
    think(b, bot(), view((p) => p.x >= 1100 || p.y <= 950), half);
    expect(b.targetAng).toBeCloseTo(Math.PI / 2);
  });

  it('vise le fruit le plus intéressant (valeur / distance)', () => {
    const b = brain();
    think(b, bot(), view(() => false, [fruit(1000, 1300), fruit(1100, 1000)]), half);
    expect(b.targetAng).toBeCloseTo(0);
  });

  it("préfère les restes d'un serpent mort", () => {
    const b = brain();
    think(b, bot(), view(() => false, [fruit(1000, 1150), fruit(1200, 1000, 1, true)]), half);
    expect(b.targetAng).toBeCloseTo(0);
  });

  it("n'accélère qu'assez long, vers une cible proche et devant", () => {
    const b = brain();
    think(b, bot(30), view(() => false, [fruit(1150, 1000)]), half);
    expect(b.boost).toBe(true);
    think(b, bot(10), view(() => false, [fruit(1150, 1000)]), half);
    expect(b.boost).toBe(false);
  });

  it('flâne quand il ne voit rien', () => {
    const b = brain();
    think(b, bot(), view(() => false), () => 0);
    expect(b.targetAng).toBeCloseTo(-0.3);
  });

  it("transforme l'angle visé en touches", () => {
    const s = bot(30);
    const b = brain();
    b.targetAng = 1;
    expect(botInput(b, s, cfg.turn).turn).toBe(1);
    b.targetAng = -1;
    expect(botInput(b, s, cfg.turn).turn).toBe(-1);
    b.targetAng = 0.01;
    expect(botInput(b, s, cfg.turn).turn).toBe(0);
    b.boost = true;
    expect(botInput(b, s, cfg.turn).boost).toBe(true);
    expect(botInput(b, bot(10), cfg.turn).boost).toBe(false);
  });

  it('fuit une bombe qui va exploser', () => {
    const b = brain();
    think(b, bot(), view(() => false, [fruit(1100, 1000, 3)], [bomb(1080, 1000)]), half);
    expect(Math.cos(b.targetAng)).toBeLessThan(-0.9);
  });

  it('pose sa bombe noire quand un adversaire passe tout près', () => {
    const s = bot();
    const b = brain();
    think(b, s, view(() => false, [], [], [{ x: 1100, y: 1000 }]), half);
    expect(b.drop).toBe(false);
    s.blackBomb = true;
    think(b, s, view(() => false, [], [], [{ x: 1100, y: 1000 }]), half);
    expect(b.drop).toBe(true);
    expect(botInput(b, s, 0.1).drop).toBe(true);
  });
});
