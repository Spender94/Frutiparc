import { random, type Rng } from '@frutiback/mt-engine';
import {
  type ArenaBomb,
  type ArenaBonus,
  applyBonus,
  BLACK_BOMB_DELAY,
  BLACK_BOMB_KILLS,
  BLACK_BOMB_RADIUS,
  BOMB_DELAY,
  BOMB_RADIUS,
  AURA_RADIUS,
  DEBUFF,
  DEBUFF_TICKS,
  DOUBLE_MUL,
  BONUS,
  type BonusHost,
  type FruitOptions,
  PILULE_SPEED,
  pickBonusId,
  POUPEE_PULL,
  POUPEE_RADIUS,
} from './bonuses';
import { type BotBrain, botInput, type BotView, makeBrain, think, THINK_EVERY } from './bots';
import type { ArenaConfig } from './config';
import { type ArenaFruit, commonSpecies, EAT_MARGIN, FRUIT_REACH_MAX, fruitEaten, fruitScore, fruitTarget, randomSpecies, speciesValue } from './fruits';
import { dist, distToSegment, type Point } from './geometry';
import { SpatialGrid } from './grid';
import { type ArenaInput, type ArenaSegment, ArenaSnake, NO_INPUT } from './snake';

/** Ce qui s'est passé pendant un pas : le client en tire sons, popups et effets. */
export type ArenaEvent =
  | { type: 'eat'; snake: number; kind: number; x: number; y: number; points: number }
  | { type: 'death'; snake: number; killer: number | null; length: number; x: number; y: number }
  | { type: 'bonus'; snake: number; bonusId: number; x: number; y: number }
  | { type: 'explosion'; x: number; y: number; black: boolean }
  | { type: 'blackBombReady'; snake: number }
  | { type: 'blackBombPlaced'; snake: number; x: number; y: number }
  | { type: 'spawn'; snake: number }
  /** Un fruit déplacé par le tonnerre ou un souffle : animé de (fromX, fromY) à (x, y) après `delay` pas. */
  | { type: 'fruitHop'; uid: number; fromX: number; fromY: number; x: number; y: number; delay: number; blast: boolean }
  /** Coup de tonnerre d'un événement saisonnier (éclairs et son côté client). */
  | { type: 'thunder' };

export class ArenaFullError extends Error {
  constructor() {
    super('Arène pleine');
  }
}

interface BodyRef {
  snake: ArenaSnake;
  seg: ArenaSegment;
}

/** Marge entre les murs et un serpent qui apparaît : son corps s'étend derrière lui. */
const SPAWN_WALL_MARGIN = 400;
const SPAWN_TRIES = 30;
/** Rayon ajouté aux recherches de tronçons : demi-tronçon + demi-épaisseur maximale. */
const BODY_MARGIN = 40;
const FRUIT_REFILL_PER_TICK = 20;
const BONUS_PICK_MARGIN = 15;
const FRUIT_WALL_MARGIN = 10;
const DEATH_JITTER = 10;
/** Sauts du tonnerre (px) et étalement des départs (pas). */
const RUMBLE_HOP_MIN = 15;
const RUMBLE_HOP_SPREAD = 25;
const RUMBLE_DELAY_MIN = 6;
const RUMBLE_DELAY_SPREAD = 10;
/** Souffle de la bombe noire : portée (× rayon) et distance de projection (px). */
const BLAST_REACH = 1.6;
const BLAST_HOP_MIN = 45;
const BLAST_HOP_SPREAD = 40;

/**
 * L'arène : serpents, fruits, bonus et bombes, avancés à pas fixe (1/40 s) par `tick`.
 * Rien d'autre que `tick`, `join` et `leave` ne fait évoluer l'état en jeu normal ; le client
 * (puis le serveur, au sous-projet 2) n'envoie que des ArenaInput.
 */
