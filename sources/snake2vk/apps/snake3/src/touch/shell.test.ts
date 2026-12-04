import { describe, expect, it } from 'vitest';
import { PauseRequest } from './shell';

describe('PauseRequest', () => {
  it('portrait : pause demandée tant qu’il dure', () => {
    const p = new PauseRequest();
    p.portrait = true;
    expect(p.interrupted).toBe(true);
    p.endFrame();
    expect(p.interrupted).toBe(true);
    p.portrait = false;
    expect(p.interrupted).toBe(false);
  });

  it('sortie du plein écran : une seule image', () => {
    const p = new PauseRequest();
    p.exitedFullscreen();
    expect(p.interrupted).toBe(true);
    p.endFrame();
    expect(p.interrupted).toBe(false);
  });
});
