import { random } from '@frutiback/mt-engine';
import { Assets, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { HEIGHT, WIDTH } from './const';
import type { GameContext } from './context';
import type { NightMode } from './night';
import type { Bounds } from './snake';
import { assetUrl } from './assetUrl';

/** Images de jeu (40 par seconde). */
const S = 40;
/** Chauve-souris : images de la bande d'animation, et envergure (px) de l'image ailes déployées. */
const BAT_FRAMES = 6;
const BAT_SPAN = 174;
/** Fantôme : images de la bande d'animation (jouées en aller-retour), largeur (px) d'une image. */
const GHOST_FRAMES = 6;
const GHOST_WIDTH = 120;
/**
 * Opacité des fantômes : à peine devinés dans le noir (teintés de bleu nuit), plus nets dans la
 * lueur du serpent. Entre GHOST_NEAR et GHOST_FAR px de la tête, on passe de l'un à l'autre.
 */
const GHOST_ALPHA_DARK = 0.13;
const GHOST_ALPHA_LIT = 0.6;
const GHOST_NEAR = 55;
const GHOST_FAR = 150;
const GHOST_TINT_DARK = 0x5a6aa8;
const FIRST_DELAY = 15 * S;
const MIN_DELAY = 18 * S;
const RANDOM_DELAY = 22 * S;

export type ScareKind = 'bats' | 'ghost';

interface Scare {
  /** Avance d'une image (avec la position de la tête) ; renvoie false quand c'est terminé. */
  update(tmod: number, x: number, y: number): boolean;
  destroy(): void;
}

/**
 * Frissons d'un événement (ajout Frutiback, mode Difficile d'Halloween) : à intervalles
 * aléatoires, une nuée de chauves-souris qui traverse le terrain d'un coin à l'autre, ou des
 * fantômes qui rôdent autour du serpent. (L'orage, lui, gronde dans les deux modes : Thunder.)
 * Tous deux sont animés (bandes d'images assets/events/<id>/bat.png et ghost.png). Les
 * chauves-souris volent sous la nuit : on ne les voit que dans la lueur du serpent ou à la lumière
 * d'un éclair. Les fantômes, translucides, flottent par-dessus : à peine devinés dans le noir, ils
 * se précisent en approchant de la lueur.
 */
export class Scares {
  private readonly view = new Container();
  /** Ombres, découpées aux limites du terrain (elles ne sortent jamais du cadre de jeu). */
  private readonly shadows = new Container();
  /** Chauves-souris, sous la nuit, découpées elles aussi aux limites du terrain. */
  private readonly flyers = new Container();
  private batFrames: Texture[] | null = null;
  private ghostFrames: Texture[] | null = null;
  private wait = FIRST_DELAY + random(MIN_DELAY);
  private current: Scare | null = null;
  private last: ScareKind | null = null;
  /** Position et direction de la tête (estimée d'une image à l'autre). */
  private sx = 0;
  private sy = 0;
  private hx = 1;
  private hy = 0;

  constructor(
    private readonly ctx: GameContext,
    parent: Container,
    /** Calque des ombres (au-dessus de la nuit, sous l'interface). */
    under: Container,
    /** Calque sous la nuit (chauves-souris) : ce qui y vole n'apparaît que dans la lumière. */
    flyers: Container,
    private readonly night: NightMode,
    private readonly bounds: Bounds,
    private readonly kinds: readonly ScareKind[],
  ) {
    parent.addChild(this.view);
    const clip = new Graphics()
      .rect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top)
      .fill(0xffffff);
    this.shadows.mask = clip;
    under.addChild(clip, this.shadows);
    const flyClip = new Graphics()
      .rect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top)
      .fill(0xffffff);
    this.flyers.mask = flyClip;
    flyers.addChild(flyClip, this.flyers);
    // Animations (bandes d'images), chargées en tâche de fond : le premier frisson n'arrive
    // qu'après FIRST_DELAY.
    const dir = ctx.event ? `${import.meta.env.BASE_URL}assets/events/${ctx.event.id}/` : null;
    if (dir && kinds.includes('bats')) void loadStrip(`${dir}bat.png`, BAT_FRAMES).then((f) => (this.batFrames = f));
    if (dir && kinds.includes('ghost')) void loadStrip(`${dir}ghost.png`, GHOST_FRAMES).then((f) => (this.ghostFrames = f));
  }

  /** Appelé à chaque image de jeu active, avec la position de la tête du serpent. */
  update(tmod: number, x: number, y: number): void {
    const mx = x - this.sx;
    const my = y - this.sy;
    const ml = Math.hypot(mx, my);
    if (ml > 0.5 && ml < 40) {
      this.hx = mx / ml;
      this.hy = my / ml;
    }
    this.sx = x;
    this.sy = y;
    if (this.current) {
      if (!this.current.update(tmod, x, y)) {
        this.current.destroy();
        this.current = null;
        this.wait = MIN_DELAY + random(RANDOM_DELAY);
      }
      return;
    }
    this.wait -= tmod;
    if (this.wait <= 0) this.start(this.pick());
  }

  /** Développement : déclenche tout de suite un frisson (remplace celui en cours). */
  force(kind: ScareKind): void {
    if (!(kind === 'bats' ? this.batFrames : this.ghostFrames)) return;
    this.current?.destroy();
    this.current = null;
    this.last = kind;
    this.start(kind);
  }

  /** Fin de partie : tout s'efface. */
  stop(): void {
    this.current?.destroy();
    this.current = null;
    this.night.container.alpha = 1;
  }

  /** Jamais deux fois le même d'affilée. */
  private pick(): ScareKind {
    // Animation pas encore chargée : ce frisson attendra.
    const ready = this.kinds.filter((k) => (k === 'bats' ? this.batFrames : this.ghostFrames));
    const pool = ready.length > 0 ? ready : this.kinds;
    const choices = pool.length > 1 ? pool.filter((k) => k !== this.last) : pool;
    const k = choices[random(choices.length)]!;
    this.last = k;
    return k;
  }

  private start(kind: ScareKind): void {
    if (kind === 'bats' && this.batFrames) this.current = new Bats(this.ctx, this.flyers, this.bounds, this.batFrames);
    else if (kind === 'ghost' && this.ghostFrames) {
      this.current = new Ghosts(this.ctx, this.shadows, this.bounds, this.sx, this.sy, this.hx, this.hy, this.ghostFrames);
    }
  }
}