export class Arena implements BotView, BonusHost {
  readonly snakes = new Map<number, ArenaSnake>();
  fruits: ArenaFruit[] = [];
  bonuses: ArenaBonus[] = [];
  bombs: ArenaBomb[] = [];
  tickCount = 0;
  private nextUid = 1;
  private readonly bodyGrid: SpatialGrid<BodyRef>;
  private readonly fruitGrid: SpatialGrid<ArenaFruit>;
  private readonly brains = new Map<number, BotBrain>();
  /** Pas auxquels un bot doit réapparaître. */
  private botQueue: number[] = [];
  private events: ArenaEvent[] = [];
  /** Fruits mangés depuis la dernière reconstruction des grilles (la grille les contient encore). */
  private readonly eaten = new Set<number>();

  constructor(
    readonly cfg: ArenaConfig,
    readonly rng: Rng,
  ) {
    this.bodyGrid = new SpatialGrid(cfg.gridCell);
    this.fruitGrid = new SpatialGrid(cfg.gridCell);
    this.refillFruits(fruitTarget(cfg));
    for (let i = 0; i < cfg.targetPopulation; i++) this.spawnBot();
    this.rebuildGrids();
    this.events = [];
  }

  /**
   * Un joueur entre : il prend la place du bot le plus court si la population est atteinte.
   * `colorIndex` : couleur choisie par le serveur (0, le vert, hors ligne).
   */
  join(name: string, skinId: string | null = null, colorIndex = 0): number {
    if (this.snakes.size >= this.cfg.targetPopulation) {
      const bot = this.shortestBot();
      if (bot) this.kill(bot, null);
      else if (this.snakes.size >= this.cfg.capacity) throw new ArenaFullError();
    }
    return this.spawn(name, false, colorIndex, skinId).id;
  }

  /** Un joueur part : son serpent explose en fruits, un bot reprendra la place. */
  leave(id: number): void {
    const s = this.snakes.get(id);
    if (s) this.kill(s, null);
  }

  /**
   * Un pas. `inputs` : la touche de chaque joueur, ou une liste de touches (serveur en ligne : le
   * serpent fait un pas par touche reçue, aucun si sa touche n'est pas encore arrivée, deux pour
   * rattraper ; voir ArenaRoom).
   */
  tick(inputs: ReadonlyMap<number, ArenaInput | readonly ArenaInput[]>): ArenaEvent[] {
    this.tickCount++;
    this.applyAuras();
    for (const s of this.snakes.values()) {
      const given = s.isBot ? this.thinkBot(s) : (inputs.get(s.id) ?? NO_INPUT);
      for (const input of Array.isArray(given) ? given : [given as ArenaInput]) {
        if (input.drop && s.blackBomb) this.dropBlackBomb(s);
        const drop = s.step(input, s.hasEffect(BONUS.PILULE) ? PILULE_SPEED : 1);
        if (drop) this.spawnFruit(drop.x, drop.y, commonSpecies(this.rng), this.cfg.boostLoss, { dropped: true, owner: s.id });
      }
      s.tickEffects();
    }
    this.rebuildGrids();
    this.collisions();
    this.pullFruits();
    this.eatFruits();
    this.pickBonuses();
    this.tickBombs();
    this.maintainPopulation();
    this.refillFruits(Math.min(FRUIT_REFILL_PER_TICK, fruitTarget(this.cfg) - this.fruits.length));
    if (this.tickCount % this.cfg.bonusSpawnEvery === 0 && this.bonuses.length < this.cfg.maxBonuses) {
      const p = this.randomPos(FRUIT_WALL_MARGIN * 2);
      this.spawnBonus(p.x, p.y, pickBonusId(this.rng));
    }
    const out = this.events;
    this.events = [];
    return out;
  }

