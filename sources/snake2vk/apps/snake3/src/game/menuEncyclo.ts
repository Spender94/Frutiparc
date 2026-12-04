import { Key } from '@frutiback/mt-engine';
import { ColorMatrixFilter, Container, Graphics, Matrix, type FederatedPointerEvent, Sprite, Text } from 'pixi.js';
import { coverRect } from '../touch/layout';
import { type EncycloImage } from './assets';
import { HEIGHT, WIDTH } from './const';
import type { GameContext, Mode } from './context';
import {
  encycloStats,
  FLIP_START,
  type FlipState,
  fruitPage,
  pageImage,
  type PageImage,
  type Side,
  stepFlip,
  summaryText,
} from './encycloLogic';
import { fruitImageIndex } from './rules';
import { textResolution } from './menuOptions';

/**
 * L'Encyclopéfruit (Encyclo.as) : un livre qu'on feuillette avec ← → (ou en maintenant le doigt
 * à gauche / à droite), une page par fruit, avec la silhouette des fruits jamais ramassés.
 * Les positions sont celles du .fla ; les pages tournent autour de leur coin-pivot et sont
 * taillées par un masque en quartier, comme dans l'original.
 */

const BOOK_X = 53;
const BOOK_Y = 20;
const PAGE_WIDTH = 297;
const PAGE_HEIGHT = 443;
const LINE_LENGTH = 1000;
const PIVOT_LEFT = { x: BOOK_X + PAGE_WIDTH, y: BOOK_Y + PAGE_HEIGHT + PAGE_WIDTH };
const PIVOT_RIGHT = { x: BOOK_X + PAGE_WIDTH * 2 + 1.5, y: PIVOT_LEFT.y };

/** Cadre (x, y) de chaque dessin dans son repère d'origine ; la taille est celle du SVG. */
const PAGE_ORIGIN: Record<PageImage, { x: number; y: number }> = {
  1: { x: -297, y: -740 },
  2: { x: -298, y: -740 },
  3: { x: -297, y: -740 },
  4: { x: -297, y: -740 },
  5: { x: -297, y: -740 },
};
/** Ombre de pli de la page qui tourne : sa matrice dépend de l'image de la page (la 4 prend celle de la 1). */
const GRAD_ORIGIN = { x: -106.3, y: -221.5 };
const GRAD_POSE: Record<PageImage, [number, number, number, number, number, number]> = {
  1: [2.749420166015625, 0, 0, 1, 0, -518.5],
  2: [-2.749420166015625, 0, 0, 1, -297, -518.5],
  3: [-2.749420166015625, 0, 0, 1, -297, -518.5],
  4: [2.749420166015625, 0, 0, 1, 0, -518.5],
  5: [-2.7498779296875, 0, 0, 1, -297, -518.5],
};
const BASE_ORIGIN = { x: 3, y: 8 };
const DROP_CORNER_ORIGIN = { x: -166.3, y: -838.09 };
const DROP_LARGE_ORIGIN = { x: 0, y: -840.02 };
const BOOK_RECT = { x: BOOK_X + 3, y: BOOK_Y + 8, w: 592.95, h: 442.95 };
/** Flèche de retour (fback) : coin bas droit de l'écran. */
const BACK = { x: 706.95 - 57.5, y: 449.2 - 26.5, w: 47.7, h: 51 };

/** Gabarit d'une page de fruit (clip `tpl`), en coordonnées de page. */
const TPL = {
  left: { x: -297.1, y: -740.05 },
  right: { x: -294.1, y: -740.05 },
  skin: { x: 148.3, y: 217.6, k: 1.7 },
  name: { cx: 147.7, y: 60.05, size: 20 },
  value: { cx: 81.3, y: 350.1, size: 30 },
  count: { cx: 215.9, y: 350.1, size: 30 },
  folioLeft: { x: 6.25, y: 14.65, size: 15 },
  folioRight: { x: 289.55, y: 14.65, size: 15 },
};
const SUMMARY = { cx: -143.58, y: -658.45, size: 14, line: 17 };
const INK = 0x578529;
/** Silhouette d'un fruit jamais ramassé : tout le dessin en #7FB438 (le cxform d'updateTemplate). */
const SILHOUETTE = [0, 0, 0, 0, 0x7f / 255, 0, 0, 0, 0, 0xb4 / 255, 0, 0, 0, 0, 0x38 / 255, 0, 0, 0, 10, 0];

