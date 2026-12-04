import { random } from '@frutiback/mt-engine';
import { Container, Sprite, type Texture } from 'pixi.js';
import type { Library } from './assets';
import { COLOR_FRUIT_OMBRE } from './const';
import { fruitImageIndex, fruitPoints } from './rules';
import type { Bounds } from './snake';

type Box = { x: number; y: number; w: number; h: number };

/**
 * Timelines des clips `snake3_fruit` (symbole 451) et `snake3_bonus` (450) de snake3.swf :
 * échelle du dessin `f`, image par image (40 images/s). « apparait » : images 1 à 10, avec un
 * rebond (×1,2 pour un fruit, ×1,5 pour un bonus), puis `stop()`. « disparait » : images 15 à 23,
 * le dessin rétrécit sans s'effacer, puis le clip est retiré.
 */
export const APPEAR_FRUIT = [0.1, 0.436, 0.711, 0.925, 1.078, 1.169, 1.2, 1.178, 1.089, 1];
export const APPEAR_BONUS = [0.1, 0.528, 0.878, 1.15, 1.344, 1.461, 1.5, 1.444, 1.278, 1];
export const DISAPPEAR = [1, 0.986, 0.944, 0.873, 0.775, 0.648, 0.494, 0.311, 0.1];

/**
 * Liquide des potions (clip de 15 images, symbole 410 du SWF) : images 1 à 5, 6 à 10, 11 à 14
 * puis 15, en boucle. Atlas de chaque état (le premier est `bonus_type` lui-même).
 */
export const POTION_LIQUID: readonly { until: number; atlas: 'bonus_type' | 'bonus_liquid1' | 'bonus_liquid2' | 'bonus_liquid3' }[] = [
  { until: 5, atlas: 'bonus_type' },
  { until: 10, atlas: 'bonus_liquid1' },
  { until: 14, atlas: 'bonus_liquid2' },
  { until: 15, atlas: 'bonus_liquid3' },
];
/** Bonus dont le dessin contient le liquide animé (images de `bonus_type`). */
export const POTION_IDS: readonly number[] = [6, 9, 15, 20, 25, 37];

/** Atlas du liquide à l'image `t` (images Flash depuis le début de l'animation). */
export function liquidAtlas(t: number): (typeof POTION_LIQUID)[number]['atlas'] {
  const f = ((Math.floor(t) % 15) + 15) % 15;
  return POTION_LIQUID.find((s) => f < s.until)!.atlas;
}

/** Échelle à l'image `t` (0 = première image) d'une timeline, interpolée entre deux images. */
export function timelineScale(table: readonly number[], t: number): number {
  if (t <= 0) return table[0]!;
  const last = table.length - 1;
  if (t >= last) return table[last]!;
  const i = Math.floor(t);
  return table[i]! + (table[i + 1]! - table[i]!) * (t - i);
}

/**
 * Port de snake3/Moveable.as : objet posé sur le terrain qui peut sauter (jump_near)
 * ou tomber du ciel (fall). Pendant le mouvement, une ombre verte reste au sol
 * et l'objet grossit avec l'altitude `z`.
 */
export class Moveable {
  readonly view = new Container();
  protected readonly sprite: Sprite;
  private shade: Sprite | null = null;
  x = 0;
  y = 0;
  z = 0;
  /** Échelle de base (la canne fait tomber un fruit ×3). */
  scale = 1;
  moving = false;
  protected box: Box;
  private t = 0;
  private speed = 0;
  private xStart = 0;
  private yStart = 0;
  private zStart = 0;
  private xDest = 0;
  private yDest = 0;
  private coefA = 0;
  private coefB = 0;
  private vanishT = -1;
  /** Image courante de l'animation d'apparition (-1 : terminée ou sans animation). */
  private appearT = -1;
  private appearTable: readonly number[] = APPEAR_FRUIT;
  /** Échelle du dessin donnée par la timeline du clip (le `f` d'origine). */
  private clipScale = 1;

  constructor(
    protected readonly lib: Library,
    protected readonly atlas: 'fruit_type' | 'bonus_type',
    frame: number,
    private readonly shadeLayer: Container,
    /** Dessin hors atlas (bonus ajoutés par Frutiback). */
    custom?: { texture: Texture; box: Box },
  ) {
    if (custom) {
      this.sprite = new Sprite(custom.texture);
      this.sprite.anchor.set(0.5);
      this.box = custom.box;
    } else {
      this.sprite = lib.sprite(atlas, frame);
      this.box = lib.box(atlas, frame);
    }
    this.view.addChild(this.sprite);
  }