  /**
   * Déplace un fruit (saut au coup de tonnerre d'un événement), sans le laisser sortir de l'arène.
   * Pris en compte au pas suivant, quand les grilles sont reconstruites.
   */
  moveFruit(f: ArenaFruit, x: number, y: number): void {
    const m = FRUIT_WALL_MARGIN;
    f.x = Math.min(this.cfg.width - m, Math.max(m, x));
    f.y = Math.min(this.cfg.height - m, Math.max(m, y));
  }

  /** Coup de tonnerre (décidé par le serveur) : les clients jouent les éclairs et le son. */
  thunder(): void {
    this.events.push({ type: 'thunder' });
  }

  /** Grondement du tonnerre : chaque fruit saute de 15 à 40 px au hasard, départs étalés sur ~0,4 s. */
  rumble(): void {
    for (const f of this.fruits) {
      const a = this.rng() * Math.PI * 2;
      const d = RUMBLE_HOP_MIN + this.rng() * RUMBLE_HOP_SPREAD;
      this.hop(f, f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, RUMBLE_DELAY_MIN + random(RUMBLE_DELAY_SPREAD, this.rng), false);
    }
  }

  private hop(f: ArenaFruit, x: number, y: number, delay: number, blast: boolean): void {
    const fromX = f.x;
    const fromY = f.y;
    this.moveFruit(f, x, y);
    this.events.push({ type: 'fruitHop', uid: f.uid, fromX, fromY, x: f.x, y: f.y, delay, blast });
  }

  spawnFruit(x: number, y: number, kind: number, value: number, opts: FruitOptions = {}): ArenaFruit {
    const m = FRUIT_WALL_MARGIN;
    const f: ArenaFruit = {
      uid: this.nextUid++,
      kind,
      value,
      giant: opts.giant ?? false,
      dropped: opts.dropped ?? false,
      owner: opts.owner ?? 0,
      x: Math.min(this.cfg.width - m, Math.max(m, x)),
      y: Math.min(this.cfg.height - m, Math.max(m, y)),
    };
    this.fruits.push(f);
    return f;
  }

  spawnBonus(x: number, y: number, id: number): ArenaBonus {
    const b: ArenaBonus = { uid: this.nextUid++, id, x, y };
    this.bonuses.push(b);
    return b;
  }

  placeBomb(owner: number, x: number, y: number, black = false): void {
    this.bombs.push({ uid: this.nextUid++, owner, x, y, black, remaining: black ? BLACK_BOMB_DELAY : BOMB_DELAY });
  }

  /** Pose la bombe noire à la tête ; une élimination en attente peut aussitôt en rendre une. */
  private dropBlackBomb(s: ArenaSnake): void {
    s.blackBomb = false;
    this.placeBomb(s.id, s.x, s.y, true);
    this.events.push({ type: 'blackBombPlaced', snake: s.id, x: s.x, y: s.y });
    this.grantBlackBomb(s);
  }

  /** Bombe noire gagnée dès BLACK_BOMB_KILLS éliminations comptées, s'il n'en a pas déjà une. */
  private grantBlackBomb(s: ArenaSnake): void {
    if (s.blackBomb || s.bombProgress < BLACK_BOMB_KILLS) return;
    s.bombProgress -= BLACK_BOMB_KILLS;
    s.blackBomb = true;
    this.events.push({ type: 'blackBombReady', snake: s.id });
  }

  cutTail(s: ArenaSnake, n: number): void {
    for (let i = 0; i < n && s.len > 1; i++) {
      const p = s.tail();
      this.spawnFruit(p.x, p.y, commonSpecies(this.rng), this.cfg.deathFruitRatio, { dropped: true });
      s.len--;
    }
  }

  isBlocked(p: Point, self: ArenaSnake): boolean {
    const m = self.headWidth / 2;
    if (p.x < m || p.y < m || p.x > this.cfg.width - m || p.y > this.cfg.height - m) return true;
    return this.bodyHit(p, self, m + 5) !== null;
  }

