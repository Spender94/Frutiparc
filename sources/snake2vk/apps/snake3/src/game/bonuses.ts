import { Key, random, type UpdateList } from '@frutiback/mt-engine';
import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import type { SoundName } from './assets';
import {
  COLOR_CISEAUX,
  COLOR_SNAKE_BORDER_DEFAULT,
  COLOR_SNAKE_BORDER_INVINCIBLE,
  COLOR_SNAKE_DEFAULT,
  COLOR_SNAKE_INVINCIBLE,
  CROIX_GENSPEED,
  FLECHE_BLEUE_GENSPEED,
  FLECHE_ROUGE_GENSPEED,
  FRUIT_MAX,
  FRUITS_ROUGES,
  TIME_BOMBE,
  TIME_PIEU,
  TIME_POTIONBLEUE,
  TIME_POTIONFUCA,
  TIME_POTIONJAUNE,
  TIME_POTIONORANGE,
  TIME_POTIONROSE,
  TIME_POTIONROUGE,
  TIME_POTIONVERTE_BASE,
  TIME_POTIONVIOLETTE,
  TIME_RONDELLE,
  TIME_STEROIDS,
} from './const';
import { CHANNEL_SOUNDS, FONT, type GameContext } from './context';
import { clipFrame, type Bonus, type Fruit } from './entities';
import { PHOSPHOR_TIME } from './night';
import { boneSlotIcon } from './nightIcons';
import { Snake, type Bounds, type Point } from './snake';
import { BOMBE_IDLE, EXPLOSION, EXPLOSION_HIT, ONDE_RADIUS } from './swfClips';

/** Ce que les bonus manipulent dans la partie (champs publics de Game.as). */
export interface BonusHost {
  ctx: GameContext;
  snake: Snake;
  fruits: Fruit[];
  bounds: Bounds;
  updates: UpdateList;
  layers: { fruits: Container; bonuses: Container; langue: Container; snake: Container; slots: Container; dummies: Container };
  score: number;
  fbarre: number;
  scoreFactor: number;
  fruitTimeFactor: number;
  looseFrutibar: boolean;
  enableSnakeKeys: boolean;
  doCallOnEat: boolean;
  pieu: boolean;
  /** Game.gen_fruit_id, remplaçable (potion rouge). */
  genFruitId: () => number;
  /** Game.call_on_eat, remplaçable (pentacle). */
  callOnEat: (f: Fruit) => void;
  genFruit(): Fruit;
  genBonus(): Bonus;
  eatFruit(f: Fruit): void;
  popup(x: number, y: number, points: number): void;
  gameOver(): void;
  explode(snake: Snake, color: number): void;
  setHeadFrame(frame: number): void;
  addSlot(s: Slot): void;
  removeSlot(s: Slot): void;
  addUniqueSlot(s: Slot): void;
  removeUniqueSlot(s: Slot): void;
  /** Level.hit_fruit : retire et renvoie le premier fruit touché par la zone. */
  hitFruit(zone: Bounds): Fruit | null;
  /** Level.get_fruit : idem, seulement les fruits au sol. */
  getFruit(zone: Bounds): Fruit | null;
  pushFruit(f: Fruit): void;
  /** Mode nuit : corps phosphorescent. */
  setNightPhosphor(on: boolean): void;
  /** Vue (corps + tête) d'un serpent secondaire (potion noire). */
  createSnakeView(snake: Snake, headFrame: number): { draw(): void; colRect(): Bounds; destroy(): void };
}

// ---------------------------------------------------------------- cases du bandeau

/** Décalage des cases de gauche, pour le bouton son (ajout Frutiback). */
export const SLOT_SHIFT = 32;

/** Port de bonus/Slot.as : icône dans le bandeau du haut. */
export class Slot {
  protected readonly icon: Sprite;

  constructor(
    protected readonly game: BonusHost,
    frame: number | Texture,
  ) {
    if (typeof frame === 'number') this.icon = game.ctx.lib.sprite('slot', frame);
    else {
      this.icon = new Sprite(frame);
      this.icon.anchor.set(0.5);
    }
    game.layers.slots.addChild(this.icon);
  }

  /**
   * Slot.update_pos : 50 px d'écart, x = i × 50 + 30. Ajout Frutiback : les cases de gauche sont
   * décalées de 32 px (`SLOT_SHIFT`) pour laisser le coin haut gauche au bouton son. Les bonus
   * uniques (rangs 9,5, 8,5…) restent à leur place d'origine : décalés eux aussi, l'inverseur
   * débordait sur la barre du score.
   */
  updatePos(i: number, shift = SLOT_SHIFT): void {
    this.icon.position.set(i * 50 + 30 + shift, 30);
  }