/**
 * Orage de fond de l'événement (les deux modes) : à intervalles réguliers, un éclair toujours
 * suivi du tonnerre. En mode `silent` (Difficile) : éclairs de chaleur seuls, plus longs, qui
 * dévoilent régulièrement le terrain. Sans nuit (mode Arène), l'éclair blanchit l'écran plus fort.
 */
export class Thunder {
  private wait: number;
  private current: Storm | null = null;
  /** Appelé quand le tonnerre gronde (le terrain tremble). */
  onRumble: (() => void) | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly parent: Container,
    private readonly night: NightMode | null,
    private readonly every: readonly [number, number],
    private readonly silent = false,
    /** Faux en ligne : c'est le serveur qui décide des coups de tonnerre (strike). */
    private readonly auto = true,
  ) {
    this.wait = this.delay() * 0.5;
  }

  private delay(): number {
    const [min, max] = this.every;
    return (min + Math.random() * (max - min)) * S;
  }

  /** Appelé à chaque image de jeu active. */
  update(tmod: number): void {
    if (this.current) {
      if (!this.current.update(tmod)) {
        this.current.destroy();
        this.current = null;
        this.wait = this.delay();
      }
      return;
    }
    if (!this.auto) return;
    this.wait -= tmod;
    if (this.wait <= 0) this.trigger();
  }

  /** Coup de tonnerre décidé ailleurs (le serveur de l'Arène). */
  strike(): void {
    if (!this.current) this.trigger();
  }

  private trigger(): void {
    // Un seul éclair à la fois (l'orage et les éclairs silencieux agissent sur la même nuit).
    if (this.night && this.night.container.alpha < 1) {
      this.wait = S;
      return;
    }
    this.current = new Storm(this.ctx, this.parent, this.night, this.silent, () => this.onRumble?.());
  }

  stop(): void {
    this.current?.destroy();
    this.current = null;
  }
}

/**
 * Orage : deux ou trois éclairs rapprochés qui illuminent tout le terrain (la nuit s'efface
 * le temps d'un éclair), puis le tonnerre roule, un peu après comme dans la réalité.
 */
class Storm implements Scare {
  /** Au-delà du terrain : couvre aussi les côtés d'un écran de téléphone (Arène en plein écran). */
  private readonly flash = new Graphics().rect(-WIDTH, -HEIGHT, WIDTH * 3, HEIGHT * 3).fill(0xe8e4ff);
  private t = 0;
  /** Intensité de l'éclair image par image (1 = plein jour). */
  private readonly pattern: number[];
  private readonly thunderAt: number;
  private thunder = false;

