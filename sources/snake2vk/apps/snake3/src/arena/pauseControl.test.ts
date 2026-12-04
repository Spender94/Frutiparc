import { describe, expect, it } from 'vitest';
import { PauseControl } from './pauseControl';

/** Une image : touches Échap et M, perte de focus. */
const frame = (p: PauseControl, esc = false, menu = false, lost = false) => p.update(esc, menu, lost);

describe('PauseControl', () => {
  it("Échap met en pause au lieu de quitter, un second appui reprend", () => {
    const p = new PauseControl();
    expect(frame(p)).toBe('none');
    expect(frame(p, true)).toBe('pause');
    expect(p.paused).toBe(true);
    expect(frame(p, true)).toBe('none');
    expect(frame(p)).toBe('none');
    expect(frame(p, true)).toBe('resume');
    expect(p.paused).toBe(false);
  });

  it('M quitte vers le menu, seulement en pause', () => {
    const p = new PauseControl();
    expect(frame(p, false, true)).toBe('none');
    frame(p);
    frame(p, true);
    frame(p);
    expect(frame(p, false, true)).toBe('quit');
  });

  it('la perte de focus met en pause, et on ne reprend pas tant que la fenêtre est inactive', () => {
    const p = new PauseControl();
    expect(frame(p, false, false, true)).toBe('pause');
    expect(frame(p, true, false, true)).toBe('none');
    expect(p.paused).toBe(true);
    frame(p);
    expect(frame(p, true)).toBe('resume');
  });

  it("une touche Échap déjà tenue à l'arrivée ne met pas en pause", () => {
    const p = new PauseControl();
    expect(frame(p, true)).toBe('none');
    expect(p.paused).toBe(false);
  });
});
