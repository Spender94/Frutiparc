import { describe, expect, it } from 'vitest';
import { EAT_CONFIRM_MS, EatPrediction } from './eatPrediction';

const fruit = (uid: number, x: number) => ({ uid, kind: 1, x, y: 0, value: 1, giant: false, dropped: false, owner: 0 });

describe('EatPrediction', () => {
  it('prédit comme le serveur : un gros fruit rare s’avale sur son bord (fruitEaten)', () => {
    const e = new EatPrediction();
    const big = { uid: 9, kind: 297, x: 0, y: 0, value: 1, giant: false, dropped: false, owner: 0 };
    expect(e.check({ x: 70, y: 0 }, 15, [big], 0).map((f) => f.uid)).toEqual([9]);
  });

  it('mange d’avance un fruit sous la tête, une seule fois', () => {
    const e = new EatPrediction();
    const fruits = [fruit(1, 10), fruit(2, 100)];
    expect(e.check({ x: 0, y: 0 }, 15, fruits, 0).map((f) => f.uid)).toEqual([1]);
    expect(e.check({ x: 0, y: 0 }, 15, fruits, 10)).toEqual([]);
    expect(e.isHidden(1)).toBe(true);
    expect(e.takeSound()).toBe(true);
    expect(e.takeSound()).toBe(false);
  });

  it('le fruit réapparaît si le serveur ne confirme pas à temps', () => {
    const e = new EatPrediction();
    e.check({ x: 0, y: 0 }, 15, [fruit(1, 10)], 0);
    e.expire(EAT_CONFIRM_MS + 1);
    expect(e.isHidden(1)).toBe(false);
    e.check({ x: 0, y: 0 }, 15, [fruit(2, 10)], 0);
    e.confirm(2);
    e.expire(EAT_CONFIRM_MS + 1);
    expect(e.isHidden(2)).toBe(false);
  });
});