/** Une page du livre : son dessin, et (pour une page de fruit) le gabarit rempli. */
class PageView {
  readonly root = new Container();
  /** Tous les textes de la page (leur résolution suit le zoom de la fenêtre). */
  readonly texts: Text[] = [];
  private readonly art: Sprite;
  private readonly tpl = new Container();
  private readonly skinLayer = new Container();
  private readonly name = this.label(TPL.name.size, 'center');
  private readonly value = this.label(TPL.value.size, 'center');
  private readonly count = this.label(TPL.count.size, 'center');
  private readonly folio = this.label(TPL.folioLeft.size, 'left', 0xffffff);
  private readonly summary = new Text({
    text: '',
    style: { fontFamily: 'Alba', fontSize: SUMMARY.size, fill: INK, align: 'center', lineHeight: SUMMARY.line },
  });
  private readonly grad: Sprite;
  private readonly gradHolder = new Container();
  private readonly silhouette = new ColorMatrixFilter();

  constructor(
    private readonly ctx: GameContext,
    private readonly textures: Record<EncycloImage, import('pixi.js').Texture>,
    withGrad: boolean,
  ) {
    this.art = new Sprite(textures.page3);
    this.silhouette.matrix = SILHOUETTE as ColorMatrixFilter['matrix'];
    this.summary.anchor.set(0.5, 0);
    this.summary.position.set(SUMMARY.cx, SUMMARY.y + 2.5);
    this.texts.push(this.summary);
    this.tpl.addChild(this.skinLayer, this.name, this.value, this.count, this.folio);
    this.grad = new Sprite(textures.pageGrad);
    this.grad.position.set(GRAD_ORIGIN.x, GRAD_ORIGIN.y);
    this.gradHolder.addChild(this.grad);
    this.gradHolder.visible = withGrad;
    this.root.addChild(this.art, this.summary, this.tpl, this.gradHolder);
  }

  private label(size: number, align: 'left' | 'center', fill = INK): Text {
    const t = new Text({ text: '', style: { fontFamily: 'Alba', fontSize: size, fill } });
    t.anchor.set(align === 'center' ? 0.5 : 0, 0.82);
    this.texts.push(t);
    return t;
  }

  /** Ombre de pli (page qui tourne) : opacité 0..1. */
  setShade(alpha: number): void {
    this.gradHolder.alpha = Math.min(1, Math.max(0, alpha));
    this.gradHolder.visible = alpha > 0;
  }

  show(cur: number, side: Side): void {
    const image = pageImage(cur, side);
    this.art.texture = this.textures[`page${image}` as EncycloImage];
    this.art.position.set(PAGE_ORIGIN[image].x, PAGE_ORIGIN[image].y);
    this.gradHolder.setFromMatrix(new Matrix(...GRAD_POSE[image]));
    this.summary.visible = image === 4;
    this.tpl.visible = image === 1 || image === 2;
    if (image === 4) {
      this.summary.text = summaryText(encycloStats(this.ctx.save.fruits));
    } else if (this.tpl.visible) {
      this.fill(cur, side);
    }
  }

  private fill(cur: number, side: Side): void {
    const p = fruitPage(cur, this.ctx.save.fruits, () => Math.floor(Math.random() * 1000));
    const t = side === 'left' ? TPL.left : TPL.right;
    this.tpl.position.set(t.x, t.y);
    this.skinLayer.removeChildren().forEach((c) => c.destroy());
    const skin = this.ctx.lib.sprite('fruit_type', fruitImageIndex(p.fid));
    skin.position.set(TPL.skin.x, TPL.skin.y);
    skin.scale.set(TPL.skin.k);
    if (p.silhouette) skin.filters = [this.silhouette];
    this.skinLayer.addChild(skin);
    this.place(this.name, p.name, TPL.name.cx, TPL.name.y + TPL.name.size);
    this.place(this.value, p.value, TPL.value.cx, TPL.value.y + TPL.value.size);
    this.place(this.count, p.count, TPL.count.cx, TPL.count.y + TPL.count.size);
    const f = side === 'left' ? TPL.folioLeft : TPL.folioRight;
    this.folio.anchor.set(side === 'left' ? 0 : 1, 0.82);
    this.place(this.folio, String(p.folio), f.x, f.y + f.size);
  }

