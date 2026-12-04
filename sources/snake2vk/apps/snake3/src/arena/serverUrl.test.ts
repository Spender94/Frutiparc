import { describe, expect, it } from 'vitest';
import { healthUrl } from './serverUrl';

describe('healthUrl', () => {
  it('ws → http, wss → https, avec /health', () => {
    expect(healthUrl('ws://localhost:8787')).toBe('http://localhost:8787/health');
    expect(healthUrl('wss://frutisnake-arena.onrender.com/')).toBe('https://frutisnake-arena.onrender.com/health');
  });
});