  close(): void {
    this.icon.destroy();
  }

  activate(_flag: boolean): void {}
  /** Appelé à chaque image pour la case active (la première). */
  update(): void {}
  /** Appelé à chaque image pour toutes les cases. */
  permanent(): void {}
  /** Espace : renvoie true si la case est consommée. */
  use(): boolean {
    return false;
  }
  /** Une case « activable » passe en tête et réagit à Espace. */
  activable(): boolean {
    return false;
  }

  protected play(name: SoundName): void {
    this.game.ctx.play(name);
  }
}

/** Port de bonus/TimedSlot.as : effet limité dans le temps (secondes). */
export class TimedSlot extends Slot {
  constructor(
    game: BonusHost,
    frame: number | Texture,
    protected time: number,
  ) {
    super(game, frame);
  }

  override permanent(): void {
    this.time -= this.game.ctx.clock.deltaT;
    if (this.time < 0) {
      this.play('sound_effect_end');
      this.game.removeSlot(this);
      return;
    }
    this.effect();
  }

  protected effect(): void {}
}

// ---------------------------------------------------------------- bonus à case

/** Ciseaux (1, 2, 3) : un curseur rouge parcourt la queue ; Espace coupe à cet endroit. */
class Ciseaux extends Slot {
  private static readonly CUTS = [3, 7, 12];
  private qPos = 0;
  private qTime = 0;
  private qDelta = 1;

  constructor(
    game: BonusHost,
    private readonly level: number,
  ) {
    super(game, 1);
  }

  override update(): void {
    this.qTime += this.game.ctx.clock.deltaT / (3.5 - this.level);
    while (this.qTime > 0.1) {
      this.qPos += this.qDelta;
      this.qTime -= 0.1;
    }
    if (this.qPos <= 0) {
      this.qPos = 0;
      this.qDelta = 1;
    }
    let qMax = Math.min(Ciseaux.CUTS[this.level - 1]!, this.game.snake.len - 4) - 1;
    if (qMax < 0) {
      qMax = 0;
      this.qPos = -1;
    }
    if (this.qPos >= qMax) {
      this.qPos = qMax;
      this.qDelta = -1;
    }
    this.game.snake.setColor(this.qPos + 1, COLOR_CISEAUX);
  }

  override activate(b: boolean): void {
    if (!b) this.game.snake.setColor(0, 0);
  }

  override use(): boolean {
    this.activate(false);
    this.play('sound_ciseaux');
    this.game.snake.cut(this.qPos + 1);
    return true;
  }

  override activable(): boolean {
    return true;
  }
}

/** Langue (4) : 10 coups de langue (Espace) qui attrapent un fruit à distance (points ×2). */
class Langue extends Slot {
  private n = 10;
  private using = false;
  private tongue: Sprite | null = null;
  private delta = 0;
  private size = 0;
  private got: Fruit | null = null;
  private readonly count: Text;

  constructor(game: BonusHost) {
    super(game, 2);
    this.count = new Text({
      text: '10',
      style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 11, fill: 0x8a6d00 },
    });
    this.count.anchor.set(0.5);
    this.count.position.set(-16, -15);
    this.icon.addChild(this.count);
  }

  override update(): void {
    this.count.text = String(this.n);
    if (!this.using || !this.tongue) return;
    const tmod = this.game.ctx.clock.tmod;
    const snake = this.game.snake;
    this.delta *= Math.pow(1.05, tmod);
    this.size += this.delta * tmod;
    if (this.size > 100) {
      this.size = 100;
      this.delta = -Math.abs(this.delta);
    }
    if (this.delta < 0 && this.size < 40) {
      if (this.got) {
        this.game.scoreFactor *= 2;
        this.game.eatFruit(this.got);
        this.game.scoreFactor /= 2;
        this.got = null;
      }
      this.activate(false);
      return;
    }
    const dist = 15;
    const reach = (this.size / 100) * (this.size / 100) * 100 * 1.4;
    const ox = snake.x + Math.cos(snake.ang) * dist;
    const oy = snake.y + Math.sin(snake.ang) * dist;
    this.tongue.position.set(ox, oy);
    this.tongue.rotation = snake.ang;
    this.tongue.width = Math.max(1, reach);
    const tipX = ox + Math.cos(snake.ang) * reach;
    const tipY = oy + Math.sin(snake.ang) * reach;
    if (!this.got) {
      this.got = this.game.hitFruit({ left: tipX - 6, top: tipY - 6, right: tipX + 6, bottom: tipY + 6 });
    } else {
      this.got.centerOn(tipX, tipY);
    }
  }

  override activate(b: boolean): void {
    if (b) return;
    if (this.got) {
      this.game.pushFruit(this.got);
      this.got = null;
    }
    this.tongue?.destroy();
    this.tongue = null;
    this.using = false;
    if (this.n === 0) this.game.removeSlot(this);
  }

  override use(): boolean {
    if (!this.using) {
      this.n--;
      this.using = true;
      this.tongue = this.game.ctx.lib.sprite('langue');
      this.tongue.anchor.set(0, 0.5);
      this.game.layers.langue.addChild(this.tongue);
      this.delta = 7;
      this.size = 0;
      this.play('sound_langue');
    }
    return false;
  }

  override activable(): boolean {
    return true;
  }
}

