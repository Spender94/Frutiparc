import { Key } from '@frutiback/mt-engine';
import { ColorMatrixFilter, Container, Sprite } from 'pixi.js';
import { HEIGHT, WIDTH } from './const';
import { coverRect } from '../touch/layout';
import { CHANNEL_MUSIC_1, CHANNEL_MUSIC_2, MUSIC_FADE_LENGTH, type GameContext, type Mode } from './context';

/** Retrait des flèches depuis les bords, pour qu'elles soient entières. */
const ARROW_INSET = 36;

export interface MenuItem {
  /** Frame du clip « menu » (1 challenge, 2 battle, 3 options, 4 encyclopéfruit, 5 retour…). */
  id: number;
  disabled?: boolean;
  /** Visuel propre à l'entrée (ajout Frutiback), à la place de la frame du clip « menu ». */
  makeView?: () => Container;
}

interface Entry {
  item: MenuItem;
  view: Container;
  tint: ColorMatrixFilter;
  a: number;
  x: number;
  y: number;
}

/**
 * Port de snake3/Menu.as : carrousel elliptique d'options, les plus proches (en bas)
 * sont plus grandes et plus claires. Flèches latérales pour tourner, clic pour choisir.
 * Ajout : navigation clavier (← → pour tourner, Entrée pour valider).
 */
export class Menu implements Mode {
  readonly container = new Container();
  private readonly title: Sprite;
  private readonly entries: Entry[] = [];
  private titleDs = 2;
  private titleDr = 0.3;
  private curAng = Math.PI / 2;
  private targetAng = Math.PI / 2;
  private readonly deltaAng = 0.1;
  private ts = 0;
  private chosen = false;
  private latch = true;
  /** Fond, agrandi pour couvrir tout l'écran (plus large que le terrain sur téléphone). */
  private readonly bg: Sprite;

  constructor(
    private readonly ctx: GameContext,
    items: MenuItem[],
    private readonly onSelect: (id: number) => void,
  ) {
    this.bg = new Sprite(ctx.lib.texture('menuBackground'));
    this.container.addChild(this.bg);

    const { sound } = ctx;
    if (!sound.isPlaying('sound_menu_loop', CHANNEL_MUSIC_1)) {
      sound.setVolume(CHANNEL_MUSIC_1, 0);
      sound.fade(CHANNEL_MUSIC_2, CHANNEL_MUSIC_1, MUSIC_FADE_LENGTH);
      sound.loop('sound_menu_loop', CHANNEL_MUSIC_1);
    }

    const n = items.length;
    items.forEach((item, i) => {
      const view = item.makeView?.() ?? ctx.lib.sprite('menu', item.id);
      const tint = new ColorMatrixFilter();
      view.filters = [tint];
      if (!item.disabled) {
        view.eventMode = 'static';
        view.cursor = 'pointer';
        view.on('pointertap', () => {
          // Plein écran (Android) : seulement pendant un geste du joueur, donc ici.
          this.ctx.shell.enterFullscreen();
          this.select(item);
        });
      }
      this.container.addChild(view);
      this.entries.push({ item, view, tint, a: (i / n) * Math.PI * 2, x: 0, y: 0 });
    });

    // « Frutisnake 3 » : l'atlas HD du titre est retouché (scripts/fla/title3.py).
    this.title = ctx.lib.sprite('title');
    this.title.position.set(WIDTH / 2, 80);
    this.container.addChild(this.title, this.makeArrow(ARROW_INSET, -1), this.makeArrow(WIDTH - ARROW_INSET, 1));
    ctx.root.addChild(this.container);
    this.main();
  }

  /**
   * Flèches rentrées dans l'écran (ajout Frutiback) : l'original les plaçait pile sur les bords
   * (x = 0 et WIDTH), à moitié coupées.
   */
  private makeArrow(x: number, dir: number): Sprite {
    const s = this.ctx.lib.sprite('fleche');
    s.position.set(x, HEIGHT / 2);
    if (dir < 0) s.rotation = Math.PI;
    s.eventMode = 'static';
    s.cursor = 'pointer';
    s.on('pointertap', () => this.rotate(dir));
    return s;
  }

