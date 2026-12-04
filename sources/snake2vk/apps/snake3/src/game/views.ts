import { random } from '@frutiback/mt-engine';
import { type ColorMatrix, ColorMatrixFilter, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { NumberMC, type AtlasName, type Library } from './assets';
import { BARRE_DOWN, BARRE_UP, BORDER, FRUTIBARRE_SIZE, HEIGHT, WIDTH } from './const';
import { SkinnedBody } from './skinView';
import type { GameEvent } from './events';
import type { Skin } from './skins';
import type { Bounds, Segment, Snake } from './snake';

/**
 * Level : fond vert, puis clip `playField` étiré sur toute la zone de jeu
 * (bg.playField._x/_y/_width/_height dans Level.as). Le contour blanc de l'onglet
 * « FRUTIBARRE » vient se raccorder à la bordure de ce terrain.
 */
export function makeBackground(lib: Library, event: GameEvent | null = null): Container {
  const c = new Container();
  const green = new Sprite(Texture.WHITE);
  green.tint = event?.frame ?? 0x83ca22;
  green.setSize(WIDTH, HEIGHT);
  // Un événement peut remplacer le terrain (ex. Halloween) ; sinon clip d'origine.
  const field = new Sprite(event?.playField ?? lib.texture('playField', 1));
  field.position.set(BORDER, BARRE_UP);
  field.setSize(WIDTH - BORDER * 2, HEIGHT - BARRE_UP - BARRE_DOWN);
  c.addChild(green, field);
  return c;
}

/**
 * Tête du serpent (clip « tete ») : frame 1 = verte. Les autres frames servent aux bonus
 * (fantôme, noire) et aux serpents du mode Battle (rouge, jaune, orange).
 * Point d'ancrage : x = 13 (jonction avec le cou), y = 15 = milieu vertical du dessin
 * (lignes opaques 2..27 de la frame 33×30), pour que la tête soit dans l'axe du corps.
 * Zone de collision `col` (1, -7, 14×14) reprise du port Eternaltwin.
 */
export class SnakeHead extends Sprite {
  /** Échelle logique de la tête (30 + 70 % selon la longueur), indépendante du skin. */
  k = 1;

  constructor(lib: Library, frame = 1) {
    super(lib.texture('tete', frame));
    this.anchor.set(13 / 33, 15 / 30);
  }

  /** Rectangle de collision en coordonnées du jeu (équivalent du clip `col`). */
  colRect(): Bounds {
    const k = this.k;
    const cx = this.x + Math.cos(this.rotation) * 8 * k;
    const cy = this.y + Math.sin(this.rotation) * 8 * k;
    const h = 7 * k;
    return { left: cx - h, top: cy - h, right: cx + h, bottom: cy + h };
  }
}

/** Contour puis remplissage, tronçon par tronçon (Snake.draw). Sert aussi aux serpents de l'arène. */
export function strokeSegments(g: Graphics, segs: readonly Segment[], borderColor: number, curved: boolean): void {
  for (const pass of ['border', 'fill'] as const) {
    for (const s of segs) {
      g.moveTo(s.from.x, s.from.y);
      if (curved) g.quadraticCurveTo(s.ctrl.x, s.ctrl.y, s.to.x, s.to.y);
      else g.lineTo(s.to.x, s.to.y);
      g.stroke({
        width: pass === 'border' ? s.borderWidth : s.fillWidth,
        color: pass === 'border' ? borderColor : s.color,
        alpha: s.alpha,
        cap: 'round',
        join: 'round',
      });
    }
  }
}

/** Snake.draw : contour puis remplissage, tronçon par tronçon. */
export function drawSnake(g: Graphics, snake: Snake, curved: boolean, time = 0): void {
  g.clear();
  strokeSegments(g, snake.segments(curved, time), snake.borderColor, curved);
}

/**
 * Corps + tête d'un serpent (Snake.draw). Le serpent principal en a une ;
 * la potion noire en crée une seconde pour son serpent autonome.
 * Avec un skin (ajout Frutiback), le corps devient un ruban texturé et la tête une image.
 */
export class SnakeView {
  readonly head: SnakeHead;
  private readonly lines: Graphics | null = null;
  private readonly skinned: SkinnedBody | null = null;
  private headFrame: number;
  private phosphor = 0;
  private readonly phosphorFilter = new ColorMatrixFilter();

  constructor(
    private readonly lib: Library,
    private readonly snake: Snake,
    layer: Container,
    headFrame = 1,
    private readonly skin: Skin | null = null,
  ) {
    this.head = new SnakeHead(lib, headFrame);
    this.headFrame = headFrame;
    if (skin) {
      this.skinned = new SkinnedBody(skin);
      this.head.texture = skin.head;
      this.head.anchor.set(...skin.headAnchor);
      layer.addChild(this.skinned, this.head);
    } else {
      this.lines = new Graphics();
      layer.addChild(this.lines, this.head);
    }
  }

  /** Frames de la tête d'origine : 1 normale, 2 fantôme (potion bleue), 3 noire. */
  setHeadFrame(frame: number): void {
    this.headFrame = frame;
    if (!this.skin) this.head.texture = this.lib.texture('tete', frame);
  }

  /**
   * Os phosphorescent : le squelette vire au cyan fluorescent (0 = couleurs d'origine, 1 = cyan),
   * par une matrice de couleurs qui garde les ombres et le dessin du skin.
   */
  setPhosphor(level: number): void {
    if (level === this.phosphor) return;
    this.phosphor = level;
    const targets = [this.head, this.skinned ?? this.lines].filter((t) => t !== null);
    if (level <= 0) {
      for (const t of targets) t.filters = [];
      return;
    }
    const k = level;
    const lerp = (a: number, b: number) => a + (b - a) * k;
    // Cyan saturé : la luminance part dans le vert et le bleu (poussés), le rouge s'éteint ; même
    // les traits sombres du dessin virent au bleu.
    const [lr, lg, lb] = [0.299, 0.587, 0.114];
    const row = (id: number, gain: number, offset: number) =>
      [lerp(id === 0 ? 1 : 0, lr * gain), lerp(id === 1 ? 1 : 0, lg * gain), lerp(id === 2 ? 1 : 0, lb * gain), 0, lerp(0, offset)];
    const m: number[] = [...row(0, 0, 0), ...row(1, 1.12, 0.03), ...row(2, 1.35, 0.16), 0, 0, 0, 1, 0];
    this.phosphorFilter.matrix = m as ColorMatrix;
    for (const t of targets) t.filters = [this.phosphorFilter];
  }

  hideBody(): void {
    this.lines?.clear();
    if (this.skinned) this.skinned.visible = false;
  }

  draw(tmod = 1): void {
    const s = this.snake;
    const k = 0.3 + 0.7 * s.scale;
    this.head.k = k;
    this.head.position.set(s.x, s.y);
    this.head.rotation = s.ang;
    const curved = tmod < 1.7;
    const time = performance.now() / 100;
    if (this.skin && this.skinned) {
      // Bouche ouverte juste après avoir mangé ; teinte fantôme pendant l'invincibilité.
      this.head.texture = s.eat > s.len - 1.6 ? this.skin.headEat : this.skin.head;
      this.head.scale.set(k / this.skin.res);
      this.head.tint = this.headFrame === 2 ? 0x9fc4ff : 0xffffff;
      this.head.alpha = this.skin.alpha * (this.headFrame === 2 ? 0.75 : 1);
      this.skinned.draw(s, curved, time);
      s.redraw = false;
      return;
    }
    this.head.scale.set(k);
    if (s.redraw && this.lines) {
      drawSnake(this.lines, s, curved, time);
      s.redraw = false;
    }
  }

  colRect(): Bounds {
    return this.head.colRect();
  }

  destroy(): void {
    this.lines?.destroy();
    this.skinned?.destroy({ children: true });
    this.head.destroy();
  }
}

/** Level.generate_pos : position aléatoire dans le terrain, en tenant compte de la taille. */
export function generatePos(w: number, h: number): { x: number; y: number } {
  const b = BORDER + 10;
  const x = b + random(Math.trunc(WIDTH - b * 2 - w)) + w / 2;
  const y = b + BARRE_UP + random(Math.trunc(HEIGHT - b * 2 - h - BARRE_UP - FRUTIBARRE_SIZE)) + h / 2;
  return { x, y };
}

export function overlaps(a: Bounds, b: Bounds): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/**
 * Port de Popup.as : le nombre de points jaillit en s'étirant sur X et Y à des vitesses
 * différentes, marque une pause d'une seconde, puis se rétracte.
 * Police rouge pour les gains, jaune encadrée de deux « beurk » pour les fruits pourris.
 */
export class Popup extends Container {
  private readonly maxSize: number;
  private xspeed = (1 + random(10) / 10) / 0.4;
  private yspeed = (1 + random(10) / 10) / 0.4;
  private xtime = 0;
  private ytime = 0;
  private ptime = 1;
  private xphase = true;
  private yphase = true;
  private pphase = false;
  done = false;

  constructor(lib: Library, x: number, y: number, points: number) {
    super();
    const negative = points < 0;
    const num = new NumberMC(lib, negative ? 'policePointYellow' : 'policePointRed', 'center', -2);
    num.setVal(Math.abs(points));
    this.addChild(num);
    if (negative) {
      const { left, right } = num.digitsBounds;
      const l = lib.sprite('beurk');
      l.x = left - 20;
      const r = lib.sprite('beurk');
      r.x = right + 20;
      this.addChild(l, r);
    }
    this.position.set(x, y);
    this.scale.set(0);
    this.maxSize = Math.min(50 + Math.abs(points) / 100, 200) / 100;
  }

  update(deltaT: number): void {
    if (this.pphase) {
      this.ptime -= deltaT;
      if (this.ptime < 0) {
        this.xphase = this.yphase = true;
        this.pphase = false;
      } else return;
    }
    if (this.xphase) this.xtime += deltaT * this.xspeed;
    if (this.yphase) this.ytime += deltaT * this.yspeed;
    this.scale.set(this.xtime * this.maxSize, this.ytime * this.maxSize);

    if (this.ptime > 0) {
      if (this.xphase && this.xtime > 1) {
        this.xphase = false;
        if (!this.yphase) this.pphase = true;
        this.xspeed *= -1;
      }
      if (this.yphase && this.ytime > 1) {
        this.yphase = false;
        if (!this.xphase) this.pphase = true;
        this.yspeed *= -1;
      }
    }
    if ((this.xspeed < 0 && this.xtime <= 0.3) || (this.yspeed < 0 && this.ytime <= 0.3)) {
      this.done = true;
      this.destroy({ children: true });
    }
  }
}

/**
 * Score avec les chiffres d'origine : symbole « police src » du .fla (dessins vectoriels du
 * style « gel », liseré blanc compris), redessinés en HD dans l'atlas « police »
 * (scripts/fla/export_hd.py). Mise en page de NumberMC : aligné à droite, chiffres espacés de
 * 1 px entre leurs dessins.
 */
export class ScoreText extends Container {
  private readonly digits = new Container();
  private value = '';

  constructor(
    private readonly lib: Library,
    glyphScale = 1.08,
    private readonly spacing = 1,
  ) {
    super();
    this.digits.scale.set(glyphScale);
    this.addChild(this.digits);
  }

  setVal(v: number): void {
    const txt = String(Math.trunc(Math.abs(v)));
    if (txt === this.value) return;
    this.value = txt;
    this.digits.removeChildren().forEach((c) => c.destroy());
    const textures = [...txt].map((c) => this.lib.texture('police', Number(c) + 1));
    // Boîte du dessin dans sa case (rognage de l'atlas HD, ou case entière à défaut).
    const box = (t: Texture) => t.trim ?? t.orig;
    const total = textures.reduce((w, t) => w + box(t).width + this.spacing, -this.spacing);
    // Centre vertical commun : celui du 0, pour garder la ligne de base de la police.
    const zero = box(this.lib.texture('police', 1));
    const cy = zero.y + zero.height / 2;
    let x = -total;
    for (const t of textures) {
      const s = new Sprite(t);
      s.position.set(x - box(t).x, -cy);
      this.digits.addChild(s);
      x += box(t).width + this.spacing;
    }
  }
}

/**
 * Bandeau du haut (clip « barreScore » + NumberMC « police ») et frutibarre du bas
 * (clip « fbarre » avec ses morceaux b1 / mid / b2, placés comme dans le port Eternaltwin).
 */
export class Hud extends Container {
  private readonly score: ScoreText;
  private readonly mid: Sprite;
  private readonly b1: Sprite;
  private readonly b2: Sprite;
  private midWidth = 0;
  readonly barMax = WIDTH - 125;

  constructor(lib: Library, event: GameEvent | null = null) {
    super();
    // Clip « barreScore » (149×17, blanc, bouts arrondis) redessiné en vectoriel pour rester net.
    const barre = new Graphics().roundRect(0, 0, 149, 17, 8.5).fill(event?.scoreBar ?? 0xffffff);
    barre.position.set(WIDTH - 163, 24);
    this.score = new ScoreText(lib);
    this.score.position.set(WIDTH - BORDER - 4, 32);
    this.score.setVal(0);

    // Frutibarre : atlas recolorés de l'événement s'il en fournit, sinon ceux du jeu.
    const tex = (name: AtlasName) => event?.atlases.get(name)?.[0] ?? lib.texture(name);
    const fbarre = new Container();
    fbarre.position.set(BORDER, HEIGHT - BARRE_DOWN);
    const frame = new Sprite(tex('fbarre'));
    frame.anchor.set(0, 1);
    this.b1 = new Sprite(tex('bout'));
    this.b1.anchor.set(1, 2 / 15);
    this.b1.position.set(91, -14);
    this.mid = new Sprite(tex('fbarre_mid'));
    this.mid.anchor.set(0, 2 / 16);
    this.mid.position.set(91, -14);
    this.mid.width = 0;
    this.b2 = new Sprite(tex('bout_droite'));
    this.b2.anchor.set(0, 2 / 15);
    this.b2.position.set(91, -14);
    fbarre.addChild(frame, this.b1, this.mid, this.b2);

    this.addChild(barre, this.score, fbarre);
  }

  setScore(score: number): void {
    this.score.setVal(score);
  }

  /** Game.main : la barre visible rattrape la valeur réelle avec un lissage de 10 %. */
  setBar(target: number): void {
    if (this.midWidth !== target) this.midWidth = this.midWidth * 0.9 + target * 0.1;
    this.mid.width = this.midWidth;
    this.b2.x = this.b1.x + this.midWidth;
  }
}