/** Potion rouge (6) : seuls des fruits rouges apparaissent. */
class PotionRouge extends TimedSlot {
  private readonly saved: () => number;
  constructor(game: BonusHost) {
    super(game, 3, TIME_POTIONROUGE);
    this.saved = game.genFruitId;
    game.genFruitId = () => FRUITS_ROUGES[random(FRUITS_ROUGES.length)]!;
  }
  override close(): void {
    this.game.genFruitId = this.saved;
    super.close();
  }
}

/** Pilule (7) : vitesse ×2 pendant 12,5 s et 3000 points. */
class Steroids extends TimedSlot {
  constructor(game: BonusHost, x: number, y: number) {
    super(game, 4, TIME_STEROIDS);
    game.snake.speed *= 2;
    game.score += 3000;
    game.popup(x, y, 3000);
  }
  override close(): void {
    this.game.snake.speed /= 2;
    super.close();
  }
}

/** Bague (8) : le serpent tourne plus serré. */
class Bague extends Slot {
  constructor(game: BonusHost) {
    super(game, 40);
    game.snake.deltaAng *= 1.7;
  }
}

/** Potion bleue (9) : invincible (traverse son corps), clignote à la fin. */
class PotionBleue extends TimedSlot {
  private counter = 0;
  constructor(game: BonusHost) {
    super(game, 6, TIME_POTIONBLEUE);
  }
  private color(on: boolean): void {
    const s = this.game.snake;
    s.color = on ? COLOR_SNAKE_INVINCIBLE : COLOR_SNAKE_DEFAULT;
    s.borderColor = on ? COLOR_SNAKE_BORDER_INVINCIBLE : COLOR_SNAKE_BORDER_DEFAULT;
    s.redraw = true;
    this.game.setHeadFrame(on ? 2 : 1);
  }
  override close(): void {
    this.color(false);
    this.game.snake.queueCollide = true;
    super.close();
  }
  protected override effect(): void {
    this.color(!(this.time < 2 && (this.counter++ & 2) === 0));
    this.game.snake.queueCollide = false;
  }
}

/** Potion rose (10) : points ×2, fruits plus durables mais qui sautent, le serpent ne grandit plus. */
class PotionRose extends TimedSlot {
  constructor(game: BonusHost) {
    super(game, 5, TIME_POTIONROSE);
    game.scoreFactor *= 2;
    game.fruitTimeFactor *= 2;
  }
  override close(): void {
    this.game.doCallOnEat = true;
    this.game.scoreFactor /= 2;
    this.game.fruitTimeFactor /= 2;
    super.close();
  }
  protected override effect(): void {
    this.game.doCallOnEat = false;
    if (random(Math.trunc(30 / this.game.ctx.clock.tmod)) === 0) {
      const f = this.game.fruits[random(this.game.fruits.length)];
      if (f && !f.moving && f.edible()) f.jumpNear(random(50) + 20, random(10) + 20, 0.1, this.game.bounds);
    }
  }
}

/** Potion violette (11) : le corps ondule. */
class PotionViolette extends TimedSlot {
  constructor(game: BonusHost) {
    super(game, 7, TIME_POTIONVIOLETTE);
  }
  override close(): void {
    this.game.snake.distort = false;
    this.game.snake.redraw = true;
    super.close();
  }
  protected override effect(): void {
    const s = this.game.snake;
    s.redraw = true;
    s.distort = true;
    s.distortVal = this.time < 5 ? this.time / 5 : 1;
  }
}

/** Ressort (12) : rebondit sur les murs. */
class Ressort extends Slot {
  constructor(game: BonusHost) {
    super(game, 41);
    game.snake.wallRebonds = true;
  }
}

/** Rondelle psychique (13) : pluie de fruits, la frutibarre ne baisse plus. */
class Rondelle extends TimedSlot {
  constructor(game: BonusHost) {
    super(game, 8, TIME_RONDELLE);
    game.looseFrutibar = false;
  }
  override close(): void {
    this.game.looseFrutibar = true;
    super.close();
  }
  protected override effect(): void {
    if (random(Math.trunc(15 / this.game.ctx.clock.tmod)) === 0) this.game.genFruit();
  }
}

