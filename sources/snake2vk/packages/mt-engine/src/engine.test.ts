import { describe, expect, it } from 'vitest';
import { Clock, MAX_TMOD, SWF_FPS, WANTED_FPS } from './clock';
import { random, randomProbas } from './random';
import { UpdateList } from './updateList';
import { isEditable, Key, Keyboard } from './keys';

describe('Clock', () => {
  it('à 40 images/s (cadence du SWF) : une image Flash, tmod 0,8 (Std.wantedFPS = 32)', () => {
    const c = new Clock();
    c.update(25);
    expect(c.frames).toBeCloseTo(1);
    expect(c.tmod).toBeCloseTo(0.8);
    expect(c.deltaT).toBeCloseTo(0.025);
  });

  it('tmod vaut 1 pour 1/32 s, comme Std.tmod', () => {
    const c = new Clock();
    c.update(1000 / 32);
    expect(c.tmod).toBeCloseTo(1);
    expect(c.frames).toBeCloseTo(1.25);
  });

  it('à 80 images/s : demi-image, et se borne après une longue pause', () => {
    const c = new Clock();
    c.update(12.5);
    expect(c.frames).toBeCloseTo(0.5);
    expect(c.tmod).toBeCloseTo(0.4);
    c.update(5000);
    expect(c.frames).toBe(MAX_TMOD);
    expect(c.deltaT).toBeCloseTo(0.075);
  });

  it('les constantes sont celles de snake3.swf', () => {
    expect(WANTED_FPS).toBe(32);
    expect(SWF_FPS).toBe(40);
  });
});

describe('random', () => {
  it('renvoie 0 pour n <= 0 comme Flash', () => {
    expect(random(0)).toBe(0);
    expect(random(-5)).toBe(0);
  });

  it('reste dans [0, n[', () => {
    expect(random(10, () => 0)).toBe(0);
    expect(random(10, () => 0.9999)).toBe(9);
  });
});

describe('randomProbas', () => {
  it('respecte les poids', () => {
    expect(randomProbas([1, 0, 3], () => 0)).toBe(0);
    expect(randomProbas([1, 0, 3], () => 0.3)).toBe(2);
    expect(randomProbas([0, 5], () => 0.5)).toBe(1);
  });
});

describe('UpdateList', () => {
  it('permet de se retirer pendant l’itération', () => {
    const list = new UpdateList();
    const calls: string[] = [];
    const a = () => {
      calls.push('a');
      list.remove(a);
    };
    list.push(a);
    list.push(() => calls.push('b'));
    list.main();
    list.main();
    expect(calls).toEqual(['a', 'b', 'b']);
  });
});

describe('Keyboard', () => {
  function setup() {
    const target = new EventTarget();
    const kb = new Keyboard(target as unknown as Window);
    const send = (type: 'keydown' | 'keyup', keyCode: number) => {
      const e = new Event(type) as Event & { keyCode: number };
      e.keyCode = keyCode;
      target.dispatchEvent(e);
    };
    return { kb, send };
  }

  it('garde visible un appui plus court qu’une image', () => {
    const { kb, send } = setup();
    send('keydown', Key.ENTER);
    send('keyup', Key.ENTER);
    expect(kb.isDown(Key.ENTER)).toBe(true);
    kb.endFrame();
    expect(kb.isDown(Key.ENTER)).toBe(false);
  });

  it('relâche immédiatement une touche déjà vue', () => {
    const { kb, send } = setup();
    send('keydown', Key.LEFT);
    kb.endFrame();
    send('keyup', Key.LEFT);
    expect(kb.isDown(Key.LEFT)).toBe(false);
  });
  function setupWithTarget() {
    const target = new EventTarget();
    const kb = new Keyboard(target as unknown as Window);
    const send = (type: 'keydown' | 'keyup', keyCode: number, from: unknown = null) => {
      const e = new Event(type) as Event & { keyCode: number };
      e.keyCode = keyCode;
      if (from) Object.defineProperty(e, 'target', { value: from });
      target.dispatchEvent(e);
    };
    return { kb, send, target };
  }

  it('cumule touches virtuelles et réelles sans que l’une relâche l’autre', () => {
    const { kb, send } = setupWithTarget();
    send('keydown', Key.LEFT);
    kb.endFrame();
    kb.press(Key.LEFT);
    kb.release(Key.LEFT);
    expect(kb.isDown(Key.LEFT)).toBe(true);
    kb.press(Key.UP);
    send('keydown', Key.UP);
    kb.endFrame();
    send('keyup', Key.UP);
    expect(kb.isDown(Key.UP)).toBe(true);
  });

  it('tap : la touche est vue pendant une image', () => {
    const { kb } = setupWithTarget();
    kb.tap(Key.ESCAPE);
    expect(kb.isDown(Key.ESCAPE)).toBe(true);
    kb.endFrame();
    expect(kb.isDown(Key.ESCAPE)).toBe(false);
  });

  it('la perte de focus relâche aussi les touches virtuelles', () => {
    const { kb, target } = setupWithTarget();
    kb.press(Key.RIGHT);
    target.dispatchEvent(new Event('blur'));
    expect(kb.isDown(Key.RIGHT)).toBe(false);
  });

  it('releaseVirtual relâche les touches virtuelles et garde le vrai clavier', () => {
    const { kb, send } = setupWithTarget();
    send('keydown', Key.LEFT);
    kb.press(Key.RIGHT);
    kb.releaseVirtual();
    expect(kb.isDown(Key.RIGHT)).toBe(false);
    expect(kb.isDown(Key.LEFT)).toBe(true);
  });

  it('ignore les touches tapées dans un champ de saisie', () => {
    const { kb, send } = setupWithTarget();
    send('keydown', Key.SPACE, { tagName: 'INPUT' });
    expect(kb.isDown(Key.SPACE)).toBe(false);
  });
});

describe('isEditable', () => {
  it('reconnaît les champs de saisie', () => {
    expect(isEditable({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    expect(isEditable({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isEditable({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(isEditable({ tagName: 'CANVAS' } as unknown as EventTarget)).toBe(false);
    expect(isEditable(null)).toBe(false);
  });
});
