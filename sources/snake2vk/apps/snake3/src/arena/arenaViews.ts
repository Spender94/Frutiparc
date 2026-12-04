import { type ArenaBomb, type ArenaSnake, AURA_RADIUS, BONUS, DEBUFF } from '@frutiback/arena-core';
import type { Rng } from '@frutiback/mt-engine';
import { BitmapText, ColorMatrixFilter, Container, Graphics, Sprite, Text, Texture, TilingSprite } from 'pixi.js';
import type { Library } from '../game/assets';
import { BORDER, HEIGHT, WIDTH } from '../game/const';
import { FONT } from '../game/context';
import { APPEAR_FRUIT, timelineScale } from '../game/entities';
import { SkinnedBody } from '../game/skinView';
import type { Skin } from '../game/skins';
import type { Bounds } from '../game/snake';
import { SnakeHead, strokeSegments } from '../game/views';
import type { ArenaTheme } from './arenaTheme';
import { scatterDecor } from './decor';
import { lerpPoint } from './fixedStep';
import { ARENA_PALETTE } from './palette';

/** Largeur de tête (headWidth) qui correspond à la tête d'origine à l'échelle 1. */
const HEAD_REF_WIDTH = 18;
/** Nom des serpents (police bitmap, voir `SnakeView.label`). */
const LABEL_STYLE = { fontFamily: FONT, fontWeight: 'bold', fontSize: 12, fill: 0xffffff, stroke: { color: 0x1f4a00, width: 3 } } as const;

function inside(p: { x: number; y: number }, v: Bounds): boolean {
  return p.x > v.left && p.x < v.right && p.y > v.top && p.y < v.bottom;
}

/**
 * Sol de l'arène, propre au mode : couleur unie ou texture raccordable du thème, décors semés,
 * mur tout autour, sur la couleur du cadre (celle de l'événement ou le vert d'origine).
 */
export function makeArenaGround(theme: ArenaTheme, frame: number | null, w: number, h: number, rng: Rng): Container {
  const c = new Container();
  const outside = new Sprite(Texture.WHITE);
  outside.tint = frame ?? 0x83ca22;
  outside.position.set(-WIDTH, -HEIGHT);
  outside.setSize(w + WIDTH * 2, h + HEIGHT * 2);
  const floor = new Sprite(Texture.WHITE);
  floor.tint = theme.color;
  floor.setSize(w, h);
  c.addChild(outside, floor);
  if (theme.ground) c.addChild(new TilingSprite({ texture: theme.ground, width: w, height: h }));
  for (const d of scatterDecor(w, h, theme.decorDensity, theme.decor.length, rng)) {
    const s = new Sprite(theme.decor[d.index]!);
    s.anchor.set(0.5);
    s.position.set(d.x, d.y);
    s.rotation = d.rotation;
    s.scale.set(d.scale);
    c.addChild(s);
  }
  const wall = new Graphics()
    .rect(-BORDER / 2, -BORDER / 2, w + BORDER, h + BORDER)
    .stroke({ width: BORDER, color: 0x006c00 });
  c.addChild(wall);
  return c;
}

/** Petit pictogramme « vrai joueur » (tête et épaules), blanc cerné de vert foncé. */
export function drawPerson(g: Graphics, x: number, y: number, scale = 1): Graphics {
  const s = scale;
  return g
    .circle(x, y - 3 * s, 2.6 * s)
    .fill(0xffffff)
    .stroke({ width: 1.2, color: 0x1f4a00 })
    .roundRect(x - 4 * s, y + 0.5 * s, 8 * s, 5 * s, 2.5 * s)
    .fill(0xffffff)
    .stroke({ width: 1.2, color: 0x1f4a00 });
}

/** Un serpent de l'arène à l'écran : corps (ou ruban du skin), tête, pseudo (sauf pour le joueur). */
export class ArenaSnakeView {
  private readonly body = new Graphics();
  private readonly skinned: SkinnedBody | null;
  private readonly head: SnakeHead;
  /**
   * Nom au-dessus de la tête, créé à la première apparition à l'écran (la plupart des bots sont
   * loin au démarrage), en police bitmap partagée par tous les serpents.
   */
  private label: BitmapText | null = null;
  private readonly heads: Container;
  /** Halo des bonus à zone (inverseur, mélasse) et anneau du double points, sous le corps. */
  private readonly aura = new Graphics();
  /** Pictogramme devant le pseudo d'un vrai joueur (en ligne). */
  private readonly person: Graphics | null;
  private prevX: number;
  private prevY: number;