/** Inverseur (14) : flèche du bas pour inverser le serpent. */
export class Inverseur extends Slot {
  private down = false;
  constructor(game: BonusHost) {
    super(game, 42);
  }
  override permanent(): void {
    if (this.game.ctx.keys.isDown(Key.DOWN)) {
      if (!this.down) this.game.snake.reverse();
      this.down = true;
    } else this.down = false;
  }
}

/** Potion noire (15) : un serpent noir autonome mange les fruits pour vous. */
class PotionNoire extends Slot {
  private readonly black: Snake;
  private readonly view: ReturnType<BonusHost['createSnakeView']>;
  private hit = false;

  constructor(game: BonusHost) {
    super(game, 12);
    const s = new Snake({ x: game.snake.x, y: game.snake.y });
    s.color = 0;
    s.borderColor = 0;
    s.ang = game.snake.ang;
    s.len = 3;
    s.queueCollide = false;
    s.queue.push(...game.snake.queue);
    this.black = s;
    this.view = game.createSnakeView(s, 3);
    this.view.draw();
  }

  override permanent(): void {
    const s = this.black;
    if (this.hit) {
      this.game.explode(s, 0);
      this.view.draw();
      if (s.len <= 0) {
        this.view.destroy();
        this.game.removeSlot(this);
      }
      return;
    }
    let near: Fruit | null = null;
    let dnear = Infinity;
    for (const f of this.game.fruits) {
      const d = (f.x - s.x) ** 2 + (f.y - s.y) ** 2;
      if (d < dnear) {
        dnear = d;
        near = f;
      }
    }
    const tmod = this.game.ctx.clock.tmod;
    this.hit = s.move(this.game.bounds, tmod);
    if (near) {
      const ang = Math.atan2(near.y - s.y, near.x - s.x);
      s.ang += Math.sin(ang - s.ang) < 0 ? -0.1 * tmod : 0.1 * tmod;
    }
    this.view.draw();
    const f = this.game.getFruit(this.view.colRect());
    if (f) {
      f.grows = false;
      this.game.eatFruit(f);
    }
  }
}

/** Bombe (19) : posée à la tête, explose au bout de 5 s et détruit le serpent alentour. */
class Bombe extends Slot {
  constructor(game: BonusHost) {
    super(game, 13);
  }

  private explose(x: number, y: number): void {
    const snake = this.game.snake;
    const q = snake.queue;
    const l = q.length;
    let i = 1;
    for (; i < snake.len; i++) {
      const p = q[Math.max(0, l - i * 5 - 3)]!;
      if ((p.x - x) ** 2 + (p.y - y) ** 2 < 160 * 160) break;
    }
    const di = Math.trunc(i / 3);
    while (i < snake.len) {
      this.game.explode(snake, 0xffffff);
      snake.len -= di;
      if (snake.len <= i) snake.len = i;
    }
    if (i < 2) this.game.gameOver();
  }

  override use(): boolean {
    const { x, y } = this.game.snake;
    const { lib, clock } = this.game.ctx;
    // Clip « bombe » du SWF (scripts/swf/export_clips.py) : la bombe posée, mèche qui crépite.
    const idle = lib.has('bombe');
    const b = idle ? lib.sprite('bombe', 1) : lib.sprite('bonus_type', 19);
    b.position.set(x, y);
    this.game.layers.bonuses.addChild(b);
    let time = TIME_BOMBE;
    let t = 0;
    const update = () => {
      time -= clock.deltaT;
      t += clock.frames;
      if (idle) b.texture = lib.texture('bombe', 1 + clipFrame(t, BOMBE_IDLE[0], BOMBE_IDLE[1]));
      if (time > 0) return;
      this.game.updates.remove(update);
      b.destroy();
      this.play('sound_explose');
      this.blast(x, y);
    };
    this.game.updates.push(update);
    return true;
  }