  /** Boîte du dessin, en coordonnées du jeu (hitTest de Flash sur le clip). */
  bounds(): Bounds {
    const k = this.view.scale.x * this.clipScale;
    const left = this.view.x + this.box.x * k;
    const top = this.view.y + this.box.y * k;
    return { left, top, right: left + this.box.w * k, bottom: top + this.box.h * k };
  }

  /** Échelle apparente du dessin : saut (`view`) × timeline du clip (apparition, disparition). */
  get drawScale(): number {
    return this.view.scale.x * this.clipScale;
  }

  /** Texture affichée (copiée par le mode nuit pour l'effet fluorescent). */
  get texture(): Texture {
    return this.sprite.texture;
  }

  get width(): number {
    return this.box.w;
  }

  get height(): number {
    return this.box.h;
  }

  setPos(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.z = 0;
    this.moving = false;
    if (this.shade) this.shade.visible = false;
    this.sync();
  }

  /** Place l'objet pour que son dessin soit centré sur (x, y) (Level.generate_pos). */
  centerOn(x: number, y: number): void {
    this.setPos(x - this.box.x - this.box.w / 2, y - this.box.y - this.box.h / 2);
  }

  /** Joue l'animation « apparait » du clip d'origine. */
  appear(table: readonly number[]): void {
    this.appearTable = table;
    this.appearT = 0;
    this.setClipScale(table[0]!);
  }

  /** Avance l'animation d'apparition de `frames` images Flash. */
  animate(frames: number): void {
    if (this.appearT < 0) return;
    this.appearT += frames;
    const last = this.appearTable.length - 1;
    this.setClipScale(timelineScale(this.appearTable, this.appearT));
    if (this.appearT >= last) this.appearT = -1;
  }

  private setClipScale(k: number): void {
    this.clipScale = k;
    this.sprite.scale.set(k);
  }

  protected sync(): void {
    this.view.position.set(this.x, this.y - this.z);
    this.view.scale.set(((100 + this.z) / 100) * this.scale);
  }

  move(tmod: number): void {
    if (!this.moving) return;
    this.t += tmod * this.speed;
    if (this.t >= 1) {
      this.x = this.xDest;
      this.y = this.yDest;
      this.z = 0;
      if (this.shade) this.shade.visible = false;
      this.moving = false;
    } else {
      this.x = this.xStart + (this.xDest - this.xStart) * this.t;
      this.y = this.yStart + (this.yDest - this.yStart) * this.t;
      this.z = this.coefA * this.t * this.t + this.coefB * this.t + this.zStart;
    }
    if (this.z !== 0 && this.shade) {
      this.shade.position.set(this.x + this.z / 4, this.y + this.z / 3);
      this.shade.scale.set(((100 - this.z / 2) / 100) * this.scale);
    }
    this.sync();
  }

  private addShade(): void {
    if (!this.shade) {
      this.shade = new Sprite(this.sprite.texture);
      this.shade.anchor.set(0.5);
      this.shade.tint = COLOR_FRUIT_OMBRE;
      this.shadeLayer.addChild(this.shade);
    }
    this.shade.visible = true;
    this.shade.position.set(this.x, this.y);
  }

  /** Moveable.jump_near : saut parabolique vers un point au hasard à `ray` px. */
  jumpNear(ray: number, zmax: number, speed: number, bounds: Bounds): void {
    this.speed = speed;
    this.xStart = this.x;
    this.yStart = this.y;
    this.zStart = this.z;
    this.t = 0;
    this.coefB = zmax * 4 - this.z;
    this.coefA = -this.coefB - this.z;
    const dw = this.box.w / 2;
    const dh = this.box.h / 2;
    // L'original relançait le tirage jusqu'à tomber dans le terrain ; on borne les essais.
    for (let tries = 0; tries < 50; tries++) {
      const ang = random(360) / (Math.PI * 2);
      this.xDest = this.x + Math.cos(ang) * ray;
      this.yDest = this.y + Math.sin(ang) * ray;
      const cx = this.xDest + this.box.x + dw;
      const cy = this.yDest + this.box.y + dh;
      if (cx - dw >= bounds.left && cx + dw <= bounds.right && cy - dh >= bounds.top && cy + dh <= bounds.bottom) break;
      this.xDest = this.x;
      this.yDest = this.y;
    }
    this.addShade();
    this.moving = true;
  }

