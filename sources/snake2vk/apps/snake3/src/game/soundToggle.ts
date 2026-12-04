import { Container, Graphics, type FederatedPointerEvent } from 'pixi.js';
import type { GameContext } from './context';
import { writeSave } from './save';

const KEY_M = 77;
/** Position du bouton (coin haut gauche) et rayon de la pastille. */
export const SOUND_BUTTON = { x: 20, y: 20, r: 13 };
/** Curseur de volume, déplié à droite de la pastille au survol. */
const TRACK_X = SOUND_BUTTON.r + 10;
const TRACK_W = 64;
const PANEL_RIGHT = TRACK_X + TRACK_W + 11;
const KNOB_R = 4.5;

/**
 * Bouton son (ajout Frutiback) : pastille ronde en haut à gauche, présente sur tous les écrans.
 * Au survol, un curseur se déplie à droite pour régler le volume ; un clic sur la pastille (ou la
 * touche M) coupe ou rétablit le son. Volume et coupure sont mémorisés dans la sauvegarde.
 */
export class SoundToggle {
  readonly view = new Container();
  private readonly panel = new Graphics();
  private readonly slider = new Graphics();
  private readonly button = new Container();
  private readonly disc = new Graphics();
  private readonly icon = new Graphics();
  private hover = false;
  private dragging = false;
  private pressedDisc = false;
  /** Ouverture du curseur, 0 (replié) à 1 (déplié). */
  private open = 0;
  private latch = false;

  constructor(
    private readonly ctx: GameContext,
    x = SOUND_BUTTON.x,
  ) {
    this.view.position.set(x, SOUND_BUTTON.y);
    this.view.eventMode = 'static';
    this.view.cursor = 'pointer';
    this.view.hitArea = { contains: (x: number, y: number) => this.onDisc(x, y) || this.onPanel(x, y) };
    this.view.on('pointerover', () => (this.hover = true));
    this.view.on('pointerout', () => (this.hover = false));
    this.view.on('pointerdown', (e) => this.press(e));
    this.view.on('globalpointermove', (e) => this.dragging && this.slide(e));
    this.view.on('pointerup', (e) => this.release(e));
    this.view.on('pointerupoutside', (e) => this.release(e));
    this.button.addChild(this.disc, this.icon);
    this.view.addChild(this.panel, this.slider, this.button);
    ctx.sound.setMasterVolume(ctx.save.volume);
    ctx.sound.setMuted(ctx.save.muted);
    this.draw();
  }

  /** Raccourci clavier M et animation du curseur. */
  update(): void {
    const m = this.ctx.keys.isDown(KEY_M);
    if (m && !this.latch) this.toggle();
    this.latch = m;

    // Bouton masqué (partie en cours) : il ne reçoit plus le pointerout, on referme le curseur.
    if (!this.view.visible) this.hover = this.dragging = false;
    const target = this.hover || this.dragging ? 1 : 0;
    if (this.open !== target) {
      this.open += (target - this.open) * 0.3;
      if (Math.abs(target - this.open) < 0.01) this.open = target;
      this.draw();
    }
  }

  private onDisc(x: number, y: number): boolean {
    return x * x + y * y <= (SOUND_BUTTON.r + 3) ** 2;
  }

  private onPanel(x: number, y: number): boolean {
    return this.open > 0.5 && x >= 0 && x <= PANEL_RIGHT && Math.abs(y) <= SOUND_BUTTON.r + 3;
  }

  private press(e: FederatedPointerEvent): void {
    const { x, y } = e.getLocalPosition(this.view);
    if (this.onDisc(x, y)) {
      this.pressedDisc = true;
    } else {
      this.dragging = true;
      this.slide(e);
    }
  }

  private release(e: FederatedPointerEvent): void {
    const { x, y } = e.getLocalPosition(this.view);
    if (this.pressedDisc && this.onDisc(x, y)) this.toggle();
    if (this.dragging) this.store();
    this.pressedDisc = false;
    this.dragging = false;
  }