  constructor(
    private readonly ctx: GameContext,
    parent: Container,
    private readonly night: NightMode | null,
    silent: boolean,
    private readonly rumble: () => void,
  ) {
    if (silent) {
      // Éclair de chaleur : vif, puis tenu ~½ s le temps de voir le terrain, et long fondu.
      this.pattern = [0.7, 1, 0.9, 0.3, 0.75, ...Array<number>(18).fill(0.7)];
      for (let k = 0.65; k > 0.02; k *= 0.88) this.pattern.push(k);
      this.thunder = true;
      this.thunderAt = 0;
    } else {
      this.pattern = [1, 1, 0.9, 0.15, 0, 0.05, 0.85, 1, 0.8, 0.6, 0.45, 0.32, 0.22, 0.14, 0.08, 0.04, 0.02];
      if (random(2) === 0) this.pattern.push(0, 0, 0, 0, 0.7, 0.9, 0.5, 0.25, 0.1, 0.04);
      this.thunderAt = 0.4 * S + random(0.6 * S);
    }
    this.flash.alpha = 0;
    parent.addChild(this.flash);
  }

  update(tmod: number): boolean {
    this.t += tmod;
    const i = Math.floor(this.t);
    const k = i < this.pattern.length ? this.pattern[i]! : 0;
    if (this.night) this.night.container.alpha = 1 - 0.9 * k;
    this.flash.alpha = (this.night ? 0.22 : 0.5) * k;
    if (!this.thunder && this.t >= this.thunderAt) {
      this.thunder = true;
      this.ctx.sound.play(random(3) === 0 ? 'sound_thunder_2' : 'sound_thunder');
      this.rumble();
    }
    return i < this.pattern.length || !this.thunder;
  }

  destroy(): void {
    if (this.night) this.night.container.alpha = 1;
    this.flash.destroy();
  }
}

/**
 * Nuée de chauves-souris : un vol compact qui part d'un coin du terrain et file vers le coin
 * opposé. Chaque chauve-souris garde sa place dans le groupe (comme un vol d'étourneaux),
 * avec son propre rythme de battement d'ailes ; le centre du vol suit la diagonale en ondulant.
 */
class Bats implements Scare {
  private readonly layer: Container;
  private readonly bats: {
    g: Sprite;
    back: number;
    side: number;
    phase: number;
    drift: number;
    /** Vitesse propre (± quelques %) et ampleur de l'ondulation : les écarts évoluent en vol. */
    pace: number;
    wobble: number;
  }[] = [];
  private t = 0;
  private readonly life: number;
  private readonly x0: number;
  private readonly y0: number;
  private readonly dx: number;
  private readonly dy: number;
  private readonly speed = 7.5;

  constructor(
    ctx: GameContext,
    parent: Container,
    bounds: Bounds,
    private readonly frames: readonly Texture[],
  ) {
    this.layer = new Container();
    parent.addChild(this.layer);
    // Coin de départ au hasard, arrivée au coin opposé (départ et arrivée hors du terrain).
    const fromLeft = random(2) === 0;
    const fromTop = random(2) === 0;
    const sx = fromLeft ? bounds.left : bounds.right;
    const sy = fromTop ? bounds.top : bounds.bottom;
    const ex = fromLeft ? bounds.right : bounds.left;
    const ey = fromTop ? bounds.bottom : bounds.top;
    const len = Math.hypot(ex - sx, ey - sy);
    this.dx = (ex - sx) / len;
    this.dy = (ey - sy) / len;
    this.x0 = sx - this.dx * 60;
    this.y0 = sy - this.dy * 60;
    // Formation clairsemée : positions tirées au hasard dans une longue bande qui s'élargit vers
    // l'arrière, en gardant un écart minimal (variable) entre deux chauves-souris.
    const length = 900;
    const spots: { back: number; side: number; gap: number }[] = [];
    for (let tries = 0; spots.length < 110 && tries < 4000; tries++) {
      const back = Math.random() * length;
      const width = 90 + back * 0.3;
      const side = (Math.random() - 0.5) * 2 * width;
      const gap = 22 + Math.random() * 26;
      if (spots.every((o) => Math.hypot(o.back - back, o.side - side) > Math.max(gap, o.gap))) spots.push({ back, side, gap });
    }
    for (const spot of spots) {
      const g = new Sprite(frames[0]);
      g.anchor.set(0.5, 0.4);
      // Envergure de 27 à 65 px, comme les silhouettes d'avant.
      const scale = ((0.35 + Math.random() * 0.5) * 76) / BAT_SPAN;
      g.scale.set(this.dx >= 0 ? scale : -scale, scale);
      this.bats.push({
        g,
        back: spot.back,
        side: spot.side,
        phase: Math.random() * 6,
        drift: Math.random() * 6,
        pace: 0.93 + Math.random() * 0.14,
        wobble: 6 + Math.random() * 14,
      });
      this.layer.addChild(g);
    }
    this.life = (len + 120 + length) / (this.speed * 0.93);
    ctx.sound.play('sound_bats');
  }