  /**
   * Images 2 à 22 du clip « bombe » (`b.play()`), à la cadence du SWF : l'onde passe du vert pâle au
   * rouge-orange puis au jaune, la boule de feu (blanc, jaune, rouge) s'étend puis pâlit, l'anneau de
   * l'onde de choc s'élargit. À la 6e image, le clip appelait `bombe_explose` : le serpent saute.
   */
  private blast(x: number, y: number): void {
    const { lib, clock } = this.game.ctx;
    const fx = new Container();
    fx.position.set(x, y);
    const onde = new Graphics().circle(0, 0, ONDE_RADIUS).fill(0xffffff);
    fx.addChild(onde);
    const anneau = lib.has('bombe_fx') ? lib.sprite('bombe_fx', 2) : null;
    const feu = lib.has('bombe_fx') ? lib.sprite('bombe_fx', 1) : null;
    if (anneau) fx.addChild(anneau);
    if (feu) fx.addChild(feu);
    this.game.layers.bonuses.addChild(fx);
    let t = 0;
    let hit = false;
    const show = () => {
      const step = EXPLOSION[Math.floor(t)]!;
      onde.visible = !!step.onde;
      if (step.onde) {
        onde.scale.set(step.onde[0]);
        onde.tint = step.onde[1];
        onde.alpha = step.onde[2];
      }
      if (feu) {
        feu.visible = !!step.feu;
        if (step.feu) {
          feu.scale.set(step.feu[0]);
          feu.alpha = step.feu[1];
        }
      }
      if (anneau) {
        anneau.visible = !!step.anneau;
        if (step.anneau) anneau.scale.set(step.anneau[0]);
      }
    };
    show();
    const update = () => {
      t += clock.frames;
      if (!hit && t >= EXPLOSION_HIT) {
        hit = true;
        this.explose(x, y);
      }
      if (t >= EXPLOSION.length) {
        this.game.updates.remove(update);
        fx.destroy({ children: true });
        return;
      }
      show();
    };
    this.game.updates.push(update);
  }

  override activable(): boolean {
    return true;
  }
}

/** Potion verte (20) : la queue s'efface et le serpent raccourcit régulièrement. */
class PotionVerte extends TimedSlot {
  private t = 100;
  constructor(game: BonusHost) {
    super(game, 9, TIME_POTIONVERTE_BASE + random(80));
  }
  override close(): void {
    this.game.snake.alphaVal = 1;
    super.close();
  }
  protected override effect(): void {
    this.t -= this.game.ctx.clock.deltaT * 100;
    const s = this.game.snake;
    if (this.t < 0) {
      this.t = 100;
      s.len--;
      if (s.len <= 0) this.game.gameOver();
    }
    s.alphaVal = this.t / 100;
    s.redraw = true;
  }
}

/** Plume (21) : le serpent ralentit. */
class Plume extends Slot {
  constructor(game: BonusHost) {
    super(game, 43);
    game.snake.speed--;
  }
}

/** Potion orange (25) : le serpent titube. */
class PotionOrange extends TimedSlot {
  private delta = 0;
  constructor(game: BonusHost) {
    super(game, 10, TIME_POTIONORANGE);
  }
  protected override effect(): void {
    this.delta += this.game.ctx.clock.tmod * (random(3) - 1) * 0.02;
    this.delta = Math.max(-0.07, Math.min(0.07, this.delta));
    this.game.snake.ang += this.delta;
  }
}

/** Potion jaune (26) : déplacements en 4 directions seulement, aux flèches ou aux touches choisies. */
class PotionJaune extends TimedSlot {
  private dir = -1;
  constructor(game: BonusHost) {
    super(game, 11, TIME_POTIONJAUNE);
    game.enableSnakeKeys = false;
  }
  override close(): void {
    this.game.enableSnakeKeys = true;
    super.close();
  }
  protected override effect(): void {
    const s = this.game.snake;
    const angs = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
    if (this.dir >= 0) s.ang = angs[this.dir]!;
    const k = this.game.ctx.keys;
    const [kLeft, kRight, kUp] = this.game.ctx.keyConfig;
    if ((k.isDown(Key.LEFT) || k.isDown(kLeft!)) && this.dir !== 0) this.dir = 2;
    if ((k.isDown(Key.RIGHT) || k.isDown(kRight!)) && this.dir !== 2) this.dir = 0;
    if ((k.isDown(Key.UP) || k.isDown(kUp!)) && this.dir !== 3) this.dir = 1;
    if (k.isDown(Key.DOWN) && this.dir !== 1) this.dir = 3;
  }
}

/** Poupée (28) : les fruits sont attirés par la tête. */
class Poupee extends Slot {
  constructor(game: BonusHost) {
    super(game, 44);
  }
  override permanent(): void {
    const s = this.game.snake;
    for (const f of this.game.fruits) {
      if (f.moving || !f.edible()) continue;
      const b = f.bounds();
      const dx = s.x - (b.left + b.right) / 2;
      const dy = s.y - (b.top + b.bottom) / 2;
      const d = Math.hypot(dx, dy) || 1;
      f.setPos(f.x + dx / d, f.y + dy / d);
    }
  }
}

/** Sonnette (31) : une clochette au bout de la queue mange les fruits qu'elle touche. */
export class Sonnette extends Slot {
  static activated = false;
  private readonly bell: Sprite;
  private ring = 0;

