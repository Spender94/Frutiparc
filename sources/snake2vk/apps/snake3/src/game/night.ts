import { AlphaFilter, BlurFilter, ColorMatrixFilter, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { Fruit } from './entities';
import { isRotten } from './rules';
import { type Bounds, type Snake, SNAKE_STEP } from './snake';

// ---------------------------------------------------------------- réglages

/** Rayon (px) de la lumière de base autour de la tête, et part du rayon qui reste pleinement éclairée. */
export const LIGHT_RADIUS = 65;
const LIGHT_CORE = 0.25;
/** Opacité de la nuit hors de la lumière, et au cœur de la lumière (lueur faible, jamais plein jour). */
export const DARKNESS = 0.95;
/** Couleur de la nuit. */
export const NIGHT_COLOR = 0x060a1c;
const DARKNESS_CENTER = 0.3;
/** Ce qu'une lumière « gomme » de la nuit au maximum (pour retomber à DARKNESS_CENTER). */
const ERASE = 1 - DARKNESS_CENTER / DARKNESS;
/**
 * Part de la fluorescence des fruits ordinaires qui traverse la nuit (0 = invisible).
 * Le minimum vaut pour les fruits communs, le maximum pour les plus rares.
 */
const FLUO_MIN = 0.08;
const FLUO_MAX = 0.2;
/** Un fruit sur N est lumineux (mode nuit uniquement). */
export const LUMINOUS_CHANCE = 20;
/** Fruit lumineux mangé : la lumière grandit de LIGHT_STEP, jusqu'à LIGHT_MAX, pendant LIGHT_TIME s. */
const LIGHT_STEP = 0.75;
const LIGHT_MAX = 3.2;
const LIGHT_TIME = 15;

/**
 * Bonus « os phosphorescent » : pendant PHOSPHOR_TIME s, tout le corps luit. Des lueurs très
 * douces, larges et rapprochées (tous les PHOSPHOR_SPACING px) se fondent en une seule lumière
 * continue le long du corps : plus le serpent est long, plus il éclaire le terrain.
 */
export const PHOSPHOR_TIME = 25;
const PHOSPHOR_SPACING = 8;
const PHOSPHOR_RADIUS = 95;
/** Part de la nuit gommée par chaque lueur (elles se cumulent en se chevauchant). */
const PHOSPHOR_ERASE = 0.11;
const PHOSPHOR_TINT = 0.022;
const PHOSPHOR_COLOR = 0x1ad4ff;
/** Coup de tonnerre : durée (s) du vacillement de la lumière. */
const FLICKER_TIME = 1.4;

/** Mélange de deux couleurs 0xRRGGBB (k = 0 : a, k = 1 : b). */
function mixColor(a: number, b: number, k: number): number {
  const ch = (sh: number) => Math.round(((a >> sh) & 255) + (((b >> sh) & 255) - ((a >> sh) & 255)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

// ---------------------------------------------------------------- textures

/** Disque blanc : opaque jusqu'à `core` du rayon, puis fondu jusqu'au bord. */
function radialTexture(core: number): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(core, 'rgba(255,255,255,1)');
  g.addColorStop(core + (1 - core) * 0.45, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return Texture.from(c);
}

/** Réserve de sprites réutilisés d'une image à l'autre (évite d'en créer à chaque frame). */
class SpritePool {
  private readonly sprites: Sprite[] = [];
  private used = 0;

  constructor(
    private readonly parent: Container,
    private readonly blend: 'erase' | 'add',
  ) {}

  begin(): void {
    this.used = 0;
  }

  /** Place une lumière : `w`/`h` en px, centrée sauf si `anchorX` est précisé (cône). */
  draw(tex: Texture, x: number, y: number, w: number, h: number, alpha: number, rotation = 0, tint = 0xffffff, anchorX = 0.5): void {
    let s = this.sprites[this.used];
    if (!s) {
      s = new Sprite();
      s.blendMode = this.blend;
      this.parent.addChild(s);
      this.sprites.push(s);
    }
    this.used++;
    s.visible = true;
    s.texture = tex;
    s.anchor.set(anchorX, 0.5);
    s.position.set(x, y);
    s.width = w;
    s.height = h;
    s.rotation = rotation;
    s.alpha = alpha;
    s.tint = tint;
  }

  end(): void {
    for (let i = this.used; i < this.sprites.length; i++) this.sprites[i]!.visible = false;
  }
}

/** Objet posé au sol qui luit de lui-même dans le noir (os phosphorescent). */
export interface Beacon {
  readonly texture: Texture;
  readonly view: Container;
  readonly drawScale: number;
}

interface Fluo {
  /** Copie du fruit, couleurs poussées façon fluo, dessinée par-dessus la nuit. */
  body: Sprite;
  /** Même copie, floutée et en mode additif : le halo coloré autour du fruit. */
  glow: Sprite;
}

/**
 * Mode nuit (ajout Frutiback, absent de l'original) : seule une faible lumière émise par le
 * serpent éclaire le terrain. La nuit est une couche sombre dans laquelle on « gomme » des
 * formes de lumière (mode de fusion erase), colorées par une couche additive. Les fruits
 * sont fluorescents mais la nuit passe par-dessus ; les fruits lumineux brillent en doré
 * et agrandissent la lumière quand on les mange.
 */
export class NightMode {
  readonly container = new Container();
  private readonly darkLayer = new Container();
  private readonly tintLayer = new Container();
  private readonly glowLayer = new Container();
  private readonly fluoLayer = new Container();
  private readonly erase: SpritePool;
  private readonly tint: SpritePool;
  private readonly fluos = new Map<Fruit, Fluo>();
  private readonly beacons = new Map<Beacon, Fluo>();
  private readonly radial = radialTexture(LIGHT_CORE);
  private readonly soft = radialTexture(0.05);
  private t = 0;
  private seconds = 0;
  /** Taille courante de la lumière (1 = normale) et taille visée. */
  private light = 1;
  private lightTarget = 1;
  private lightTime = 0;
  /** Bonus os phosphorescent : 0 = éteint, 1 = corps entièrement lumineux (avec fondu). */
  private phosphorWanted = false;
  private phosphor = 0;
  /** Vacillement après un coup de tonnerre : temps restant (s) et intensité courante (1 = normale). */
  private flickerTime = 0;
  private flick = 1;
  /** Couleur de la lanterne (le skin peut la changer : citrouille orange…). */
  lightColor = 0xff9a3c;

  constructor(field: Bounds) {
    // Nuit : un aplat sombre, rendu à part (filtre) pour que les lumières puissent le gommer.
    const dark = new Graphics().rect(field.left, field.top, field.right - field.left, field.bottom - field.top).fill({ color: NIGHT_COLOR, alpha: DARKNESS });
    this.darkLayer.addChild(dark);
    this.darkLayer.filters = [new AlphaFilter({ alpha: 1 })];
    this.erase = new SpritePool(this.darkLayer, 'erase');
    this.tint = new SpritePool(this.tintLayer, 'add');

    // Halo des fruits : copies floutées, additionnées à la nuit.
    this.glowLayer.blendMode = 'add';
    this.glowLayer.filters = [new BlurFilter({ strength: 10, quality: 3 })];

    // Fruits : saturation et luminosité poussées pour l'aspect fluo.
    const fluo = new ColorMatrixFilter();
    fluo.saturate(0.9, false);
    fluo.brightness(1.35, true);
    this.fluoLayer.filters = [fluo];

    // La nuit ne recouvre que le terrain : bandeau du haut et frutibarre restent lisibles.
    const mask = new Graphics()
      .roundRect(field.left, field.top, field.right - field.left, field.bottom - field.top, 10)
      .fill(0xffffff);
    this.container.addChild(this.darkLayer, this.tintLayer, this.glowLayer, this.fluoLayer, mask);
    this.container.mask = mask;
  }

  set visible(v: boolean) {
    this.container.visible = v;
  }

  get visible(): boolean {
    return this.container.visible;
  }

  /** Fruit lumineux mangé : la lumière grandit (cumulable jusqu'au plafond). */
  brighten(): void {
    this.lightTarget = Math.min(LIGHT_MAX, Math.max(this.lightTarget, this.light) + LIGHT_STEP);
    this.lightTime = LIGHT_TIME;
  }

  /** Coup de tonnerre : la lumière vacille (baisses brusques, presque éteinte par instants). */
  flicker(): void {
    this.flickerTime = FLICKER_TIME;
  }

  /** Bonus os phosphorescent : tout le corps du serpent luit en cyan. */
  setPhosphor(on: boolean): void {
    this.phosphorWanted = on;
  }

  get phosphorOn(): boolean {
    return this.phosphorWanted;
  }

  /** Niveau courant de l'os phosphorescent, fondu compris (0..1). */
  get phosphorLevel(): number {
    return this.phosphor > 0.01 ? this.phosphor : 0;
  }

  /** `beacons` : bonus qui luisent eux-mêmes dans le noir (os phosphorescent). */
  update(snake: Snake, fruits: readonly Fruit[], tmod: number, deltaT: number, beacons: readonly Beacon[] = []): void {
    this.t += 0.08 * tmod;
    this.seconds += deltaT;

    // La lumière s'agrandit vite, puis se rétracte doucement une fois l'effet écoulé.
    if (this.lightTime > 0) {
      this.lightTime -= deltaT;
      if (this.lightTime <= 0) this.lightTarget = 1;
    }
    const speed = this.lightTarget > this.light ? 0.08 : 0.01;
    this.light += (this.lightTarget - this.light) * Math.min(1, speed * tmod);
    this.phosphor += ((this.phosphorWanted ? 1 : 0) - this.phosphor) * Math.min(1, 0.06 * tmod);
    if (this.flickerTime > 0) {
      this.flickerTime = Math.max(0, this.flickerTime - deltaT);
      const r = Math.random();
      const target = r < 0.2 ? 0.08 : r < 0.45 ? 0.45 : 0.75 + Math.random() * 0.25;
      this.flick += (target - this.flick) * Math.min(1, 0.6 * tmod);
    } else {
      this.flick += (1 - this.flick) * Math.min(1, 0.15 * tmod);
    }

    this.drawLight(snake);
    this.updateFluos(fruits);
    this.updateBeacons(beacons);
  }

  /** Lanterne (chaude, vacillante) autour de la tête, et lueur de l'os phosphorescent. */
  private drawLight(snake: Snake): void {
    const { x, y } = snake;
    const t = this.t;
    // Vacillement (tonnerre) : la lumière baisse et se resserre un peu.
    const fl = this.flick;
    const R = LIGHT_RADIUS * this.light * (0.8 + 0.2 * fl);
    const e = this.erase;
    const c = this.tint;
    e.begin();
    c.begin();

    // Lanterne : flamme irrégulière, plus agitée quand l'effet d'un fruit lumineux s'achève.
    const ending = this.lightTime > 0 && this.lightTime < 3 ? 0.05 : 0;
    const f = 1 + Math.sin(t * 3.7) * (0.05 + ending) + Math.sin(t * 9.3) * 0.035 + Math.sin(t * 17.1) * 0.02;
    const d = 2 * R * 1.05 * f;
    // Os phosphorescent : la lueur de la tête prend la couleur du corps (cyan, plus douce).
    const ph = this.phosphor;
    e.draw(this.radial, x, y, d, d, ERASE * (0.92 + 0.08 * Math.sin(t * 11)) * fl * (1 - 0.3 * ph));
    c.draw(this.soft, x, y, d * 1.15, d * 1.15, (0.22 + 0.1 * ph) * fl, 0, mixColor(this.lightColor, PHOSPHOR_COLOR, ph));

    if (this.phosphor > 0.01) this.drawPhosphor(snake);

    e.end();
    c.end();
  }

  /** Os phosphorescent : une lumière continue et douce sur tout le corps, qui respire lentement. */
  private drawPhosphor(snake: Snake): void {
    const q = snake.queue;
    const k = this.phosphor * this.flick * (0.93 + 0.07 * Math.sin(this.t * 1.2));
    const d = 2 * PHOSPHOR_RADIUS * (0.6 + 0.4 * snake.scale);
    // La file garde une réserve de points derrière la queue : le corps, ce sont les len × STEP derniers.
    const tail = Math.max(0, q.length - snake.len * SNAKE_STEP);
    let last = q[q.length - 1]!;
    let dist = PHOSPHOR_SPACING;
    for (let i = q.length - 1; i >= tail; i--) {
      const p = q[i]!;
      dist += Math.hypot(p.x - last.x, p.y - last.y);
      last = p;
      if (dist < PHOSPHOR_SPACING) continue;
      dist = 0;
      this.erase.draw(this.soft, p.x, p.y, d, d, PHOSPHOR_ERASE * k);
      this.tint.draw(this.soft, p.x, p.y, d * 0.8, d * 0.8, PHOSPHOR_TINT * k, 0, PHOSPHOR_COLOR);
    }
  }

  private updateFluos(fruits: readonly Fruit[]): void {
    const alive = new Set(fruits);
    for (const [f, fl] of this.fluos) {
      if (!alive.has(f) || f.state === 'dead') {
        fl.body.destroy();
        fl.glow.destroy();
        this.fluos.delete(f);
      }
    }
    for (const f of fruits) {
      if (f.state === 'dead') continue;
      let fl = this.fluos.get(f);
      if (!fl) {
        const body = new Sprite(f.texture);
        const glow = new Sprite(f.texture);
        for (const sp of [body, glow]) sp.anchor.set(0.5);
        // Fruits lumineux : halo doré ; fruits pourris : vert acide.
        if (f.luminous) glow.tint = 0xffd34d;
        else if (isRotten(f.id)) body.tint = glow.tint = 0x9dff3a;
        this.fluoLayer.addChild(body);
        this.glowLayer.addChild(glow);
        fl = { body, glow };
        this.fluos.set(f, fl);
      }
      // La copie suit le fruit (position, saut, disparition) et pulse doucement.
      const v = f.view;
      fl.body.texture = fl.glow.texture = f.texture;
      fl.body.position.copyFrom(v.position);
      fl.glow.position.copyFrom(v.position);
      fl.body.scale.set(f.drawScale);
      if (f.luminous) {
        // Bien visible de loin, avec une pulsation lente qui attire l'œil.
        const pulse = 0.75 + Math.sin(this.t * 2.2 + f.id) * 0.25;
        fl.glow.scale.set(f.drawScale * (1.4 + pulse * 0.25));
        fl.body.alpha = v.alpha * 0.9;
        fl.glow.alpha = v.alpha * pulse * 0.6;
      } else {
        const rarity = isRotten(f.id) ? 0.5 : Math.min(1, f.id / 300);
        const through = FLUO_MIN + (FLUO_MAX - FLUO_MIN) * rarity;
        const pulse = 0.88 + Math.sin(this.t * 1.7 + f.id) * 0.12;
        fl.glow.scale.set(f.drawScale * (1.15 + rarity * 0.35));
        fl.body.alpha = v.alpha * through * (0.75 + 0.25 * pulse);
        fl.glow.alpha = v.alpha * through * (0.45 + rarity * 0.45) * pulse;
      }
    }
  }

  /**
   * Os phosphorescent au sol : comme un fruit lumineux, une copie de l'os traverse la nuit et
   * un halo cyan flou pulse lentement autour, sans éclairer le terrain.
   */
  private updateBeacons(beacons: readonly Beacon[]): void {
    const alive = new Set(beacons);
    for (const [b, fl] of this.beacons) {
      if (!alive.has(b)) {
        fl.body.destroy();
        fl.glow.destroy();
        this.beacons.delete(b);
      }
    }
    for (const b of beacons) {
      let fl = this.beacons.get(b);
      if (!fl) {
        const body = new Sprite(b.texture);
        const glow = new Sprite(b.texture);
        for (const sp of [body, glow]) sp.anchor.set(0.5);
        glow.tint = PHOSPHOR_COLOR;
        this.fluoLayer.addChild(body);
        this.glowLayer.addChild(glow);
        fl = { body, glow };
        this.beacons.set(b, fl);
      }
      const v = b.view;
      // Discret : on le devine dans le noir plus qu'on ne le voit.
      const pulse = 0.75 + 0.25 * Math.sin(this.t * 1.3);
      fl.body.position.copyFrom(v.position);
      fl.glow.position.copyFrom(v.position);
      fl.body.scale.set(b.drawScale);
      fl.glow.scale.set(b.drawScale * 1.1);
      fl.body.alpha = v.alpha * 0.22;
      fl.glow.alpha = v.alpha * pulse * 0.28;
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