  update(tmod: number): boolean {
    this.t += tmod;
    const head = this.t * this.speed;
    // Le vol entier ondule autour de la diagonale.
    const sway = Math.sin(this.t * 0.05) * 25;
    for (const b of this.bats) {
      b.phase += 0.55 * tmod;
      const d = head * b.pace - b.back;
      const flutter = Math.sin(b.phase * 0.3 + b.drift) * b.wobble;
      const side = b.side + sway + flutter;
      b.g.position.set(this.x0 + this.dx * d - this.dy * side, this.y0 + this.dy * d + this.dx * side);
      b.g.visible = d > 0;
      // Battement : une image de la bande par sixième de cycle.
      const cycle = (b.phase / (Math.PI * 2)) % 1;
      b.g.texture = this.frames[Math.floor(cycle * BAT_FRAMES)]!;
    }
    return this.t < this.life;
  }

  destroy(): void {
    this.layer.destroy({ children: true });
  }
}

/** Plusieurs fantômes qui arrivent l'un après l'autre et rôdent ensemble autour du serpent. */
class Ghosts implements Scare {
  private readonly ghosts: { ghost: Ghost | null; delay: number; make: () => Ghost }[] = [];
  private t = 0;

  constructor(
    ctx: GameContext,
    parent: Container,
    bounds: Bounds,
    sx: number,
    sy: number,
    hx: number,
    hy: number,
    frames: readonly Texture[],
  ) {
    const n = 2 + random(2);
    for (let i = 0; i < n; i++) {
      // Chacun arrive d'une direction différente (derrière, puis sur les côtés).
      const a = Math.atan2(hy, hx) + (i === 0 ? 0 : (i % 2 ? 1 : -1) * (0.9 + Math.random() * 0.6));
      const radius = 50 + i * 12 + random(8);
      this.ghosts.push({
        ghost: null,
        delay: i * (0.7 + Math.random() * 0.5) * S,
        make: () => new Ghost(ctx, parent, bounds, frames, sx, sy, Math.cos(a), Math.sin(a), radius, i === 0),
      });
    }
  }

  update(tmod: number, x: number, y: number): boolean {
    this.t += tmod;
    let alive = false;
    for (const g of this.ghosts) {
      if (!g.ghost) {
        if (this.t >= g.delay) g.ghost = g.make();
        alive = true;
        continue;
      }
      if (g.ghost.update(tmod, x, y)) alive = true;
    }
    return alive;
  }

  destroy(): void {
    for (const g of this.ghosts) g.ghost?.destroy();
  }
}

/**
 * Fantôme qui rôde : il surgit du noir derrière le serpent, le poursuit avec un temps de
 * retard, tourne quelques instants autour de lui à la lisière de sa lumière, puis s'enfuit en
 * s'évanouissant. Il se déplace dans le terrain avec de l'inertie (pilotage par vitesse désirée).
 */
class Ghost implements Scare {
  private readonly g: Sprite;
  private readonly scale = (0.8 * 88) / GHOST_WIDTH;
  private phase: 'approach' | 'lurk' | 'leave' = 'approach';
  private t = 0;
  private phaseT = 0;
  private x: number;
  private y: number;
  private vx = 0;
  private vy = 0;
  private orbit = 0;
  private readonly orbitDir = random(2) === 0 ? 1 : -1;

  constructor(
    ctx: GameContext,
    parent: Container,
    private readonly bounds: Bounds,
    private readonly frames: readonly Texture[],
    sx: number,
    sy: number,
    hx: number,
    hy: number,
    /** Rayon où il rôde, autour de la lisière de la lueur du serpent. */
    private readonly radius: number,
    moan: boolean,
  ) {
    // Derrière le serpent (à l'opposé de sa direction), un peu de côté, dans le terrain.
    const side = (Math.random() - 0.5) * 140;
    this.x = this.clampX(sx - hx * 190 - hy * side);
    this.y = this.clampY(sy - hy * 190 + hx * side);
    this.g = new Sprite(frames[0]);
    this.g.anchor.set(0.5);
    this.g.scale.set(this.scale);
    this.g.alpha = 0;
    parent.addChild(this.g);
    if (moan) ctx.sound.play('sound_ghost');
  }