  constructor(game: BonusHost) {
    super(game, 45);
    this.bell = game.ctx.lib.sprite('sonnette');
    game.layers.dummies.addChild(this.bell);
    Sonnette.activated = true;
  }

  override close(): void {
    this.bell.destroy();
    super.close();
  }

  override permanent(): void {
    const s = this.game.snake;
    if (s.len <= 1) {
      this.game.removeUniqueSlot(this);
      return;
    }
    if (!Sonnette.activated) return;
    let delta = 2;
    const p1 = s.endQueuePos(0);
    let p2: Point;
    do {
      p2 = s.endQueuePos(delta++);
    } while (p1 === p2 && delta < 100);
    this.bell.position.set(p1.x, p1.y);
    this.bell.rotation = Math.atan2(p1.y - p2.y, p1.x - p2.x);
    // Espace fait tinter la clochette (animation de 3 frames).
    if (this.ring <= 0 && this.game.ctx.keys.isDown(Key.SPACE)) {
      this.ring = 12;
      this.play('sound_sonnette');
    }
    if (this.ring > 0) {
      this.ring -= this.game.ctx.clock.tmod;
      this.bell.texture = this.game.ctx.lib.texture('sonnette', 1 + (Math.floor(this.ring / 4) % 3));
    }
    const f = this.game.getFruit(spriteBounds(this.bell));
    if (f) {
      this.game.eatFruit(f);
      // Sonnette.as : la clochette mange sans le bruit de déglutition.
      this.game.ctx.sound.stopSound('sound_glurps', CHANNEL_SOUNDS);
      this.game.ctx.sound.stopSound('sound_glurps_2', CHANNEL_SOUNDS);
      s.eat = -1;
    }
  }
}

/** Pentacle (33) : chaque fruit mangé fait exploser un tronçon. */
class Pentacle extends Slot {
  constructor(game: BonusHost) {
    super(game, 46);
    game.callOnEat = () => {
      if (game.snake.len === 0) game.gameOver();
      else game.explode(game.snake, game.snake.color);
    };
  }
}

/** Pieu (36) : le serpent est cloué au sol, il n'avance qu'en accélérant. */
class Pieu extends TimedSlot {
  constructor(game: BonusHost) {
    super(game, 15, TIME_PIEU);
  }
  override close(): void {
    this.game.pieu = false;
    super.close();
  }
  protected override effect(): void {
    this.game.pieu = true;
  }
}

/** Potion fuca (37) : digestion accélérée, et le fruit ressort par la queue. */
class PotionFuca extends TimedSlot {
  constructor(game: BonusHost) {
    super(game, 14, TIME_POTIONFUCA);
  }
  override close(): void {
    this.game.snake.eatSpeed = 1;
    this.game.snake.onDigested = null;
    super.close();
  }
  protected override effect(): void {
    const s = this.game.snake;
    s.eatSpeed = 2;
    s.onDigested = (p, id) => {
      const f = this.game.genFruit();
      f.setId(id);
      f.setPos(p.x, p.y);
    };
  }
}

// ---------------------------------------------------------------- bonus de nuit (Frutiback)

/** Os phosphorescent (39, rare) : pendant 25 s, tout le corps luit et éclaire autour de lui. */
class OsPhosphorescent extends TimedSlot {
  constructor(game: BonusHost) {
    super(game, boneSlotIcon(), PHOSPHOR_TIME);
    game.setNightPhosphor(true);
  }
  override close(): void {
    this.game.setNightPhosphor(false);
    super.close();
  }
}

// ---------------------------------------------------------------- bonus immédiats

/**
 * Boîte englobante d'un sprite posé sur le terrain, en coordonnées du JEU (hitTest de Flash).
 * `getBounds()` de Pixi donne des pixels d'écran : le jeu étant agrandi à la fenêtre, la zone de
 * la clochette ne tombait presque jamais sur les fruits (comptés, eux, en pixels du jeu).
 */
export function spriteBounds(s: Sprite): Bounds {
  const l = s.getLocalBounds();
  const cos = Math.cos(s.rotation);
  const sin = Math.sin(s.rotation);
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const [cx, cy] of [
    [l.x, l.y],
    [l.x + l.width, l.y],
    [l.x, l.y + l.height],
    [l.x + l.width, l.y + l.height],
  ] as const) {
    const px = cx * s.scale.x;
    const py = cy * s.scale.y;
    const x = s.x + px * cos - py * sin;
    const y = s.y + px * sin + py * cos;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom };
}