  /** Moveable.fall : chute verticale depuis l'altitude courante. */
  fall(speed: number): void {
    this.speed = speed;
    this.xStart = this.xDest = this.x;
    this.yStart = this.yDest = this.y;
    this.zStart = this.z;
    this.t = 0;
    this.coefA = 5;
    this.coefB = -this.z - this.coefA;
    this.addShade();
    this.moving = true;
    this.sync();
  }

  /**
   * Animation « disparait » (images 15 à 23 du clip) : le dessin rétrécit, sans s'effacer.
   * `frames` : images Flash écoulées. Renvoie true une fois terminée.
   */
  vanish(frames: number): boolean {
    if (this.vanishT < 0) {
      this.vanishT = 0;
      this.appearT = -1;
    } else this.vanishT += frames;
    this.setClipScale(timelineScale(DISAPPEAR, this.vanishT));
    return this.vanishT >= DISAPPEAR.length - 1;
  }

  destroy(): void {
    this.shade?.destroy();
    this.view.destroy({ children: true });
  }
}

/** Port de snake3/Fruit.as. */
export class Fruit extends Moveable {
  state: 'alive' | 'vanishing' | 'dead' = 'alive';
  /** Fruit.on_eat : false pour les fruits créés par un bonus (ne font pas grandir). */
  grows = true;
  /** Canne : le fruit géant vaut 10 fois plus. */
  pointsMul = 1;
  /** Mode nuit : fruit lumineux, visible dans le noir, qui agrandit la lumière quand on le mange. */
  luminous = false;

  constructor(
    public id: number,
    lib: Library,
    public time: number,
    shadeLayer: Container,
  ) {
    super(lib, 'fruit_type', fruitImageIndex(id), shadeLayer);
  }

  setId(id: number): void {
    this.id = id;
    const frame = fruitImageIndex(id);
    this.sprite.texture = this.lib.texture('fruit_type', frame);
    this.box = this.lib.box('fruit_type', frame);
  }

  points(): number {
    return fruitPoints(this.id) * this.pointsMul;
  }

  /** Fruit.move : le temps de vie ne s'écoule que posé au sol. */
  tick(tmod: number): boolean {
    this.move(tmod);
    if (this.moving) return true;
    this.time -= tmod;
    return this.time > 0;
  }

  /** Fruit.eat : on ne peut manger un fruit qu'au sol. */
  edible(): boolean {
    return this.state === 'alive' && this.z === 0;
  }
}

/**
 * Port de snake3/Bonus.as : bonus posé sur le terrain (id 1..37 = frame de bonus_type).
 * Ids 38 et suivants : bonus ajoutés par Frutiback (mode nuit), avec leur propre dessin.
 */
export class Bonus extends Moveable {
  vanishing = false;
  /** Images Flash écoulées pour l'animation du liquide (potions). */
  private liquidT = 0;
  private liquidAtlas: (typeof POTION_LIQUID)[number]['atlas'] = 'bonus_type';

  constructor(
    readonly id: number,
    lib: Library,
    public time: number,
    shadeLayer: Container,
    custom?: { texture: Texture; box: Box },
  ) {
    super(lib, 'bonus_type', Math.min(id, 37), shadeLayer, custom);
  }

  get rotation(): number {
    return this.sprite.rotation;
  }

  set rotation(r: number) {
    this.sprite.rotation = r;
  }

  /** Apparition, puis liquide des potions qui ondule (15 images en boucle, comme le SWF). */
  override animate(frames: number): void {
    super.animate(frames);
    if (!POTION_IDS.includes(this.id) || !this.lib.has('bonus_liquid1')) return;
    this.liquidT += frames;
    const atlas = liquidAtlas(this.liquidT);
    if (atlas === this.liquidAtlas) return;
    this.liquidAtlas = atlas;
    this.sprite.texture = this.lib.texture(atlas, this.id);
  }
}
