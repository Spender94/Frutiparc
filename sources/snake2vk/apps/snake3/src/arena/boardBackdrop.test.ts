import { describe, expect, it } from 'vitest';
import { boardBackdropHeight } from './arenaHud';

describe('boardBackdropHeight', () => {
  it('couvre les lignes du classement, plus une marge', () => {
    expect(boardBackdropHeight(10, false, false)).toBe(10 * 13 + 8);
  });
  it('couvre la ligne du joueur sorti du top', () => {
    expect(boardBackdropHeight(10, true, false)).toBe(10 * 13 + 13 * 1.6 + 3 + 8);
  });
  it('couvre « N joueurs · M bots » en ligne', () => {
    expect(boardBackdropHeight(10, false, true)).toBe(10 * 13 + 3 + 4 + 13 + 8);
  });
  it('rien à couvrir sans classement', () => {
    expect(boardBackdropHeight(0, false, false)).toBe(0);
  });
});