  constructor(
    lib: Library,
    private readonly snake: ArenaSnake,
    bodies: Container,
    heads: Container,
    private readonly skin: Skin | null,
    /** Faux pour le serpent du joueur : son propre nom ne lui apprend rien. */
    private readonly showName: boolean,
    /** Vrai joueur (en ligne, pas un bot) : pictogramme devant le pseudo. */
    human = false,
  ) {
    const p = ARENA_PALETTE[snake.colorIndex] ?? ARENA_PALETTE[0]!;
    this.head = new SnakeHead(lib, p.headFrame);
    if (p.hue !== 0) {
      const f = new ColorMatrixFilter();
      f.hue(p.hue, false);
      this.head.filters = [f];
    }
    this.skinned = skin ? new SkinnedBody(skin) : null;
    if (skin) {
      this.head.texture = skin.head;
      this.head.anchor.set(...skin.headAnchor);
    }
    bodies.addChild(this.aura, this.skinned ?? this.body);
    this.heads = heads;
    heads.addChild(this.head);
    this.person = human && showName ? drawPerson(new Graphics(), 0, 0) : null;
    if (this.person) heads.addChild(this.person);
    this.prevX = snake.x;
    this.prevY = snake.y;
  }

  /** À appeler avant chaque pas de simulation : la tête est interpolée entre deux pas. */
  savePrev(): void {
    this.prevX = this.snake.x;
    this.prevY = this.snake.y;
  }

  headPos(alpha: number): { x: number; y: number } {
    return lerpPoint({ x: this.prevX, y: this.prevY }, this.snake, alpha);
  }

  draw(alpha: number, view: Bounds): void {
    const s = this.snake;
    const shown = this.isVisible(view);
    (this.skinned ?? this.body).visible = shown;
    this.head.visible = shown;
    const named = shown && this.showName;
    if (named && !this.label) {
      this.label = new BitmapText({ text: this.snake.name, style: LABEL_STYLE });
      this.label.anchor.set(0.5, 1);
      this.heads.addChildAt(this.label, this.heads.getChildIndex(this.head) + 1);
    }
    if (this.label) this.label.visible = named;
    if (this.person) this.person.visible = named;
    if (!shown) return;
    // Potion bleue : serpent translucide, qui clignote pendant la dernière seconde.
    const inv = s.effects.find((e) => e.id === BONUS.POTION_BLEUE);
    const a = !inv ? 1 : inv.remaining < 40 && Math.floor(inv.remaining / 4) % 2 === 0 ? 0.25 : 0.55;
    (this.skinned ?? this.body).alpha = a;
    this.head.alpha = a;
    const h = this.headPos(alpha);
    this.drawAura(h);
    const k = s.headWidth / HEAD_REF_WIDTH;
    this.head.position.set(h.x, h.y);
    this.head.rotation = s.ang;
    this.head.scale.set(this.skin ? k / this.skin.res : k);
    this.label?.position.set(h.x, h.y - s.headWidth - 6);
    if (this.label) this.person?.position.set(h.x - this.label.width / 2 - 8, h.y - s.headWidth - 6 - 7);
    // Le corps est tracé à l'état du dernier pas : on le décale comme la tête, pour que tout le
    // serpent soit interpolé d'un bloc (sinon la tête tremble devant le cou).
    (this.skinned ?? this.body).position.set(h.x - s.x, h.y - s.y);
    if (this.skinned) {
      const skinnable = { color: s.color, alphaVal: 1, colorQpos: -1, segments: (c: boolean) => s.segments(c) };
      this.skinned.draw(skinnable, true, performance.now() / 100);
    } else {
      this.body.clear();
      strokeSegments(this.body, s.segments(true), s.borderColor, true);
    }
  }