/** Fruit généré par un bonus : ne fait pas grandir le serpent (on_eat = undefined). */
function bonusFruit(game: BonusHost, x: number, y: number, id?: number): Fruit {
  const f = game.genFruit();
  if (id !== undefined) f.setId(id);
  f.setPos(x, y);
  f.grows = false;
  return f;
}

/**
 * Ajoute un générateur qui avance d'un cran par image Flash (1/40 s), jusqu'à ce qu'il renvoie
 * false. L'original l'appelait à chaque image du SWF, sans tmod ; appelé à chaque
 * rafraîchissement de l'écran, il allait 1,5× trop vite à 60 Hz (3× à 120 Hz).
 */
export function every(game: Pick<BonusHost, 'updates' | 'ctx'>, step: () => boolean): void {
  let acc = 0;
  const update = () => {
    acc += game.ctx.clock.frames;
    while (acc >= 1) {
      acc -= 1;
      if (!step()) {
        game.updates.remove(update);
        return;
      }
    }
  };
  game.updates.push(update);
}

/** Flèche bleue (23) : une traînée de fruits dans la direction de la flèche. */
function flecheBleue(game: BonusHost, ang: number, x0: number, y0: number): void {
  let x = x0;
  let y = y0;
  let id = game.genFruitId();
  every(game, () => {
    x += Math.cos(ang) * FLECHE_BLEUE_GENSPEED;
    y += Math.sin(ang) * FLECHE_BLEUE_GENSPEED;
    const b = game.bounds;
    const out = x - 50 <= b.left || y - 50 <= b.top || x + 50 >= b.right || y + 50 >= b.bottom;
    if (id === FRUIT_MAX) id--;
    bonusFruit(game, x, y, id++);
    return !out;
  });
}

/** Flèche rouge (24) : une traînée de fruits dans la direction du serpent. */
function flecheRouge(game: BonusHost, x0: number, y0: number): void {
  let x = x0;
  let y = y0;
  let id = game.genFruitId();
  every(game, () => {
    const ang = game.snake.ang;
    x += Math.cos(ang) * FLECHE_ROUGE_GENSPEED;
    y += Math.sin(ang) * FLECHE_ROUGE_GENSPEED;
    const b = game.bounds;
    const out = x - 50 <= b.left || y - 50 <= b.top || x + 50 >= b.right || y + 50 >= b.bottom;
    if (id === FRUIT_MAX) id--;
    bonusFruit(game, x, y, id++);
    return !out;
  });
}

/** Croix (30) : quatre traînées de fruits en diagonale. */
function croix(game: BonusHost, sx: number, sy: number): void {
  let dist = 10;
  let id = game.genFruitId();
  every(game, () => {
    dist += CROIX_GENSPEED;
    let any = false;
    for (const ang of [Math.PI / 4, (Math.PI * 3) / 4, (-Math.PI * 3) / 4, -Math.PI / 4]) {
      const x = sx + Math.cos(ang) * dist;
      const y = sy + Math.sin(ang) * dist;
      const b = game.bounds;
      if (x - 10 <= b.left || y - 10 <= b.top || x + 10 >= b.right || y + 10 >= b.bottom) continue;
      bonusFruit(game, x, y, id);
      any = true;
    }
    if (id === FRUIT_MAX) id--;
    id++;
    return any;
  });
}

/** Auréole (29) : un cercle de 12 fruits identiques (id multiple de 10). */
function aureole(game: BonusHost, x: number, y: number): void {
  const ray = 100;
  const b = game.bounds;
  let id: number;
  let tries = 0;
  do id = game.genFruitId();
  while (id % 10 !== 0 && ++tries < 1000);
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const fx = x + ray * Math.cos(ang);
    const fy = y + ray * Math.sin(ang);
    if (fx >= b.left + 10 && fy >= b.top + 10 && fx <= b.right - 10 && fy <= b.bottom - 10) bonusFruit(game, fx, fy, id);
  }
}

/** Cloche (32) : le serpent se dissout en fruits « pomme d'Arnequin » (76), qui font regrandir. */
function cloche(game: BonusHost): void {
  Sonnette.activated = false;
  every(game, () => {
    const s = game.snake;
    if (s.len <= 0) {
      Sonnette.activated = true;
      return false;
    }
    const p = s.endQueuePos(0);
    const f = game.genFruit();
    f.setId(76);
    f.setPos(p.x, p.y);
    game.explode(s, s.color);
    return true;
  });
}

/** Dynamite (27) : de plus en plus forte à chaque fois (Pile.counter). */
let pileCounter = 0;
export function resetBonusState(): void {
  pileCounter = 0;
  Sonnette.activated = false;
}

/**
 * Game.get_bonus : effet du bonus `b` ramassé par le serpent.
 * Renvoie le son à jouer (null = aucun).
 */
