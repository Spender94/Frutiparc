import { describe, expect, it } from 'vitest';
import { angleDiff, quadrant, steer } from './steer';

const M = 0.05;

describe('angleDiff', () => {
  it('prend le plus court chemin autour de ±π', () => {
    expect(angleDiff(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(-0.2);
    expect(angleDiff(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(0.2);
    expect(angleDiff(0.3, 0.1)).toBeCloseTo(0.2);
  });
});

describe('steer', () => {
  it('sans direction visée : tout droit', () => {
    expect(steer(null, 1, 1, M)).toBe(0);
  });

  it('tourne du côté le plus court (y vers le bas : + = à droite)', () => {
    expect(steer(1, 0, 0, M)).toBe(1);
    expect(steer(-1, 0, 0, M)).toBe(-1);
    expect(steer(-Math.PI + 0.2, Math.PI - 0.2, 0, M)).toBe(1);
  });

  it('dans l’axe : ne tremble pas', () => {
    expect(steer(0.04, 0, 1, M)).toBe(0);
    expect(steer(-0.04, 0, -1, M)).toBe(0);
  });

  it('hystérésis : pour se remettre à tourner, il faut un écart double', () => {
    expect(steer(0.08, 0, 0, M)).toBe(0);
    expect(steer(0.11, 0, 0, M)).toBe(1);
    expect(steer(0.08, 0, 1, M)).toBe(1);
  });
});

describe('quadrant', () => {
  it('donne la direction la plus proche', () => {
    expect(quadrant(0.2)).toBe('right');
    expect(quadrant(-Math.PI / 2 + 0.3)).toBe('up');
    expect(quadrant(Math.PI - 0.1)).toBe('left');
    expect(quadrant(-Math.PI + 0.1)).toBe('left');
    expect(quadrant(Math.PI / 2)).toBe('down');
  });
});