  private rotate(dir: number): void {
    this.ctx.play('sound_rotmenu');
    this.targetAng += (dir * 2 * Math.PI) / this.entries.length;
  }

  /** Sous-écran affiché par-dessus le menu (ex. choix de difficulté) : il reçoit les touches. */
  private overlay: Mode | null = null;

  openOverlay(overlay: Mode): void {
    this.overlay = overlay;
  }

  /** Ferme le sous-écran et rend la main au menu. */
  closeOverlay(): void {
    this.overlay?.close();
    this.overlay = null;
    this.chosen = false;
    this.latch = true;
  }

  private select(item: MenuItem): void {
    if (this.chosen || item.disabled) return;
    this.chosen = true;
    this.ctx.play('sound_selmenu');
    this.onSelect(item.id);
  }

  /** L'élément au premier plan (le plus bas à l'écran). */
  private front(): Entry {
    return this.entries.reduce((a, b) => (b.y > a.y ? b : a));
  }

  main(): void {
    const c = coverRect(this.ctx.screen.view, WIDTH, HEIGHT);
    this.bg.position.set(c.x, c.y);
    this.bg.setSize(c.w, c.h);
    if (this.overlay) {
      this.overlay.main();
      return;
    }
    const tmod = this.ctx.clock.tmod;
    const keys = this.ctx.keys;
    const l = keys.isDown(Key.LEFT);
    const r = keys.isDown(Key.RIGHT);
    const enter = keys.isDown(Key.ENTER) || keys.isDown(Key.SPACE);
    if (!this.latch) {
      if (l) this.rotate(-1);
      if (r) this.rotate(1);
      if (enter) this.select(this.front().item);
    }
    this.latch = l || r || enter;

    // Titre qui « respire » et oscille.
    this.title.scale.x += (this.titleDs / 100) * tmod;
    this.title.scale.y += (this.titleDs / 100) * tmod;
    this.title.angle += this.titleDr * tmod;
    // L'original inversait le sens à chaque dépassement ; avec un pas variable (tmod), un gros
    // pas laisse le titre hors limites à l'image suivante et il restait bloqué. On repart donc
    // toujours vers l'intérieur.
    if (this.title.scale.x > 1.1) this.titleDs = -Math.abs(this.titleDs);
    else if (this.title.scale.x < 0.9) this.titleDs = Math.abs(this.titleDs);
    if (this.title.angle > 2) this.titleDr = -Math.abs(this.titleDr);
    else if (this.title.angle < -2) this.titleDr = Math.abs(this.titleDr);

    if (this.curAng !== this.targetAng) {
      const step = this.deltaAng * tmod;
      if (Math.sin(this.curAng - this.targetAng) < 0) {
        this.curAng += step;
        if (Math.sin(this.curAng - this.targetAng) > 0) this.curAng = this.targetAng;
      } else {
        this.curAng -= step;
        if (Math.sin(this.curAng - this.targetAng) < 0) this.curAng = this.targetAng;
      }
    }

    for (const e of this.entries) {
      const a = e.a + this.curAng;
      e.x = (Math.cos(a) * WIDTH) / 3;
      e.y = Math.sin(a) * 100 + e.item.id / 100;
    }
    this.ts += 0.1 * tmod;
    const sorted = [...this.entries].sort((a, b) => a.y - b.y);
    sorted.forEach((e, i) => {
      // Le fond reste en 0 ; titre et flèches passent devant le carrousel.
      this.container.setChildIndex(e.view, 1 + i);
      e.view.position.set(e.x + WIDTH / 2, e.y + HEIGHT / 2 - 50);
      const p = (e.y + 100) / 200;
      e.view.scale.set((30 + p * 50 + Math.sin(this.ts + i) * 3) / 100);
      // Color.setTransform({ ra: p*100, ga: p*60+40, ba: p*100, aa: 50 si désactivé }).
      const alpha = e.item.disabled ? 0.5 : 1;
      // prettier-ignore
      e.tint.matrix = [
        p, 0, 0, 0, 0,
        0, p * 0.6 + 0.4, 0, 0, 0,
        0, 0, p, 0, 0,
        0, 0, 0, alpha, 0,
      ];
    });
  }

  close(): void {
    this.overlay?.close();
    this.overlay = null;
    this.container.destroy({ children: true });
  }
}
