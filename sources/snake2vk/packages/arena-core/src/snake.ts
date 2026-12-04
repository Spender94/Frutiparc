import { DEBUFF, MELASSE_SPEED } from './bonuses';
import type { ArenaConfig, SnakeColors } from './config';
import type { Point } from './geometry';

/** Un point de trajectoire tous les 5 px, un tronçon tous les 5 points (comme snake3/Snake.as). */
export const STEP = 5;

/** Tout ce qu'un joueur (ou un bot) décide à chaque pas. C'est aussi ce que le réseau transportera. */
export interface ArenaInput {
  turn: -1 | 0 | 1;
  boost: boolean;
  /** Poser la bombe noire, si le serpent en a une. */
  drop?: boolean;
}

export const NO_INPUT: ArenaInput = { turn: 0, boost: false };

/** Même forme que le Segment du mode solo, pour réutiliser son dessin et ses skins. */
export interface ArenaSegment {
  from: Point;
  ctrl: Point;
  to: Point;
  /** Rang depuis la queue (1) jusqu'à la tête (len). */
  rank: number;
  borderWidth: number;
  fillWidth: number;
  color: number;
  alpha: number;
}

/** Effet de bonus en cours (id d'origine du bonus, pas restants). */
export interface ActiveEffect {
  id: number;
  remaining: number;
}

export interface SnakeInit {
  id: number;
  name: string;
  isBot: boolean;
  colorIndex: number;
  pos: Point;
  ang: number;
  skinId?: string | null;
}

/** État d'un serpent sans sa trajectoire : ce que le serveur envoie pour recaler la prédiction. */
export interface SnakeState {
  x: number;
  y: number;
  ang: number;
  len: number;
  growth: number;
  travel: number;
  boostTicks: number;
  boosting: boolean;
  kills: number;
  blackBomb: boolean;
  bombProgress: number;
  effects: ActiveEffect[];
}

/**
 * Serpent de l'arène : reprend la géométrie de snake3/Snake.as (trajectoire de la tête, tronçons
 * de plus en plus fins vers la queue) sans les particularités du mode solo, avec une épaisseur
 * qui grandit avec la longueur et une accélération qui coûte de la longueur.
 */
export class ArenaSnake {
  readonly id: number;
  readonly name: string;
  readonly isBot: boolean;
  readonly colorIndex: number;
  readonly skinId: string | null;
  x = 0;
  y = 0;
  ang = 0;
  len: number;
  /** Points marqués avec les fruits (classement de l'arène). Repart de zéro à chaque nouveau serpent. */
  score = 0;
  /** Croissance en attente : un tronçon de plus à chaque unité accumulée. */
  growth = 0;
  boosting = false;
  /** Adversaires tués (collision sur son corps ou bombe posée). */
  kills = 0;
  /** Bombe noire en réserve (une au plus), et éliminations comptées vers la prochaine. */
  blackBomb = false;
  bombProgress = 0;
  effects: ActiveEffect[] = [];
  /** Trajectoire de la tête, du plus ancien point au plus récent, espacés de STEP px. */
  queue: Point[] = [];
  /** Distance parcourue depuis le dernier point de trajectoire. */
  private travel = 0;
  private boostTicks = 0;

  constructor(
    private readonly cfg: ArenaConfig,
    init: SnakeInit,
  ) {
    this.id = init.id;
    this.name = init.name;
    this.isBot = init.isBot;
    this.colorIndex = init.colorIndex;
    this.skinId = init.skinId ?? null;
    this.len = cfg.startLength;
    this.placeAt(init.pos, init.ang);
  }

  /** Pose le serpent en ligne droite derrière sa tête (apparition, tests). */
  placeAt(pos: Point, ang: number): void {
    this.x = pos.x;
    this.y = pos.y;
    this.ang = ang;
    this.travel = 0;
    this.queue = [];
    for (let i = this.len * STEP; i >= 0; i--) {
      this.queue.push({ x: pos.x - Math.cos(ang) * i * STEP, y: pos.y - Math.sin(ang) * i * STEP });
    }
  }