  update(tmod: number, sx: number, sy: number): boolean {
    this.t += tmod;
    this.phaseT += tmod;
    const dx = this.x - sx;
    const dy = this.y - sy;
    const dist = Math.hypot(dx, dy) || 1;
    let tx = 0;
    let ty = 0;
    let speed = 0;
    let steer = 0.05;
    if (this.phase === 'approach') {
      // Fonce vers le bord de la lumière, du côté où il se trouve.
      tx = sx + (dx / dist) * this.radius;
      ty = sy + (dy / dist) * this.radius;
      speed = 4.6;
      if (dist < this.radius + 14 || this.phaseT > 5 * S) this.next('lurk', Math.atan2(dy, dx));
    } else if (this.phase === 'lurk') {
      // Tourne autour du serpent en suivant ses déplacements.
      this.orbit += 0.04 * this.orbitDir * tmod;
      tx = sx + Math.cos(this.orbit) * this.radius;
      ty = sy + Math.sin(this.orbit) * this.radius;
      speed = 6;
      steer = 0.12;
      if (this.phaseT > 1.8 * S) this.next('leave');
    } else {
      // S'enfuit droit devant lui en s'évanouissant.
      tx = this.x + (dx / dist) * 100;
      ty = this.y + (dy / dist) * 100;
      speed = 5;
    }
    const ex = tx - this.x;
    const ey = ty - this.y;
    const el = Math.hypot(ex, ey) || 1;
    const want = Math.min(speed, el * 0.25);
    const k = Math.min(1, steer * tmod);
    this.vx += ((ex / el) * want - this.vx) * k;
    this.vy += ((ey / el) * want - this.vy) * k;
    this.x += this.vx * tmod;
    this.y += this.vy * tmod;

    // Il regarde dans le sens de sa course, se penche et flotte.
    if (Math.abs(this.vx) > 0.3) this.g.scale.x = this.vx > 0 ? this.scale : -this.scale;
    // Le drap ondule : la bande se joue en aller-retour (0 → 5 → 0), une image toutes les 5.
    const step = Math.floor(this.t / 5) % (2 * GHOST_FRAMES - 2);
    this.g.texture = this.frames[step < GHOST_FRAMES ? step : 2 * GHOST_FRAMES - 2 - step]!;
    this.g.rotation = Math.max(-0.3, Math.min(0.3, this.vx * 0.05));
    this.g.position.set(this.x, this.y + Math.sin(this.t * 0.09) * 4);
    const fadeIn = Math.min(1, this.t / (0.8 * S));
    const fadeOut = this.phase === 'leave' ? Math.max(0, 1 - this.phaseT / (1.2 * S)) : 1;
    // Plus il s'éloigne de la lueur du serpent, plus il se fond dans l'obscurité.
    const lit = Math.min(1, Math.max(0, (GHOST_FAR - dist) / (GHOST_FAR - GHOST_NEAR)));
    this.g.alpha = (GHOST_ALPHA_DARK + (GHOST_ALPHA_LIT - GHOST_ALPHA_DARK) * lit) * fadeIn * fadeOut;
    this.g.tint = mixTint(GHOST_TINT_DARK, 0xffffff, lit);
    return !(this.phase === 'leave' && fadeOut <= 0);
  }

  private next(phase: 'lurk' | 'leave', orbit = 0): void {
    this.phase = phase;
    this.phaseT = 0;
    this.orbit = orbit;
  }

  private clampX(x: number): number {
    return Math.min(this.bounds.right - 20, Math.max(this.bounds.left + 20, x));
  }

  private clampY(y: number): number {
    return Math.min(this.bounds.bottom - 20, Math.max(this.bounds.top + 20, y));
  }

  destroy(): void {
    this.g.destroy();
  }
}

/** Découpe une bande horizontale de `n` images en autant de textures. */
async function loadStrip(url: string, n: number): Promise<Texture[]> {
  const tex = await Assets.load<Texture>(assetUrl(url));
  const w = tex.width / n;
  return Array.from({ length: n }, (_, i) => new Texture({ source: tex.source, frame: new Rectangle(i * w, 0, w, tex.height) }));
}

/** Mélange de deux couleurs 0xRRGGBB (k = 0 : a, k = 1 : b). */
function mixTint(a: number, b: number, k: number): number {
  const ch = (sh: number) => Math.round(((a >> sh) & 255) + (((b >> sh) & 255) - ((a >> sh) & 255)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
