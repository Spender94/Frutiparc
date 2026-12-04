/**
 * Retours des joueurs de Frutiparc sur la version de test (novembre 2026), comparés à snake3.swf.
 */
import { Clock, UpdateList } from '@frutiback/mt-engine';
import { Sprite, Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { every, spriteBounds } from './bonuses';
import { APPEAR_BONUS, APPEAR_FRUIT, DISAPPEAR, liquidAtlas, POTION_IDS, timelineScale } from './entities';

import bonusesSrc from './bonuses.ts?raw';
import entitiesSrc from './entities.ts?raw';
import gameSrc from './game.ts?raw';
import soundSrc from '../../../../packages/mt-engine/src/sound.ts?raw';

const SOURCES: Record<string, string> = { 'bonuses.ts': bonusesSrc, 'entities.ts': entitiesSrc, 'game.ts': gameSrc };
const src = (f: string) => SOURCES[f]!;

describe('« le serpent est un peu plus rapide que l\'original »', () => {
  it('Std.wantedFPS = 32 : à 40 images/s, le serpent avance de 0,8 × sa vitesse par image', () => {
    const c = new Clock();
    c.update(25);
    expect(c.tmod).toBeCloseTo(0.8);
  });
});

describe('« les fruits et objets apparaissent d\'un coup »', () => {
  it('apparition : de ×0,1 à ×1 en 10 images, avec le rebond du clip d\'origine', () => {
    expect(APPEAR_FRUIT).toHaveLength(10);
    expect(APPEAR_FRUIT[0]).toBe(0.1);
    expect(Math.max(...APPEAR_FRUIT)).toBe(1.2);
    expect(Math.max(...APPEAR_BONUS)).toBe(1.5);
    expect(timelineScale(APPEAR_FRUIT, 9)).toBe(1);
    expect(timelineScale(APPEAR_FRUIT, 100)).toBe(1);
    expect(timelineScale(APPEAR_FRUIT, 0.5)).toBeCloseTo((0.1 + 0.436) / 2);
  });

  it('disparition : le dessin rétrécit jusqu\'à ×0,1, sans s\'effacer', () => {
    expect(DISAPPEAR[0]).toBe(1);
    expect(DISAPPEAR.at(-1)).toBe(0.1);
    expect(src('entities.ts')).not.toMatch(/view\.alpha = k/);
  });

  it('chaque fruit et chaque bonus joue l\'apparition', () => {
    const g = src('game.ts');
    expect(g).toMatch(/f\.centerOn\(pos\.x, pos\.y\);\s*f\.appear\(APPEAR_FRUIT\);/);
    expect(g).toMatch(/b\.centerOn\(pos\.x, pos\.y\);\s*b\.appear\(APPEAR_BONUS\);/);
  });
});

describe('« les flèches tournent trop vite »', () => {
  it('traînées de fruits : un cran par image Flash, quelle que soit la fréquence de l\'écran', () => {
    for (const hz of [60, 120, 144]) {
      const clock = new Clock();
      const updates = new UpdateList();
      let steps = 0;
      every({ updates, ctx: { clock } } as never, () => ++steps < 1000);
      for (let i = 0; i < hz; i++) {
        clock.update(1000 / hz);
        updates.main();
      }
      expect(steps).toBeGreaterThanOrEqual(39);
      expect(steps).toBeLessThanOrEqual(40);
    }
  });

  it('flèche bleue : 10° par image Flash (clock.frames), pas par rafraîchissement', () => {
    expect(src('game.ts')).toMatch(/b\.id === 23\) b\.rotation \+= \(\(FLECHE_ROTATION_SPEED \* Math\.PI\) \/ 180\) \* clock\.frames/);
  });
});

describe('sons : ceux du SWF, sans empilement, et la dynamite coupe le reste', () => {
  it('la dynamite coupe les bruitages avant son propre son (Game.as)', () => {
    expect(src('bonuses.ts')).toMatch(/pileCounter\+\+;[\s\S]{0,400}game\.ctx\.sound\.stop\(CHANNEL_SOUNDS\);\s*break;/);
  });

  it('un même bruitage ne se superpose pas plus de deux fois', () => {
    const sound = soundSrc;
    expect(sound).toMatch(/maxOverlap = 2;/);
    expect(sound).toMatch(/this\.start\(name, this\.soundChannel, false, this\.maxOverlap\)/);
  });
});