  /** Halo violet (inverseur) ou vert (mélasse) de la zone d'effet, anneau doré du double points. */
  private drawAura(h: { x: number; y: number }): void {
    const g = this.aura;
    g.clear();
    const fx = this.snake.effects;
    const zone = fx.find((e) => e.id === BONUS.INVERSEUR) ?? fx.find((e) => e.id === BONUS.MELASSE);
    if (zone) {
      const color = zone.id === BONUS.INVERSEUR ? 0x9b59ff : 0x35c04a;
      // Dernière seconde : le halo clignote, signe qu'il va s'éteindre.
      const fading = zone.remaining < 40 && Math.floor(zone.remaining / 4) % 2 === 0;
      const a = fading ? 0.5 : 1;
      g.circle(h.x, h.y, AURA_RADIUS).fill({ color, alpha: 0.12 * a }).stroke({ width: 3, color, alpha: 0.55 * a });
    }
    if (fx.some((e) => e.id === BONUS.DOUBLE)) {
      g.circle(h.x, h.y, this.snake.headWidth + 9).stroke({ width: 3, color: 0xffc21a, alpha: 0.9 });
    }
    // Victime d'une aura : anneau de la couleur de l'effet subi autour de la tête.
    const hit = fx.find((e) => e.id === DEBUFF.INVERSE) ?? fx.find((e) => e.id === DEBUFF.LENT);
    if (hit) {
      const color = hit.id === DEBUFF.INVERSE ? 0x9b59ff : 0x35c04a;
      g.circle(h.x, h.y, this.snake.headWidth + 6).stroke({ width: 3, color, alpha: 0.9 });
    }
  }

  /** Tête ou un point du corps dans la zone visible (un point de trajectoire sur 10). */
  private isVisible(view: Bounds): boolean {
    const s = this.snake;
    if (inside(s, view)) return true;
    const q = s.queue;
    const end = Math.max(0, q.length - 1 - s.len * 5);
    for (let i = q.length - 1; i >= end; i -= 10) if (inside(q[i]!, view)) return true;
    return false;
  }

  destroy(): void {
    this.aura.destroy();
    this.body.destroy();
    this.skinned?.destroy({ children: true });
    this.head.destroy();
    this.label?.destroy();
    this.person?.destroy();
  }
}

/**
 * Sprites qui suivent une liste d'objets de l'arène (fruits, bonus, bombes) : créés quand
 * l'objet passe à l'écran, avec l'animation « apparait » du clip d'origine (`appear`, images
 * Flash de 1/40 s, rebond compris), détruits quand il disparaît. `texture` : dessin à changer en
 * cours de route (liquide des potions), selon l'âge du sprite en images Flash.
 */
export class SpriteLayer<T extends { uid: number; x: number; y: number }> {
  readonly container = new Container();
  private readonly sprites = new Map<number, { sp: Sprite; age: number }>();

  constructor(
    private readonly make: (item: T) => Sprite,
    private readonly scaleOf: (item: T) => number,
    private readonly appear: readonly number[] = APPEAR_FRUIT,
    private readonly texture?: (item: T, age: number) => Texture | null,
  ) {}

  /**
   * `place` : position d'affichage, si elle diffère de la position réelle (tremblement, saut).
   * `frames` : images Flash écoulées depuis l'appel précédent (`clock.frames`).
   */
  sync(items: Iterable<T>, view: Bounds, place?: (item: T) => { x: number; y: number }, frames = 1): void {
    const seen = new Set<number>();
    for (const it of items) {
      seen.add(it.uid);
      const shown = inside(it, view);
      let v = this.sprites.get(it.uid);
      if (!v) {
        if (!shown) continue;
        v = { sp: this.make(it), age: -frames };
        this.container.addChild(v.sp);
        this.sprites.set(it.uid, v);
      }
      v.age += frames;
      const sp = v.sp;
      sp.visible = shown;
      if (place) {
        const p = place(it);
        sp.position.set(p.x, p.y);
      } else sp.position.set(it.x, it.y);
      sp.scale.set(this.scaleOf(it) * timelineScale(this.appear, v.age));
      const tex = this.texture?.(it, v.age);
      if (tex && sp.texture !== tex) sp.texture = tex;
    }
    for (const [uid, v] of this.sprites) {
      if (!seen.has(uid)) {
        v.sp.destroy();
        this.sprites.delete(uid);
      }
    }
  }
}

/**
 * Bombes noires (ajout Frutiback) : zone de danger au sol traversée d'ondes de plus en plus
 * rapprochées, bombe qui bat comme un cœur de plus en plus vite, gros chrono « 3, 2, 1 » visible
 * de tous, puis souffle de l'explosion (`boom`). `sync` renvoie les bombes visibles dont la
 * seconde affichée vient de changer (pour le bip).
 */
