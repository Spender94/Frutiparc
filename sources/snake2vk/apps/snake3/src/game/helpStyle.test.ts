import { describe, expect, it } from 'vitest';
import { panelStyleFor } from './helpStyle';

describe('panelStyleFor', () => {
  it('sans événement : les couleurs normales du jeu, pas celles d’Halloween', () => {
    const game = panelStyleFor(false);
    const event = panelStyleFor(true);
    expect(game.kind).toBe('game');
    expect(event.kind).toBe('event');
    expect(game.accent).not.toBe(event.accent);
    expect(game.muted).not.toBe(event.muted);
    expect(game.titleStroke).not.toBe(event.titleStroke);
  });
});
