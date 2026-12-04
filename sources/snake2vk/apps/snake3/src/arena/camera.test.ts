import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { HEIGHT, WIDTH } from '../game/const';
import { Camera } from './camera';

describe('Camera.quake', () => {
  it('fait trembler la vue pendant la durée donnée, puis la laisse immobile', () => {
    const cam = new Camera();
    const world = new Container();
    cam.quake(40, 6);
    const offsets: number[] = [];
    for (let i = 0; i < 40; i++) {
      cam.apply(world);
      offsets.push(Math.abs(world.x - WIDTH / 2) + Math.abs(world.y - HEIGHT / 2));
    }
    expect(offsets.slice(0, 10).some((o) => o > 0)).toBe(true);
    cam.apply(world);
    expect(world.position.x).toBe(WIDTH / 2);
    expect(world.position.y).toBe(HEIGHT / 2);
  });
});

describe('Camera.screen', () => {
  it('écran plus large que le terrain (téléphone) : centrée sur l’écran, vue élargie', () => {
    const cam = new Camera();
    cam.screen = { left: -170, top: 0, right: 870, bottom: 480 };
    cam.x = 1000;
    cam.y = 500;
    const world = new Container();
    cam.apply(world);
    expect(world.position.x).toBe(350 - 1000);
    expect(world.position.y).toBe(240 - 500);
    const v = cam.view(0);
    expect(v.right - v.left).toBe(1040);
    expect(v.bottom - v.top).toBe(480);
  });
});