  /** Place le volume sous le pointeur ; monter le curseur rétablit le son s'il était coupé. */
  private slide(e: FederatedPointerEvent): void {
    const x = e.getLocalPosition(this.view).x;
    const volume = Math.min(1, Math.max(0, (x - TRACK_X) / TRACK_W));
    this.ctx.sound.setMasterVolume(volume);
    if (volume > 0 && this.ctx.sound.muted) this.ctx.sound.setMuted(false);
    this.draw();
  }

  private toggle(): void {
    const sound = this.ctx.sound;
    if (sound.muted || sound.masterVolume === 0) {
      sound.setMuted(false);
      // Curseur laissé à zéro : on repart d'un volume audible.
      if (sound.masterVolume === 0) sound.setMasterVolume(0.5);
    } else {
      sound.setMuted(true);
    }
    this.store();
    this.draw();
  }

  private store(): void {
    this.ctx.save.muted = this.ctx.sound.muted;
    this.ctx.save.volume = this.ctx.sound.masterVolume;
    writeSave(this.ctx.save);
  }

  private draw(): void {
    const { r } = SOUND_BUTTON;
    const volume = this.ctx.sound.masterVolume;
    const silent = this.ctx.sound.muted || volume === 0;
    const open = this.open;

    // Volet du curseur, glissé derrière la pastille, même style qu'elle.
    this.panel.clear();
    this.slider.clear();
    if (open > 0) {
      const right = r + (PANEL_RIGHT - r) * open;
      this.panel
        .roundRect(-r, -r + 1.5, right + r, 2 * r, r)
        .fill({ color: 0x000000, alpha: 0.25 * open })
        .roundRect(-r, -r, right + r, 2 * r, r)
        .fill({ color: 0x14210a, alpha: 0.75 * open })
        .stroke({ color: 0xffffff, width: 1.5, alpha: 0.95 * open });

      const a = Math.max(0, open * 2 - 1);
      const knob = TRACK_X + TRACK_W * volume;
      const cap = 'round' as const;
      this.slider
        .moveTo(TRACK_X, 0)
        .lineTo(TRACK_X + TRACK_W, 0)
        .stroke({ color: 0xffffff, width: 3, alpha: 0.3 * a, cap });
      if (volume > 0) {
        this.slider
          .moveTo(TRACK_X, 0)
          .lineTo(knob, 0)
          .stroke({ color: silent ? 0xaaaaaa : 0xafe868, width: 3, alpha: a, cap });
      }
      this.slider.circle(knob, 0, KNOB_R).fill({ color: 0xffffff, alpha: a });
    }

    this.button.scale.set(1 + 0.1 * open);
    drawDisc(this.disc, open > 0.5);

    const white = { color: 0xffffff, alpha: silent ? 0.55 : 1 };
    const line = { color: 0xffffff, width: 1.6, alpha: 0.95, cap: 'round' as const };
    const g = this.icon.clear();
    // Haut-parleur, légèrement décalé à gauche pour équilibrer avec les ondes.
    g.roundRect(-7.5, -2.8, 3.5, 5.6, 0.8).fill(white);
    g.poly([-4.6, -2.8, 0, -6.2, 0, 6.2, -4.6, 2.8]).fill(white);
    if (silent) {
      // Barre rouge en travers.
      g.moveTo(-8, 7).lineTo(8, -7).stroke({ color: 0xff5a4e, width: 2.4, cap: 'round' });
    } else {
      // Une onde à bas volume, deux au-delà de la moitié.
      for (const rad of volume < 0.5 ? [3.6] : [3.6, 7]) {
        g.moveTo(1.5 + rad * Math.cos(-0.85), rad * Math.sin(-0.85)).arc(1.5, 0, rad, -0.85, 0.85).stroke(line);
      }
    }
  }
}

/** Pastille sombre translucide, liseré clair : lisible sur tous les fonds du jeu. */
export function drawDisc(g: Graphics, lit: boolean): void {
  const { r } = SOUND_BUTTON;
  g.clear()
    .circle(0, 1.5, r)
    .fill({ color: 0x000000, alpha: 0.25 })
    .circle(0, 0, r)
    .fill({ color: 0x14210a, alpha: lit ? 0.75 : 0.55 })
    .stroke({ color: 0xffffff, width: 1.5, alpha: lit ? 0.95 : 0.7 });
}
