import { describe, expect, it } from 'vitest';
import { connectView, FAIL_AFTER_MS, WAKING_AFTER_MS } from './connectState';

describe('connectView', () => {
  it('connexion, puis réveil après 2 s, puis échec après 60 s', () => {
    expect(connectView('connecting', 0, 500)).toBe('connecting');
    expect(connectView('connecting', 0, WAKING_AFTER_MS)).toBe('waking');
    expect(connectView('connecting', 0, FAIL_AFTER_MS)).toBe('failed');
  });

  it('en ligne : rien ; perdu ou trop ancien : leur écran', () => {
    expect(connectView('online', 0, 1e9)).toBe('none');
    expect(connectView('lost', 0, 0)).toBe('lost');
    expect(connectView('outdated', 0, 0)).toBe('outdated');
  });
});