  state(): SnakeState {
    return {
      x: this.x,
      y: this.y,
      ang: this.ang,
      len: this.len,
      growth: this.growth,
      travel: this.travel,
      boostTicks: this.boostTicks,
      boosting: this.boosting,
      kills: this.kills,
      blackBomb: this.blackBomb,
      bombProgress: this.bombProgress,
      effects: this.effects.map((e) => ({ ...e })),
    };
  }

  /** Reprend un état reçu du serveur ; la trajectoire déjà tracée est gardée. */
  restore(s: SnakeState): void {
    this.x = s.x;
    this.y = s.y;
    this.ang = s.ang;
    this.len = s.len;
    this.growth = s.growth;
    this.travel = s.travel;
    this.boostTicks = s.boostTicks;
    this.boosting = s.boosting;
    this.kills = s.kills;
    this.blackBomb = s.blackBomb;
    this.bombProgress = s.bombProgress;
    this.effects = s.effects.map((e) => ({ ...e }));
  }

  /**
   * Amène la tête en (x, y) en complétant la trajectoire tous les STEP px, comme `step` : sert aux
   * serpents reçus du serveur, dont on ne connaît que la tête.
   */
  followTo(x: number, y: number): void {
    const dx = x - this.x;
    const dy = y - this.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) return;
    const ux = dx / d;
    const uy = dy / d;
    this.x = x;
    this.y = y;
    this.travel += d;
    while (this.travel >= STEP) {
      this.travel -= STEP;
      this.queue.push({ x: x - ux * this.travel, y: y - uy * this.travel });
    }
    this.trim();
  }

  /** Un point de trajectoire sur STEP (un par tronçon), de la queue à la tête : le corps envoyé sur le réseau. */
  bodySamples(): Point[] {
    const q = this.queue;
    const out: Point[] = [];
    const start = Math.max(0, q.length - 1 - this.len * STEP);
    let i = start;
    for (; i < q.length; i += STEP) out.push({ x: q[i]!.x, y: q[i]!.y });
    if (i - STEP !== q.length - 1) out.push({ x: q[q.length - 1]!.x, y: q[q.length - 1]!.y });
    return out;
  }

  /** Reconstruit la trajectoire à partir de `bodySamples` (points intermédiaires en ligne droite). */
  setBody(samples: readonly Point[]): void {
    this.queue = [];
    for (let i = 0; i < samples.length; i++) {
      const a = samples[i]!;
      this.queue.push({ x: a.x, y: a.y });
      const b = samples[i + 1];
      if (!b) break;
      for (let k = 1; k < STEP; k++) this.queue.push({ x: a.x + ((b.x - a.x) * k) / STEP, y: a.y + ((b.y - a.y) * k) / STEP });
    }
    this.travel = 0;
  }

  private get colors(): SnakeColors {
    return this.cfg.colors[this.colorIndex] ?? this.cfg.colors[0]!;
  }

  get color(): number {
    return this.colors.color;
  }

  get borderColor(): number {
    return this.colors.border;
  }

  /** Largeur du tronçon de tête, hors contour : 15 px au départ, 45 px au plus. */
  get headWidth(): number {
    return Math.min(this.cfg.headWidthMax, this.cfg.headWidthMin + 2 * Math.sqrt(this.len));
  }

  get canBoost(): boolean {
    return this.len > this.cfg.minBoostLength;
  }

  /** Point testé devant la tête (murs, corps des autres), comme `colPt` du mode solo. */
  colPoint(): Point {
    const d = this.headWidth * 0.7;
    return { x: this.x + Math.cos(this.ang) * d, y: this.y + Math.sin(this.ang) * d };
  }

  /** Bout de la queue. */
  tail(): Point {
    return this.queue[Math.max(0, this.queue.length - 1 - this.len * STEP)]!;
  }

  /**
   * Un pas : virage, accélération (qui coûte de la longueur), avance.
   * Renvoie l'endroit où lâcher un petit fruit quand l'accélération vient de coûter un morceau.
   */
  step(input: ArenaInput, speedMul = 1): Point | null {
    // Auras d'adversaires : virages inversés (inverseur), vitesse réduite et sans accélération (mélasse).
    const slowed = this.hasEffect(DEBUFF.LENT);
    const turn = this.hasEffect(DEBUFF.INVERSE) ? -input.turn : input.turn;
    const a = this.ang + turn * this.cfg.turn;
    this.ang = Math.atan2(Math.sin(a), Math.cos(a));

    this.boosting = input.boost && this.canBoost && !slowed;
    let drop: Point | null = null;
    if (this.boosting) {
      this.boostTicks++;
      if (this.boostTicks % this.cfg.boostLossEvery === 0) {
        drop = { ...this.tail() };
        this.shrink(this.cfg.boostLoss);
      }
    } else this.boostTicks = 0;

    const speed = this.cfg.speed * speedMul * (slowed ? MELASSE_SPEED : 1) * (this.boosting ? this.cfg.boostMul : 1);
    const dx = Math.cos(this.ang);
    const dy = Math.sin(this.ang);
    this.x += dx * speed;
    this.y += dy * speed;
    // Points répartis le long du déplacement : à grande vitesse, le corps reste régulier.
    this.travel += speed;
    while (this.travel >= STEP) {
      this.travel -= STEP;
      this.queue.push({ x: this.x - dx * this.travel, y: this.y - dy * this.travel });
    }
    this.trim();
    return drop;
  }

  grow(amount: number): void {
    this.growth += amount;
    while (this.growth >= 1) {
      this.growth -= 1;
      this.len++;
    }
  }

  shrink(amount: number): void {
    this.growth -= amount;
    while (this.growth < 0 && this.len > 1) {
      this.growth += 1;
      this.len--;
    }
    if (this.growth < 0) this.growth = 0;
  }

  /** Ajoute un effet, ou le prolonge s'il est déjà actif. */
  addEffect(id: number, ticks: number): void {
    const e = this.effects.find((x) => x.id === id);
    if (e) e.remaining = Math.max(e.remaining, ticks);
    else this.effects.push({ id, remaining: ticks });
  }

  hasEffect(id: number): boolean {
    return this.effects.some((e) => e.id === id);
  }

  tickEffects(): void {
    for (const e of this.effects) e.remaining--;
    this.effects = this.effects.filter((e) => e.remaining > 0);
  }

  /**
   * Tronçons de la tête vers la queue (Snake.segments). `curved` donne les points de contrôle
   * des courbes pour le dessin ; les collisions utilisent des segments droits.
   */
  segments(curved = true): ArenaSegment[] {
    const out: ArenaSegment[] = [];
    const q = this.queue;
    let n = q.length - 1;
    let prev: Point = { x: this.x, y: this.y };
    const hw = this.headWidth;
    for (let i = this.len; i > 0; i--) {
      const to = q[Math.max(0, n - STEP)]!;
      const ctrl = curved ? q[Math.max(0, n - 2)]! : { x: (prev.x + to.x) / 2, y: (prev.y + to.y) / 2 };
      const w = hw * (0.35 + (0.65 * i) / this.len);
      out.push({
        from: prev,
        ctrl,
        to,
        rank: i,
        borderWidth: w + this.cfg.borderLine,
        fillWidth: w + this.cfg.fillLine,
        color: this.color,
        alpha: 1,
      });
      prev = to;
      n -= STEP;
    }
    return out;
  }

  /** On ne garde que la trajectoire utile. */
  private trim(): void {
    const keep = this.len * STEP + 60;
    if (this.queue.length > keep * 2) this.queue.splice(0, this.queue.length - keep);
  }
}
