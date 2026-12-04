import { describe, expect, it } from 'vitest';
import { hapticPattern, vibrate } from './haptics';

describe('vibrate', () => {
  it('vibre en mode tactile si le navigateur sait vibrer', () => {
    const calls: number[][] = [];
    vibrate('death', true, { vibrate: (p) => (calls.push(p), true) });
    expect(calls).toEqual([hapticPattern('death')]);
  });

  it('ne fait rien hors tactile ou sans vibreur (iPhone)', () => {
    const calls: number[][] = [];
    vibrate('tap', false, { vibrate: (p) => (calls.push(p), true) });
    vibrate('tap', true, {});
    vibrate('tap', true, undefined);
    expect(calls).toEqual([]);
  });

  it('la mort vibre plus fort que le bonus, qui vibre plus que l’appui', () => {
    const total = (k: 'tap' | 'bonus' | 'death') => hapticPattern(k).reduce((a, b) => a + b, 0);
    expect(total('tap')).toBeLessThan(total('bonus'));
    expect(total('bonus')).toBeLessThan(total('death'));
  });
});
