import { describe, expect, it } from 'vitest';
import { FixedStep, lerpPoint, MAX_STEPS } from './fixedStep';

describe('FixedStep', () => {
  it('joue un pas par 1/40 s et donne la fraction du pas suivant', () => {
    const f = new FixedStep();
    expect(f.advance(0.025)).toBe(1);
    expect(f.advance(0.0125)).toBe(0);
    expect(f.alpha).toBeCloseTo(0.5);
    expect(f.advance(0.0125)).toBe(1);
  });

  it('rattrape plusieurs pas malgré les arrondis', () => {
    expect(new FixedStep().advance(0.075)).toBe(3);
  });

  it('abandonne le retard au-delà de 5 pas (onglet en arrière-plan)', () => {
    const f = new FixedStep();
    expect(f.advance(10)).toBe(MAX_STEPS);
    expect(f.alpha).toBe(0);
    expect(f.advance(0.025)).toBe(1);
  });
});

describe('lerpPoint', () => {
  it("place l'affichage entre l'état précédent et l'état courant", () => {
    expect(lerpPoint({ x: 0, y: 10 }, { x: 6.6, y: 10 }, 0)).toEqual({ x: 0, y: 10 });
    expect(lerpPoint({ x: 0, y: 10 }, { x: 6.6, y: 10 }, 0.5)).toEqual({ x: 3.3, y: 10 });
    expect(lerpPoint({ x: 0, y: 10 }, { x: 6.6, y: 10 }, 1)).toEqual({ x: 6.6, y: 10 });
  });
});
