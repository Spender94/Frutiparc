import { COLOR_SNAKE_BORDER_DEFAULT, COLOR_SNAKE_DEFAULT, SNAKE_DEFAULT_LENGTH, SNAKE_DEFAULT_SPEED, SNAKE_DEFAULT_TURN } from './const';

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Un tronçon du corps tel que Snake.draw_queue le trace. */
export interface Segment {
  from: Point;
  ctrl: Point;
  to: Point;
  /** Rang depuis la queue (1) jusqu'à la tête (len). */
  rank: number;
  /** Largeur du trait de contour (le plus large, utilisé pour les collisions). */
  borderWidth: number;
  fillWidth: number;
  color: number;
  alpha: number;
}

/** Espacement du corps : un point de trajectoire tous les 5 px, un tronçon tous les 5 points. */
export const SNAKE_STEP = 5;
const STEP = SNAKE_STEP;
const BORDER_LINE = 8;
const FILL_LINE = 5;

/**
 * Port de snake3/Snake.as, sans l'affichage.
 *
 * Le corps n'est pas une suite de cases : c'est la trajectoire de la tête (`queue`),
 * tracée en courbes de plus en plus fines vers la queue. La collision d'origine faisait
 * un `hitTest` pixel sur ce dessin ; on la refait ici géométriquement (distance au tronçon).
 */
export class Snake {
  queue: Point[] = [];
  x: number;
  y: number;
  ang = 0;
  private oldAng = -100;
  private dx = 0;
  private dy = 0;
  private dist = 0;

  len = SNAKE_DEFAULT_LENGTH;
  speed = SNAKE_DEFAULT_SPEED;
  baseSpeed = 1;
  eatSpeed = 1;
  /** > 0 pendant la digestion : une bosse descend le long du corps. */
  eat = 0;
  deltaAng = SNAKE_DEFAULT_TURN;
  canMove = true;
  queueCollide = true;
  wallRebonds = false;
  color = COLOR_SNAKE_DEFAULT;
  borderColor = COLOR_SNAKE_BORDER_DEFAULT;
  alphaVal = 1;
  lastFruitId = 0;
  /** Ciseaux : rang du tronçon coloré (Snake.set_color), -1 = aucun. */
  colorQpos = -1;
  colorVal = 0;
  /** Potion violette : le corps ondule. */
  distort = false;
  distortVal = 0;
  /** Potion fuca : appelé quand la digestion se termine (le fruit ressort par la queue). */
  onDigested: ((tail: Point, fruitId: number) => void) | null = null;
  /** Point testé devant la tête (murs, corps, fruits). */
  colPt: Point;
  redraw = true;

  constructor(pos: Point) {
    this.x = pos.x;
    this.y = pos.y;
    this.colPt = { ...pos };
    for (let i = 0; i < 50; i++) this.queue.push(pos);
  }

  /** Échelle visuelle de la tête et du corps, qui grossit jusqu'à 7 tronçons. */
  get scale(): number {
    return Math.min(10, this.len + 3) / 10;
  }

  endQueuePos(delta: number): Point {
    return this.queue[Math.max(0, this.queue.length - this.len * STEP + delta)]!;
  }

  /**
   * Snake.move : avance la tête et teste la collision devant elle.
   * Renvoie true si le serpent percute un mur ou son propre corps.
   */
  move(bounds: Bounds, tmod: number): boolean {
    let hit = false;
    this.speed += tmod / 10000;

    if (this.eat > 0) {
      this.eat -= (this.eatSpeed * tmod) / 2;
      this.redraw = true;
      // <= 0 et non < 0 : à cadence parfaitement régulière, eat tombe pile sur 0.
      if (this.eat <= 0 && this.onDigested) {
        this.len--;
        this.onDigested(this.endQueuePos(0), this.lastFruitId);
      }
    }

    if (this.oldAng !== this.ang) {
      this.ang -= Math.trunc(this.ang / (Math.PI * 2)) * Math.PI * 2;
      this.oldAng = this.ang;
      this.dx = Math.cos(this.ang);
      this.dy = Math.sin(this.ang);
    }

    const speed = this.canMove ? this.speed * tmod * this.baseSpeed : 0;

    // On teste par pas de 5 px pour ne pas « traverser » le corps à grande vitesse.
    const ds = Math.min(10 + this.len, 18);
    const col = { x: this.x + this.dx * ds, y: this.y + this.dy * ds };
    let ncols = Math.trunc(speed / 5) + 1;
    const segments = this.queueCollide ? this.segments(false) : [];
    while (ncols > 0) {
      ncols--;
      const step = ncols > 0 ? 5 : speed % 5;
      col.x += this.dx * step;
      col.y += this.dy * step;
      if (this.queueCollide && hitsSegments(col, segments)) {
        hit = true;
        break;
      }
    }

    this.x += this.dx * speed;
    this.y += this.dy * speed;

    this.dist += speed / STEP;
    const cur = { x: this.x, y: this.y };
    while (this.dist >= 1) {
      this.dist--;
      this.queue.push(cur);
      this.redraw = true;
    }
    this.trimQueue();

    if (col.x < bounds.left || col.y < bounds.top || col.x > bounds.right || col.y > bounds.bottom) {
      if (this.wallRebonds) {
        if (col.x < bounds.left || col.x > bounds.right) this.dx *= -1;
        else this.dy *= -1;
        this.ang = Math.atan2(this.dy, this.dx);
      } else hit = true;
    }
    this.colPt = col;
    return hit;
  }

