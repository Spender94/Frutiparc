import { describe, expect, it } from 'vitest';
import { TouchMode } from './touchMode';

function setup() {
  const target = new EventTarget();
  const changes: boolean[] = [];
  const mode = new TouchMode(target as unknown as Window, (a) => changes.push(a));
  const pointer = (pointerType: string) => {
    const e = new Event('pointerdown') as Event & { pointerType: string };
    e.pointerType = pointerType;
    target.dispatchEvent(e);
  };
  const key = (keyCode: number, from: unknown = null) => {
    const e = new Event('keydown') as Event & { keyCode: number };
    e.keyCode = keyCode;
    if (from) Object.defineProperty(e, 'target', { value: from });
    target.dispatchEvent(e);
  };
  return { mode, changes, pointer, key };
}

describe('TouchMode', () => {
  it('passe en tactile au premier toucher, pas à la souris', () => {
    const { mode, changes, pointer } = setup();
    pointer('mouse');
    expect(mode.active).toBe(false);
    pointer('touch');
    expect(mode.active).toBe(true);
    pointer('touch');
    expect(changes).toEqual([true]);
  });

  it('une vraie touche du clavier cache les commandes', () => {
    const { mode, pointer, key } = setup();
    pointer('touch');
    key(37);
    expect(mode.active).toBe(false);
  });

  it('une frappe dans un champ de saisie ne quitte pas le mode tactile', () => {
    const { mode, pointer, key } = setup();
    pointer('touch');
    key(32, { tagName: 'INPUT' });
    key(229);
    expect(mode.active).toBe(true);
  });
});