export class BlackBombLayer {
  readonly container = new Container();
  private readonly views = new Map<
    number,
    { root: Container; zone: Graphics; waves: Graphics; bomb: Sprite; count: Text; second: number; phase: number }
  >();
  /** Souffles en cours : anneau qui s'élargit et disque de feu qui s'éteint. */
  private readonly booms: { g: Graphics; x: number; y: number; t: number }[] = [];

  constructor(
    private readonly lib: Library,
    private readonly radius: number,
  ) {}

  sync(bombs: readonly ArenaBomb[], view: Bounds, ticksPerSecond: number, tmod: number): ArenaBomb[] {
    const ticked: ArenaBomb[] = [];
    const seen = new Set<number>();
    const r = this.radius;
    for (const b of bombs) {
      if (!b.black) continue;
      seen.add(b.uid);
      let v = this.views.get(b.uid);
      if (!v) {
        const root = new Container();
        const zone = new Graphics()
          .circle(0, 0, r)
          .fill({ color: 0xff2a1a, alpha: 0.12 })
          .stroke({ width: 4, color: 0xff2a1a, alpha: 0.8 });
        const waves = new Graphics();
        const bomb = this.lib.sprite('bonus_type', BONUS.BOMBE);
        const count = new Text({
          text: '',
          style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 46, fill: 0xffffff, stroke: { color: 0xa00000, width: 7 } },
        });
        count.anchor.set(0.5, 1);
        count.y = -40;
        root.addChild(zone, waves, bomb, count);
        root.position.set(b.x, b.y);
        root.scale.set(0);
        this.container.addChild(root);
        v = { root, zone, waves, bomb, count, second: -1, phase: 0 };
        this.views.set(b.uid, v);
      }
      const second = Math.ceil(b.remaining / ticksPerSecond);
      const m = r + 40;
      v.root.visible = inside(b, { left: view.left - m, right: view.right + m, top: view.top - m, bottom: view.bottom + m });
      if (second !== v.second) {
        if (v.second !== -1 && v.root.visible) ticked.push(b);
        v.second = second;
        v.count.text = String(second);
        v.count.scale.set(1.7);
      }
      // Apparition : la zone se déploie d'un coup, avec un léger rebond.
      if (v.root.scale.x < 1) v.root.scale.set(Math.min(1, v.root.scale.x + 0.12 * tmod));
      // Battements de plus en plus rapides : de 1,5 à 6 par seconde à l'approche de l'explosion.
      const left = Math.max(0, b.remaining / ticksPerSecond);
      const rate = 1.5 + (3 - Math.min(3, left)) * 1.5;
      v.phase += (rate / 40) * tmod;
      const beat = Math.pow(Math.max(0, Math.sin(v.phase * Math.PI * 2)), 3);
      v.bomb.scale.set(1.4 + 0.45 * beat);
      v.bomb.tint = beat > 0.5 ? 0xff6050 : 0xffffff;
      v.count.scale.set(Math.max(1, v.count.scale.x - 0.035 * tmod));
      v.zone.alpha = 0.55 + 0.45 * beat;
      // Ondes : trois anneaux qui partent du centre et s'effacent au bord de la zone.
      v.waves.clear();
      for (let i = 0; i < 3; i++) {
        const p = (v.phase / 2 + i / 3) % 1;
        v.waves.circle(0, 0, r * p).stroke({ width: 3, color: 0xff3020, alpha: 0.5 * (1 - p) });
      }
    }
    for (const [uid, v] of this.views) {
      if (!seen.has(uid)) {
        v.root.destroy({ children: true });
        this.views.delete(uid);
      }
    }
    this.updateBooms(tmod);
    return ticked;
  }

  /** Souffle d'une bombe noire qui explose en (x, y). */
  boom(x: number, y: number): void {
    const g = new Graphics();
    g.position.set(x, y);
    this.container.addChild(g);
    this.booms.push({ g, x, y, t: 0 });
  }

  private updateBooms(tmod: number): void {
    const r = this.radius;
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i]!;
      b.t += tmod;
      const p = Math.min(1, b.t / 28);
      const g = b.g.clear();
      g.circle(0, 0, r * (0.3 + 0.8 * p)).fill({ color: 0xffb030, alpha: 0.55 * (1 - p) });
      g.circle(0, 0, r * (0.2 + 1.1 * p)).stroke({ width: 10 * (1 - p) + 2, color: 0xffffff, alpha: 0.9 * (1 - p) });
      if (p >= 1) {
        g.destroy();
        this.booms.splice(i, 1);
      }
    }
  }
}