  private place(t: Text, content: string, x: number, y: number): void {
    t.text = content;
    t.position.set(x, y);
  }
}

export class MenuEncyclo implements Mode {
  private readonly container = new Container();
  private readonly bg: Sprite;
  private readonly book = new Container();
  private flip: FlipState = { ...FLIP_START };
  private pointerDown = false;
  private pointerX = 0;
  private resolution = 0;
  private closed = false;
  private parts: {
    left: PageView;
    right: PageView;
    turning: PageView;
    under: PageView;
    hole: Sprite;
    dropCorner: Container;
    dropLarge: Container;
    leftMask: Graphics;
    rightMask: Graphics;
  } | null = null;
  private escapeHeld = true;

  constructor(
    private readonly ctx: GameContext,
    private readonly onBack: () => void,
  ) {
    this.bg = new Sprite(ctx.lib.texture('menuBackground'));
    this.container.addChild(this.bg, this.book);
    ctx.root.addChild(this.container);
    ctx.lib
      .loadEncyclo()
      .then((textures) => {
        if (!this.closed) this.build(textures);
      })
      .catch((e) => console.error('Encyclopéfruit :', e));
  }

  private build(textures: Record<EncycloImage, import('pixi.js').Texture>): void {
    const { ctx, book } = this;
    const base = new Sprite(textures.bookBase);
    base.position.set(BOOK_X + BASE_ORIGIN.x, BOOK_Y + BASE_ORIGIN.y);

    // Les quatre pages du livre, dans l'ordre des profondeurs d'init_book.
    const left = new PageView(ctx, textures, false);
    left.root.position.set(PIVOT_LEFT.x, PIVOT_LEFT.y);
    const under = new PageView(ctx, textures, false);
    under.root.position.set(PIVOT_RIGHT.x, PIVOT_RIGHT.y);
    const hole = new Sprite(textures.bookHole);
    hole.position.set(BOOK_X, BOOK_Y);
    const right = new PageView(ctx, textures, false);
    right.root.position.set(PIVOT_RIGHT.x, PIVOT_RIGHT.y);
    const turning = new PageView(ctx, textures, true);
    turning.root.position.set(PIVOT_LEFT.x, PIVOT_LEFT.y);

    const drop = (key: 'dropCorner' | 'dropLarge', origin: { x: number; y: number }): Container => {
      const c = new Container();
      c.position.set(PIVOT_LEFT.x, PIVOT_LEFT.y);
      const s = new Sprite(textures[key]);
      s.position.set(origin.x, origin.y);
      c.addChild(s);
      c.alpha = 0;
      return c;
    };
    const dropCorner = drop('dropCorner', DROP_CORNER_ORIGIN);
    const dropLarge = drop('dropLarge', DROP_LARGE_ORIGIN);
    const rect = () => new Graphics().rect(BOOK_RECT.x, BOOK_RECT.y, BOOK_RECT.w, BOOK_RECT.h).fill(0xffffff);
    const cornerClip = rect();
    const largeClip = rect();
    dropCorner.mask = cornerClip;
    dropLarge.mask = largeClip;

    const leftMask = new Graphics();
    const rightMask = new Graphics();
    right.root.mask = rightMask;
    turning.root.mask = leftMask;

    const back = new Sprite(ctx.lib.texture('fleche'));
    back.position.set(BACK.x, BACK.y);
    back.eventMode = 'static';
    back.cursor = 'pointer';
    back.on('pointertap', () => this.leave());

    // Zone de feuilletage : maintenir à gauche ou à droite de l'écran (doigt ou souris).
    const hit = new Graphics().rect(0, 0, WIDTH, HEIGHT).fill({ color: 0xffffff, alpha: 0.001 });
    hit.eventMode = 'static';
    hit.on('pointerdown', (e: FederatedPointerEvent) => {
      this.pointerDown = true;
      this.pointerX = e.getLocalPosition(this.book).x;
    });
    hit.on('pointermove', (e: FederatedPointerEvent) => {
      this.pointerX = e.getLocalPosition(this.book).x;
    });
    const release = () => {
      this.pointerDown = false;
    };
    hit.on('pointerup', release);
    hit.on('pointerupoutside', release);

    book.addChild(
      base,
      left.root,
      under.root,
      hole,
      dropCorner,
      dropLarge,
      cornerClip,
      largeClip,
      right.root,
      turning.root,
      leftMask,
      rightMask,
      hit,
      back,
    );
    this.parts = { left, right, turning, under, hole, dropCorner, dropLarge, leftMask, rightMask };
    this.showPages();
    this.update();
  }

