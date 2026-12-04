import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { FRUTIPARC_ROOT, planBuild, viteEnv } from './build-frutiparc.mjs';

describe('planBuild', () => {
  it('sans FRUTIPARC_DIR, vise le public/snake2vk du dépôt qui contient les sources', () => {
    expect(planBuild({}).target).toBe(join(FRUTIPARC_ROOT, 'public', 'snake2vk'));
    expect(existsSync(join(FRUTIPARC_ROOT, 'server.js'))).toBe(true);
  });
  it('construit pour /snake2vk/, sans thème, vers public/snake2vk, Arène hors ligne et sans scores', () => {
    expect(planBuild({ FRUTIPARC_DIR: '/x' })).toEqual({
      base: '/snake2vk/',
      event: '',
      target: '/x/public/snake2vk',
      env: { VITE_ARENA: '1', VITE_ARENA_SERVER: '', VITE_NO_SCORES: '1' },
      overrides: [{ from: 'frutiparc/hd/title_0.png', to: 'assets/hd/title_0.png' }],
    });
  });
  it('le titre d’origine « Frutisnake 2 » existe pour remplacer le « 3 »', () => {
    for (const o of planBuild({ FRUTIPARC_DIR: '/x' }).overrides) {
      expect(existsSync(new URL(`../${o.from}`, import.meta.url))).toBe(true);
    }
  });
  it('transmet un événement demandé', () => {
    expect(planBuild({ FRUTIPARC_DIR: '/x', EVENT: 'halloween' }).event).toBe('halloween');
  });
});

describe('viteEnv', () => {
  it('transmet à Vite la base, l’événement et les réglages du plan, par-dessus l’environnement', () => {
    const plan = planBuild({ FRUTIPARC_DIR: '/x' });
    const env = viteEnv(plan, { PATH: '/bin', VITE_ARENA_SERVER: 'ws://localhost:8787', VITE_NO_SCORES: '' });
    expect(env).toMatchObject({
      PATH: '/bin',
      VITE_BASE: '/snake2vk/',
      VITE_EVENT: '',
      VITE_ARENA: '1',
      VITE_ARENA_SERVER: '',
      VITE_NO_SCORES: '1',
    });
  });
});
