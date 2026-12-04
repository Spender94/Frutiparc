import { describe, expect, it } from 'vitest';
import { Stick } from './stick';

describe('Stick', () => {
  it('apparaît sous le doigt et vise la direction poussée', () => {
    const s = new Stick(50);
    expect(s.aim).toBeNull();
    s.down(1, 100, 200);
    expect(s.base).toEqual({ x: 100, y: 200 });
    s.move(1, 100, 240);
    expect(s.aim).toBeCloseTo(Math.PI / 2);
    expect(s.knob).toEqual({ x: 100, y: 240 });
  });

  it('zone morte au centre : pas de direction', () => {
    const s = new Stick(50);
    s.down(1, 0, 0);
    s.move(1, 5, 0);
    expect(s.aim).toBeNull();
  });

  it('au-delà du rayon, la base suit le doigt', () => {
    const s = new Stick(50);
    s.down(1, 0, 0);
    s.move(1, 80, 0);
    expect(s.base).toEqual({ x: 30, y: 0 });
    expect(s.knob).toEqual({ x: 80, y: 0 });
    expect(s.aim).toBeCloseTo(0);
  });

  it('ignore les mouvements des autres doigts et se relâche avec le sien', () => {
    const s = new Stick(50);
    s.down(1, 0, 0);
    s.move(2, 300, 50);
    s.move(1, 0, -40);
    expect(s.aim).toBeCloseTo(-Math.PI / 2);
    s.up(2);
    expect(s.pointer).toBe(1);
    s.up(1);
    expect(s.aim).toBeNull();
    expect(s.base).toBeNull();
  });

  it('annulation relâche le joystick', () => {
    const s = new Stick(50);
    s.down(1, 0, 0);
    s.move(1, 40, 0);
    s.reset();
    expect(s.aim).toBeNull();
    expect(s.pointer).toBeNull();
  });

  it('un nouveau doigt reprend le joystick (l’ancien a pu être perdu sans annulation)', () => {
    const s = new Stick(50);
    s.down(1, 0, 0);
    s.move(1, 40, 0);
    s.down(2, 200, 100);
    s.move(2, 200, 140);
    expect(s.pointer).toBe(2);
    expect(s.aim).toBeCloseTo(Math.PI / 2);
  });
});