  fruitsNear(p: Point, r: number): ArenaFruit[] {
    return this.fruitGrid.near(p.x, p.y, r).filter((f) => !this.eaten.has(f.uid) && dist(f, p) <= r);
  }
  bombsNear(p: Point, r: number): ArenaBomb[] {
    return this.bombs.filter((b) => dist(b, p) < r);
  }

  enemyHeadsNear(p: Point, r: number, self: ArenaSnake): Point[] {
    const out: Point[] = [];
    for (const s of this.snakes.values()) if (s !== self && dist(s, p) < r) out.push(s);
    return out;
  }


  private thinkBot(s: ArenaSnake): ArenaInput {
    let brain = this.brains.get(s.id);
    if (!brain) {
      brain = makeBrain(this.rng, s.ang);
      this.brains.set(s.id, brain);
    }
    if ((this.tickCount + s.id) % THINK_EVERY === 0) think(brain, s, this, this.rng);
    return botInput(brain, s, this.cfg.turn);
  }

  /** Tronçon d'un autre serpent touché par le point p (avec une marge éventuelle). */
  private bodyHit(p: Point, self: ArenaSnake, margin = 0): BodyRef | null {
    for (const ref of this.bodyGrid.near(p.x, p.y, BODY_MARGIN + margin)) {
      if (ref.snake === self) continue;
      if (distToSegment(p, ref.seg.from, ref.seg.to) <= ref.seg.borderWidth / 2 + margin) return ref;
    }
    return null;
  }

  /** Morts du pas, décidées toutes ensemble puis appliquées. */
  private collisions(): void {
    const dead = new Map<ArenaSnake, number | null>();
    for (const s of this.snakes.values()) {
      const c = s.colPoint();
      if (c.x < 0 || c.y < 0 || c.x > this.cfg.width || c.y > this.cfg.height) {
        dead.set(s, null);
        continue;
      }
      if (s.hasEffect(BONUS.POTION_BLEUE)) continue;
      const hit = this.bodyHit(c, s);
      if (!hit) continue;
      // Seul celui qui percute meurt (couper la route reste une tactique sûre) ; dans un vrai
      // face-à-face, chaque tête touche l'autre et les deux meurent au même pas.
      dead.set(s, hit.snake.id);
    }
    for (const [s, killer] of dead) this.kill(s, killer);
    if (dead.size > 0) this.rebuildGrids();
  }

  /** Inverseur et mélasse : les autres serpents à portée du porteur subissent l'effet (réarmé à chaque pas). */
  private applyAuras(): void {
    for (const c of this.snakes.values()) {
      const inverse = c.hasEffect(BONUS.INVERSEUR);
      const slow = c.hasEffect(BONUS.MELASSE);
      if (!inverse && !slow) continue;
      for (const o of this.snakes.values()) {
        if (o === c || dist(o, c) > AURA_RADIUS) continue;
        if (inverse) o.addEffect(DEBUFF.INVERSE, DEBUFF_TICKS);
        if (slow) o.addEffect(DEBUFF.LENT, DEBUFF_TICKS);
      }
    }
  }

  private pullFruits(): void {
    for (const s of this.snakes.values()) {
      if (!s.hasEffect(BONUS.POUPEE)) continue;
      for (const f of this.fruitsNear(s, POUPEE_RADIUS)) {
        const d = dist(f, s);
        if (d < 1) continue;
        const k = Math.min(POUPEE_PULL, d) / d;
        f.x += (s.x - f.x) * k;
        f.y += (s.y - f.y) * k;
      }
    }
  }