  /** Snake.add_queue : le serpent avale un fruit et s'allonge d'un tronçon. */
  addQueue(fruitId: number): void {
    this.lastFruitId = fruitId;
    this.queue.splice(0, Math.max(0, this.queue.length - this.len * STEP - 1));
    const p = this.queue[0]!;
    for (let i = 0; i < 10; i++) this.queue.unshift(p);
    this.len++;
    this.redraw = true;
    this.eat = Math.trunc(this.len - 1);
  }

  /** Snake.explode (partie logique) : retire un tronçon et renvoie sa position. */
  popTail(): Point {
    const pos = this.queue[Math.max(0, this.queue.length - this.len * STEP)]!;
    this.len--;
    this.redraw = true;
    return pos;
  }

  /** Snake.set_color : colore un tronçon (curseur des ciseaux). */
  setColor(qpos: number, color: number): void {
    if (qpos !== this.colorQpos) this.redraw = true;
    this.colorQpos = qpos;
    this.colorVal = color;
  }

  /** Snake.cut : les ciseaux retirent `qpos` tronçons côté queue. */
  cut(qpos: number): void {
    this.len -= qpos;
    this.redraw = true;
  }

  /** Snake.reverse (inverseur) : la queue devient la tête. */
  reverse(): void {
    let delta = -1;
    const p1 = this.endQueuePos(delta);
    let p2: Point;
    do {
      p2 = this.endQueuePos(delta++);
    } while (p1 === p2 && delta < 20);
    this.queue.splice(0, Math.max(0, this.queue.length - this.len * STEP - 1));
    this.queue.reverse();
    this.ang = Math.atan2(p1.y - p2.y, p1.x - p2.x);
    this.x = p1.x;
    this.y = p1.y;
    this.redraw = true;
  }

  /**
   * Snake.draw_queue : tronçons de la tête vers la queue.
   * `curved` reprend le chemin rapide d'origine (courbes) utilisé quand tmod < 1.7.
   * `time` (getTimer()/100) anime l'ondulation de la potion violette.
   */
  segments(curved = true, time = 0): Segment[] {
    const out: Segment[] = [];
    const q = this.queue;
    let n = q.length - 1;
    let prev = q[n]!;
    const s = (this.scale * 15) / this.len;
    const eating = this.eat > 0;
    for (let i = this.len; i > 0; i--) {
      let to = q[Math.max(0, n - STEP)]!;
      let ctrl = curved ? q[Math.max(0, n - 2)]! : midpoint(prev, to);
      if (this.distort) {
        const d = Math.cos(i + time) * Math.min(6, this.len - i) * this.distortVal;
        to = { x: to.x + d, y: to.y - d };
        ctrl = { x: ctrl.x + d, y: ctrl.y - d };
      }
      const bulge = eating ? Math.max(1, 2 - ((i - this.eat) * (i - this.eat)) / 2) : 1;
      const w = i * s * bulge;
      out.push({
        from: prev,
        ctrl,
        to,
        rank: i,
        borderWidth: w + BORDER_LINE,
        fillWidth: w + FILL_LINE,
        color: i === this.colorQpos ? this.colorVal : this.color,
        alpha: i === 1 ? this.alphaVal : 1,
      });
      prev = to;
      n -= STEP;
    }
    return out;
  }

  /** On ne garde que la trajectoire utile (le code d'origine la laissait grossir sans fin). */
  private trimQueue(): void {
    const keep = this.len * STEP + 60;
    if (this.queue.length > keep * 2) this.queue.splice(0, this.queue.length - keep);
  }
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function distToSegment(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  let t = len2 === 0 ? 0 : ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

export function hitsSegments(p: Point, segments: readonly Segment[]): boolean {
  for (const seg of segments) {
    if (distToSegment(p, seg.from, seg.to) <= seg.borderWidth / 2) return true;
  }
  return false;
}
