/**
 * « Le chargement est un peu long au lancement du disque test » (novembre 2026).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assetUrl } from './assetUrl';
import { Library } from './assets';

import assetsSrc from './assets.ts?raw';
import transitionSrc from './transition.ts?raw';
import managerSrc from './manager.ts?raw';

describe('adresses versionnées (cache long côté serveur)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('ajoute la version du build', () => {
    vi.stubEnv('VITE_ASSET_VERSION', 'abc123');
    expect(assetUrl('/snake2vk/assets/hd/menu.json')).toBe('/snake2vk/assets/hd/menu.json?v=abc123');
    expect(assetUrl('/a.png?x=1')).toBe('/a.png?x=1&v=abc123');
  });

  it('rien en développement', () => {
    vi.stubEnv('VITE_ASSET_VERSION', 'dev');
    expect(assetUrl('/a.png')).toBe('/a.png');
  });

  it('aucun chargement de assets.ts ne passe à côté', () => {
    const loads = assetsSrc.match(/(fetch|Assets\.load<Texture>|sound\.load)\([^)]*\)/g) ?? [];
    expect(loads.length).toBeGreaterThan(4);
    for (const l of loads) expect(l).toMatch(/assetUrl|loadSound|\(name, assetUrl/);
  });
});

describe('le menu avant le reste', () => {
  it('le menu ne charge que ses images ; les fruits viennent derrière', () => {
    const menu = assetsSrc.match(/const MENU_ATLASES[^;]*;/)![0];
    expect(menu).not.toMatch(/fruit_type|bonus_type|playField|slot/);
    expect(menu).toMatch(/'menu'/);
  });

  it('loaded passe à vrai quand toutes les tâches de fond sont finies', async () => {
    const lib = new Library();
    let a!: () => void;
    let b!: () => void;
    lib.background(new Promise<void>((r) => (a = r)));
    lib.background(new Promise<void>((r) => (b = r)));
    expect(lib.loaded).toBe(false);
    a();
    await Promise.resolve();
    await Promise.resolve();
    expect(lib.loaded).toBe(false);
    b();
    await lib.ready;
    expect(lib.loaded).toBe(true);
    expect(lib.failed).toBe(false);
  });

  it('un échec est signalé, sans bloquer pour toujours la promesse', async () => {
    const lib = new Library();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    lib.background(Promise.reject(new Error('réseau')));
    await lib.ready;
    expect(lib.failed).toBe(true);
    expect(lib.loaded).toBe(false);
  });

  it('la transition garde le masque fermé tant que le jeu se charge, sauf vers le menu', () => {
    expect(transitionSrc).toMatch(/this\.size < 0 && !this\.canOpen\(\)/);
    expect(managerSrc).toMatch(/this\.pending === Screen\.MainMenu \|\| this\.ctx\.lib\.loaded/);
  });
});