  private eatFruits(): void {
    for (const s of this.snakes.values()) {
      // Grille interrogée assez large pour le plus gros dessin ; `fruitEaten` tranche sur la silhouette.
      const near = this.fruitGrid.near(s.x, s.y, s.headWidth + EAT_MARGIN + FRUIT_REACH_MAX);
      for (const f of near) {
        if (this.eaten.has(f.uid) || !fruitEaten(s, s.headWidth, f)) continue;
        this.eaten.add(f.uid);
        s.grow(f.value);
        const points = fruitScore(f, s.id) * (s.hasEffect(BONUS.DOUBLE) ? DOUBLE_MUL : 1);
        s.score += points;
        this.events.push({ type: 'eat', snake: s.id, kind: f.kind, x: f.x, y: f.y, points });
      }
    }
    if (this.eaten.size > 0) this.fruits = this.fruits.filter((f) => !this.eaten.has(f.uid));
  }

  private pickBonuses(): void {
    if (this.bonuses.length === 0) return;
    for (const s of this.snakes.values()) {
      const r = s.headWidth + BONUS_PICK_MARGIN;
      const got = this.bonuses.filter((b) => dist(b, s) <= r);
      if (got.length === 0) continue;
      this.bonuses = this.bonuses.filter((b) => !got.includes(b));
      for (const b of got) {
        this.events.push({ type: 'bonus', snake: s.id, bonusId: b.id, x: b.x, y: b.y });
        applyBonus(this, s, b.id);
      }
    }
  }

  private tickBombs(): void {
    if (this.bombs.length === 0) return;
    for (const b of this.bombs) b.remaining--;
    const ready = this.bombs.filter((b) => b.remaining <= 0);
    if (ready.length === 0) return;
    this.bombs = this.bombs.filter((b) => b.remaining > 0);
    for (const b of ready) this.explode(b);
    this.rebuildGrids();
  }

  /**
   * Bombe : une tête dans le rayon meurt ; sinon, chaque tronçon dans le rayon part en fruit
   * et le serpent raccourcit d'autant (le corps reste d'un seul tenant).
   */
  private explode(b: ArenaBomb): void {
    this.events.push({ type: 'explosion', x: b.x, y: b.y, black: b.black });
    const radius = b.black ? BLACK_BOMB_RADIUS : BOMB_RADIUS;
    for (const s of [...this.snakes.values()]) {
      if ((s.id === b.owner && !b.black) || s.hasEffect(BONUS.POTION_BLEUE)) continue;
      if (dist(s, b) <= radius) {
        this.kill(s, b.owner);
        continue;
      }
      const hit = s.segments(false).filter((seg) => dist(seg.to, b) <= radius);
      for (const seg of hit) {
        this.spawnFruit(seg.to.x, seg.to.y, commonSpecies(this.rng), this.cfg.deathFruitRatio, { dropped: true });
      }
      s.len = Math.max(1, s.len - hit.length);
    }
    // Souffle de la bombe noire : les fruits alentour (restes compris) sont projetés vers l'extérieur.
    if (b.black) {
      const reach = radius * BLAST_REACH;
      for (const f of this.fruits) {
        if (dist(f, b) >= reach) continue;
        const a = Math.atan2(f.y - b.y, f.x - b.x) + (this.rng() - 0.5) * 0.5;
        const k = BLAST_HOP_MIN + this.rng() * BLAST_HOP_SPREAD;
        this.hop(f, f.x + Math.cos(a) * k, f.y + Math.sin(a) * k, random(3, this.rng), true);
      }
    }
  }

  private kill(s: ArenaSnake, killer: number | null): void {
    if (!this.snakes.delete(s.id)) return;
    this.brains.delete(s.id);
    this.events.push({ type: 'death', snake: s.id, killer, length: s.len, x: s.x, y: s.y });
    if (killer !== null && killer !== s.id) {
      const k = this.snakes.get(killer);
      if (k) {
        k.kills++;
        // Plus de bombe noire gagnée aux éliminations : elle sanctionnait surtout son poseur.
      }
    }
    for (const seg of s.segments(false)) {
      const x = seg.to.x + (this.rng() - 0.5) * DEATH_JITTER;
      const y = seg.to.y + (this.rng() - 0.5) * DEATH_JITTER;
      this.spawnFruit(x, y, commonSpecies(this.rng), this.cfg.deathFruitRatio, { dropped: true });
    }
  }

