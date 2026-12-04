import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrutiparcSession, pageSid, rankingLine, readSid } from './frutiparc';

const json = (body: unknown, ok = true): Response => ({ ok, json: async () => body }) as Response;

describe('readSid', () => {
  it('lit le sid de l’adresse', () => {
    expect(readSid('?sid=abc')).toBe('abc');
  });
  it('renvoie null sans sid ou avec un sid vide', () => {
    expect(readSid('')).toBeNull();
    expect(readSid('?sid=')).toBeNull();
  });
});

describe('FrutiparcSession.open', () => {
  it('ouvre une session avec le pseudo du compte', async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => json({ ok: true, username: 'Zoe' }));
    const s = await FrutiparcSession.open('abc', f as unknown as typeof fetch);
    expect(s?.username).toBe('Zoe');
    expect(f.mock.calls[0]?.[0]).toContain('/api/features?sid=abc');
  });
  it('joue hors ligne quand le compte est inconnu', async () => {
    const f = async () => json({ ok: true, username: null });
    expect(await FrutiparcSession.open('x', f as unknown as typeof fetch)).toBeNull();
  });
  it('joue hors ligne sur une erreur HTTP', async () => {
    const f = async () => json({}, false);
    expect(await FrutiparcSession.open('x', f as unknown as typeof fetch)).toBeNull();
  });
  it('joue hors ligne quand le réseau échoue', async () => {
    const f = async () => {
      throw new Error('réseau');
    };
    expect(await FrutiparcSession.open('x', f as unknown as typeof fetch)).toBeNull();
  });
});

describe('FrutiparcSession.submitScore', () => {
  afterEach(() => vi.useRealTimers());
  const session = (f: unknown, sid = 'abc') => new FrutiparcSession(sid, 'Zoe', f as typeof fetch);

  it('envoie un score entier au classement du jeu', async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => json({ ok: true, updated: true, newScore: 1658090, newPos: 3, oldPos: 7 }));
    const r = await session(f).submitScore(1658090.4);
    const url = String(f.mock.calls[0]?.[0]);
    expect(url).toMatch(/score=1658090$/);
    expect(url).toContain('game=snakev2&m=0');
    expect(r).toEqual({ ok: true, updated: true, newScore: 1658090, newPos: 3, oldPos: 7 });
  });
  it.each([0, -3, NaN, Infinity])('n’envoie rien pour le score %s', async (score) => {
    const f = vi.fn();
    expect(await session(f).submitScore(score)).toEqual({ ok: false, error: 'score_invalide' });
    expect(f).not.toHaveBeenCalled();
  });
  it('encode le sid dans l’adresse', async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => json({ ok: true }));
    await session(f, 'a b&c').submitScore(10);
    expect(String(f.mock.calls[0]?.[0])).toContain('sid=a%20b%26c');
  });
  it('rend l’erreur du serveur', async () => {
    const f = async () => json({ ok: false, error: 'implausible_score' });
    expect(await session(f).submitScore(10)).toEqual({ ok: false, error: 'implausible_score' });
  });
  it('ne lève jamais quand le réseau échoue', async () => {
    const f = async () => {
      throw new Error('réseau');
    };
    expect(await session(f).submitScore(10)).toEqual({ ok: false, error: 'reseau' });
  });
  it('abandonne au bout de 8 secondes', async () => {
    vi.useFakeTimers();
    const f = (_u: string, init?: RequestInit) =>
      new Promise<Response>((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('abort'))));
    const p = session(f).submitScore(10);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await p).toEqual({ ok: false, error: 'delai' });
  });
});

describe('rankingLine', () => {
  it('annonce la place', () => {
    expect(rankingLine({ ok: true, updated: true, newScore: 5, newPos: 3, oldPos: null })).toBe('Classement du jour : n° 3');
  });
  it('confirme sans place connue', () => {
    expect(rankingLine({ ok: true, updated: false, newScore: 5, newPos: null, oldPos: null })).toBe('Score enregistré');
  });
  it('signale l’échec avec son motif', () => {
    expect(rankingLine({ ok: false, error: 'reseau' })).toBe('Score non enregistré (reseau)');
  });
  it('un score de 0 refusé n’est pas présenté comme une panne', () => {
    expect(rankingLine({ ok: false, error: 'score_invalide' }, 0)).toBe('Score 0 : non classé');
  });
});

describe('FrutiparcSession.submitArena', () => {
  it('envoie un record par statistique, et seulement celles qui valent plus de 0', async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => json({ ok: true, updated: true, newScore: 1, newPos: null, oldPos: null }));
    await new FrutiparcSession('abc', 'Zoe', f as unknown as typeof fetch).submitArena({
      score: 1200.4,
      kills: 0,
      survie: 88.4,
    });
    const urls = f.mock.calls.map((c) => c[0]);
    expect(urls).toHaveLength(2);
    expect(urls).toContain('/api/saveScore?sid=abc&game=snakev2&stat=score&score=1200');
    expect(urls).toContain('/api/saveScore?sid=abc&game=snakev2&stat=survie&score=88');
    expect(urls.some((u) => u.includes('stat=kills'))).toBe(false);
  });

  it('le score du défi du jour garde son adresse d’origine', async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => json({ ok: true, updated: true, newScore: 5, newPos: 1, oldPos: null }));
    await new FrutiparcSession('abc', 'Zoe', f as unknown as typeof fetch).submitScore(5);
    expect(f.mock.calls[0]?.[0]).toBe('/api/saveScore?sid=abc&game=snakev2&m=0&score=5');
  });
});

describe('scores désactivés', () => {
  const ok = () => vi.fn(async (_u: string, _i?: RequestInit) => json({ ok: true, username: 'Zoe' }));
  it('submitScore ne contacte pas la plateforme', async () => {
    const f = ok();
    const s = new FrutiparcSession('abc', 'Zoe', f as unknown as typeof fetch, '', false);
    expect(await s.submitScore(1234)).toEqual({ ok: false, error: 'desactive' });
    expect(f).not.toHaveBeenCalled();
  });
  it('submitArena ne contacte pas la plateforme', async () => {
    const f = ok();
    const s = new FrutiparcSession('abc', 'Zoe', f as unknown as typeof fetch, '', false);
    await s.submitArena({ score: 10, kills: 2, survie: 30 });
    expect(f).not.toHaveBeenCalled();
  });
  it('garde le pseudo du compte', async () => {
    const f = ok();
    const s = await FrutiparcSession.open('abc', f as unknown as typeof fetch, '', false);
    expect(s?.username).toBe('Zoe');
    expect(s?.scores).toBe(false);
  });
});

describe('pageSid', () => {
  it('rend le sid relevé par index.html (déjà effacé de l’adresse)', () => {
    expect(pageSid({ FPSid: { sid: 'abc' } })).toBe('abc');
  });
  it('rien sans relevé, ou un relevé vide', () => {
    expect(pageSid({})).toBeNull();
    expect(pageSid({ FPSid: { sid: '' } })).toBeNull();
    expect(pageSid({ FPSid: { sid: 42 } })).toBeNull();
  });
});