export function applyBonus(game: BonusHost, b: Bonus): SoundName | null {
  let sound: SoundName | null = 'sound_option';
  const bx = b.bounds();
  const x = (bx.left + bx.right) / 2;
  const y = (bx.top + bx.bottom) / 2;
  switch (b.id) {
    case 1:
    case 2:
    case 3:
      game.addSlot(new Ciseaux(game, b.id));
      break;
    case 4:
      game.addSlot(new Langue(game));
      break;
    case 5: // Coffre : 10 à 19 fruits jaillissent.
      sound = 'sound_coffre';
      for (let i = 0, n = 10 + random(10); i < n; i++) {
        const f = bonusFruit(game, x, y);
        f.jumpNear(random(50) + 50, random(10) + 20, 0.05, game.bounds);
      }
      break;
    case 6:
      sound = 'sound_potion';
      game.addSlot(new PotionRouge(game));
      break;
    case 7:
      game.addSlot(new Steroids(game, x, y));
      break;
    case 8:
      game.addUniqueSlot(new Bague(game));
      break;
    case 9:
      sound = 'sound_potion';
      game.addSlot(new PotionBleue(game));
      break;
    case 10:
      sound = 'sound_potion';
      game.addSlot(new PotionRose(game));
      break;
    case 11:
      sound = 'sound_potion';
      game.addSlot(new PotionViolette(game));
      break;
    case 12:
      game.addUniqueSlot(new Ressort(game));
      break;
    case 13:
      game.addSlot(new Rondelle(game));
      break;
    case 14:
      game.addUniqueSlot(new Inverseur(game));
      break;
    case 15:
      sound = 'sound_potion';
      game.addSlot(new PotionNoire(game));
      break;
    case 16: {
      // Canne : un fruit géant tombe du ciel et vaut 10 fois plus.
      const f = game.genFruit();
      f.pointsMul = 10;
      f.z = 100;
      f.scale = 3;
      f.fall(0.08);
      break;
    }
    case 17:
      game.fbarre += 5;
      break;
    case 18:
      game.fbarre += 20;
      break;
    case 19:
      game.addSlot(new Bombe(game));
      break;
    case 20:
      sound = 'sound_potion';
      game.addSlot(new PotionVerte(game));
      break;
    case 21:
      game.addUniqueSlot(new Plume(game));
      break;
    case 22: // Mauvais œil : la frutibarre retombe à zéro.
      game.fbarre = 0;
      break;
    case 23:
      flecheBleue(game, b.rotation, x, y);
      break;
    case 24:
      flecheRouge(game, x, y);
      break;
    case 25:
      sound = 'sound_potion';
      game.addSlot(new PotionOrange(game));
      break;
    case 26:
      sound = 'sound_potion';
      game.addSlot(new PotionJaune(game));
      break;
    case 27: {
      sound = 'sound_dynamite';
      pileCounter++;
      for (let i = 0; i < pileCounter; i++) {
        if (game.snake.len > 0) game.explode(game.snake, game.snake.color);
        else {
          game.gameOver();
          break;
        }
      }
      // Game.as : `smanager.stop(CHANNEL_SOUNDS)` coupe les sons d'explosion du serpent avant
      // celui de la dynamite. Sans lui, on entendait la dynamite puis un « son de serpent ».
      game.ctx.sound.stop(CHANNEL_SOUNDS);
      break;
    }
    case 28:
      game.addUniqueSlot(new Poupee(game));
      break;
    case 29:
      aureole(game, x, y);
      break;
    case 30:
      croix(game, x, y);
      break;
    case 31:
      game.addUniqueSlot(new Sonnette(game));
      break;
    case 32:
      sound = 'sound_cloche';
      cloche(game);
      break;
    case 33:
      game.addUniqueSlot(new Pentacle(game));
      break;
    case 34: // Sabre : frutibarre et serpent coupés en deux.
      sound = 'sound_sabre';
      game.fbarre /= 2;
      game.snake.len = Math.trunc(game.snake.len / 2);
      game.snake.redraw = true;
      break;
    case 35: // Coffre à options : 3 bonus jaillissent.
      sound = 'sound_coffre';
      for (let i = 0; i < 3; i++) {
        const nb = game.genBonus();
        nb.centerOn(x, y);
        nb.jumpNear(random(50) + 100, random(20) + 35, 0.05, game.bounds);
      }
      break;
    case 36:
      game.addSlot(new Pieu(game));
      break;
    case 37:
      sound = 'sound_potion';
      game.addSlot(new PotionFuca(game));
      break;
    case 39:
      game.addSlot(new OsPhosphorescent(game));
      break;
  }
  return sound;
}