describe('affichage', () => {
  it('liquide des potions : 4 états sur 15 images, en boucle', () => {
    const seq = Array.from({ length: 30 }, (_, i) => liquidAtlas(i));
    expect(seq.slice(0, 5).every((a) => a === 'bonus_type')).toBe(true);
    expect(seq.slice(5, 10).every((a) => a === 'bonus_liquid1')).toBe(true);
    expect(seq.slice(10, 14).every((a) => a === 'bonus_liquid2')).toBe(true);
    expect(seq[14]).toBe('bonus_liquid3');
    expect(seq.slice(15)).toEqual(seq.slice(0, 15));
    expect(POTION_IDS).toEqual([6, 9, 15, 20, 25, 37]);
  });

  it('les cases de droite (inverseur…) gardent leur place d\'origine, sans le décalage du bouton son', () => {
    const g = src('game.ts');
    expect(g.match(/updatePos\(9\.5 - i, 0\)/g)).toHaveLength(2);
    expect(g).not.toMatch(/updatePos\(9\.5 - i\)/);
  });
});

describe('« la clochette n\'attrape pas les fruits »', () => {
  it('sa zone est en coordonnées du jeu, même si le jeu est agrandi à l\'écran', () => {
    const tex = Texture.WHITE;
    const s = new Sprite(tex);
    s.anchor.set(0.5);
    s.scale.set(20 / tex.width, 10 / tex.height);
    s.position.set(300, 200);
    // Le parent est agrandi ×2,5 et décalé, comme le jeu dans une grande fenêtre.
    const parent = new Sprite();
    parent.scale.set(2.5);
    parent.position.set(140, 60);
    parent.addChild(s);
    const b = spriteBounds(s);
    expect(b.left).toBeCloseTo(290);
    expect(b.right).toBeCloseTo(310);
    expect(b.top).toBeCloseTo(195);
    expect(b.bottom).toBeCloseTo(205);
  });

  it('tournée d\'un quart de tour, la boîte suit', () => {
    const tex = Texture.WHITE;
    const s = new Sprite(tex);
    s.anchor.set(0.5);
    s.scale.set(20 / tex.width, 10 / tex.height);
    s.position.set(0, 0);
    s.rotation = Math.PI / 2;
    const b = spriteBounds(s);
    expect(b.right - b.left).toBeCloseTo(10);
    expect(b.bottom - b.top).toBeCloseTo(20);
  });
});

describe('mode Arène : mêmes corrections', () => {
  it('fruits et bonus jouent l\'apparition d\'origine, au rythme des images Flash', async () => {
    const { SpriteLayer } = await import('../arena/arenaViews');
    const layer = new SpriteLayer<{ uid: number; x: number; y: number }>(() => new Sprite(Texture.WHITE), () => 1, APPEAR_BONUS);
    const items = [{ uid: 1, x: 10, y: 10 }];
    const view = { left: 0, top: 0, right: 100, bottom: 100 };
    const scales: number[] = [];
    for (let i = 0; i < 12; i++) {
      layer.sync(items, view, undefined, 1);
      scales.push((layer.container.children[0] as Sprite).scale.x);
    }
    expect(scales[0]).toBeCloseTo(0.1);
    expect(Math.max(...scales)).toBeCloseTo(1.5);
    expect(scales.at(-1)).toBe(1);
  });

  it('à 120 Hz, l\'apparition dure le même temps (demi-images)', async () => {
    const { SpriteLayer } = await import('../arena/arenaViews');
    const layer = new SpriteLayer<{ uid: number; x: number; y: number }>(() => new Sprite(Texture.WHITE), () => 1, APPEAR_FRUIT);
    const items = [{ uid: 1, x: 10, y: 10 }];
    const view = { left: 0, top: 0, right: 100, bottom: 100 };
    for (let i = 0; i < 9; i++) layer.sync(items, view, undefined, 1 / 3);
    expect((layer.container.children[0] as Sprite).scale.x).toBeLessThan(1);
  });

  it('les potions de l\'arène (bleue, mélasse) ondulent', async () => {
    const { SpriteLayer } = await import('../arena/arenaViews');
    const seen: string[] = [];
    const layer = new SpriteLayer<{ uid: number; x: number; y: number; id: number }>(
      () => new Sprite(Texture.WHITE),
      () => 1,
      APPEAR_BONUS,
      (b, age) => {
        if (POTION_IDS.includes(b.id)) seen.push(liquidAtlas(age));
        return null;
      },
    );
    const view = { left: 0, top: 0, right: 100, bottom: 100 };
    for (let i = 0; i < 15; i++) layer.sync([{ uid: 1, x: 5, y: 5, id: 9 }, { uid: 2, x: 6, y: 6, id: 20 }], view, undefined, 1);
    expect(new Set(seen)).toEqual(new Set(['bonus_type', 'bonus_liquid1', 'bonus_liquid2', 'bonus_liquid3']));
  });
});