  private showPages(): void {
    const p = this.parts;
    if (!p) return;
    const cur = this.flip.page;
    p.left.show(cur - 1, 'left');
    p.right.show(cur, 'right');
    p.turning.show(cur + 1, 'left');
    p.under.show(cur + 2, 'right');
  }

  /** Masque en quartier d'update() : le même polygone taille la page qui tourne et la page de droite. */
  private drawMask(g: Graphics, ratio: number): void {
    const ang = (Math.PI / 180) * (ratio * 45);
    const dx = LINE_LENGTH * Math.sin(ang);
    const dy = LINE_LENGTH * Math.cos(ang);
    g.clear()
      .poly([
        BOOK_X,
        BOOK_Y - PAGE_HEIGHT * 0.5,
        BOOK_X,
        BOOK_Y + PAGE_HEIGHT,
        BOOK_X + PAGE_WIDTH,
        BOOK_Y + PAGE_HEIGHT + PAGE_WIDTH,
        BOOK_X + PAGE_WIDTH + dx,
        BOOK_Y + PAGE_HEIGHT + PAGE_WIDTH - dy,
      ])
      .fill(0xff0000);
  }

  private update(): void {
    const p = this.parts;
    if (!p) return;
    const ratio = this.flip.rotation / 90;
    this.drawMask(p.leftMask, ratio);
    this.drawMask(p.rightMask, ratio);
    p.turning.root.rotation = (this.flip.rotation * Math.PI) / 180;
    p.turning.setShade(ratio);
    p.dropCorner.rotation = (45 * ratio * Math.PI) / 180;
    p.dropCorner.alpha = Math.min(1, ratio * 0.85);
    p.dropLarge.rotation = (45 * ratio * Math.PI) / 180;
    p.dropLarge.alpha = this.flip.page >= 2 ? Math.min(1, Math.max(0, (1 - ratio * 1.5) * 0.9)) : 0;
    p.hole.visible = this.flip.page === 0 && this.flip.rotation > 0;
  }

  private leave(): void {
    this.ctx.play('sound_retmenu');
    this.onBack();
  }

  main(): void {
    const wt = this.container.worldTransform;
    const res = textResolution(window.devicePixelRatio || 1, Math.hypot(wt.a, wt.b));
    const c = coverRect(this.ctx.screen.view, WIDTH, HEIGHT);
    this.bg.position.set(c.x, c.y);
    this.bg.setSize(c.w, c.h);
    const p = this.parts;
    if (!p) return;
    if (Math.abs(res - this.resolution) > 0.05) {
      this.resolution = res;
      for (const v of [p.left, p.right, p.turning, p.under]) {
        for (const t of v.texts) t.resolution = res;
      }
    }

    // Échap : retour au menu (en plus de la flèche), une fois la touche relâchée.
    const esc = this.ctx.keys.isDown(Key.ESCAPE);
    if (esc && !this.escapeHeld) {
      this.leave();
      return;
    }
    this.escapeHeld = esc;

    const k = this.ctx.keys;
    const input = {
      left: k.isDown(Key.LEFT) || (this.pointerDown && this.pointerX < WIDTH / 2),
      right: k.isDown(Key.RIGHT) || (this.pointerDown && this.pointerX > WIDTH / 2),
    };
    const before = this.flip.page;
    const step = stepFlip(this.flip, input, this.ctx.clock.tmod);
    this.flip = step.state;
    if (step.pageSound) this.ctx.play('sound_page');
    if (this.flip.page !== before) this.showPages();
    this.update();
  }

  close(): void {
    this.closed = true;
    this.container.destroy({ children: true });
  }
}