  /** Les bots comblent la population après un délai ; jamais au-delà de la cible. */
  private maintainPopulation(): void {
    const ready = this.botQueue.filter((t) => t <= this.tickCount).length;
    this.botQueue = this.botQueue.filter((t) => t > this.tickCount);
    for (let i = 0; i < ready && this.snakes.size < this.cfg.targetPopulation; i++) this.spawnBot();
    while (this.snakes.size + this.botQueue.length < this.cfg.targetPopulation) {
      this.botQueue.push(this.tickCount + this.cfg.botRespawnDelay);
    }
  }

  private shortestBot(): ArenaSnake | null {
    let best: ArenaSnake | null = null;
    for (const s of this.snakes.values()) if (s.isBot && (!best || s.len < best.len)) best = s;
    return best;
  }

  private spawnBot(): ArenaSnake {
    const names = this.cfg.botNames;
    const name = names.length > 0 ? names[random(names.length, this.rng)]! : 'bot';
    const n = this.cfg.colors.length;
    return this.spawn(name, true, n > 1 ? 1 + random(n - 1, this.rng) : 0, null);
  }

  private spawn(name: string, isBot: boolean, colorIndex: number, skinId: string | null): ArenaSnake {
    const pos = this.findFreeSpot();
    // Tourné vers le centre : le corps s'étend vers le mur le plus proche, loin des autres.
    const ang = Math.atan2(this.cfg.height / 2 - pos.y, this.cfg.width / 2 - pos.x);
    const s = new ArenaSnake(this.cfg, { id: this.nextUid++, name, isBot, colorIndex, pos, ang, skinId });
    this.snakes.set(s.id, s);
    this.events.push({ type: 'spawn', snake: s.id });
    return s;
  }

  /** Endroit sans corps à moins de spawnClearance ; à défaut, le moins encombré des essais. */
  private findFreeSpot(): Point {
    const margin = Math.min(SPAWN_WALL_MARGIN, this.cfg.width / 4, this.cfg.height / 4);
    let best = this.randomPos(margin);
    let bestD = -1;
    for (let i = 0; i < SPAWN_TRIES; i++) {
      const p = this.randomPos(margin);
      const d = this.clearance(p, this.cfg.spawnClearance);
      if (d >= this.cfg.spawnClearance) return p;
      if (d > bestD) {
        best = p;
        bestD = d;
      }
    }
    return best;
  }

  /** Distance au tronçon le plus proche, plafonnée à r (parcourt tous les serpents : rare). */
  private clearance(p: Point, r: number): number {
    let d = r;
    for (const s of this.snakes.values()) {
      for (const seg of s.segments(false)) d = Math.min(d, distToSegment(p, seg.from, seg.to));
    }
    return d;
  }

  private randomPos(margin: number): Point {
    return {
      x: margin + this.rng() * (this.cfg.width - margin * 2),
      y: margin + this.rng() * (this.cfg.height - margin * 2),
    };
  }

  private refillFruits(n: number): void {
    for (let i = 0; i < n; i++) {
      const p = this.randomPos(FRUIT_WALL_MARGIN * 2);
      const kind = randomSpecies(this.rng);
      this.spawnFruit(p.x, p.y, kind, speciesValue(kind));
    }
  }

  private rebuildGrids(): void {
    this.bodyGrid.clear();
    this.fruitGrid.clear();
    this.eaten.clear();
    for (const s of this.snakes.values()) {
      for (const seg of s.segments(false)) {
        this.bodyGrid.insert((seg.from.x + seg.to.x) / 2, (seg.from.y + seg.to.y) / 2, { snake: s, seg });
      }
    }
    for (const f of this.fruits) this.fruitGrid.insert(f.x, f.y, f);
  }
}
