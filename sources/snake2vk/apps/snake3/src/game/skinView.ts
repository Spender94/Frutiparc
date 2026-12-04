import { Container, Graphics, Mesh, MeshGeometry, Sprite } from 'pixi.js';
import type { Skin } from './skins';
import type { Point, Segment, Snake } from './snake';

/** Ce que le ruban doit savoir d'un serpent : celui du mode solo ou celui de l'arène. */
export type SkinnableSnake = Pick<Snake, 'color' | 'alphaVal' | 'colorQpos'> & {
  segments(curved: boolean, time: number): Segment[];
};

/** Subdivisions de chaque tronçon courbe : assez pour une courbe lisse, sans trop de sommets. */
const STEPS = 4;

/**
 * Corps habillé d'un skin : un ruban texturé qui suit la trajectoire du serpent, avec la
 * même largeur variable que le dessin d'origine (contour compris), et un bout de queue.
 * La texture (une période du motif) se répète le long du ruban.
 */
export class SkinnedBody extends Container {
  private readonly geometry: MeshGeometry;
  private readonly mesh: Mesh<MeshGeometry>;
  private readonly tail: Sprite | null;
  /** Repère des ciseaux (tronçon visé), dessiné par-dessus la texture. */
  private readonly marker = new Graphics();

  constructor(private readonly skin: Skin) {
    super();
    this.geometry = new MeshGeometry({
      positions: new Float32Array(8),
      uvs: new Float32Array(8),
      indices: new Uint32Array(6),
    });
    // Rendu hors lot : le regroupement des meshes casserait la répétition de la texture.
    this.geometry.batchMode = 'no-batch';
    this.mesh = new Mesh({ geometry: this.geometry, texture: skin.body });
    this.tail = skin.tail ? new Sprite(skin.tail) : null;
    if (this.tail) {
      this.tail.anchor.set(skin.tailOverlap, 0.5);
      this.addChild(this.tail);
    }
    this.addChild(this.mesh, this.marker);
  }

  draw(snake: SkinnableSnake, curved: boolean, time: number): void {
    const segs = snake.segments(curved, time);
    this.marker.clear();
    if (segs.length === 0) {
      this.visible = false;
      return;
    }
    this.visible = true;

    // Points de la trajectoire, de la tête vers la queue, avec leur largeur.
    const pts: Point[] = [segs[0]!.from];
    const widths: number[] = [segs[0]!.borderWidth];
    let prevW = segs[0]!.borderWidth;
    for (const s of segs) {
      for (let k = 1; k <= STEPS; k++) {
        const t = k / STEPS;
        const p = curved ? quad(s.from, s.ctrl, s.to, t) : lerp(s.from, s.to, t);
        pts.push(p);
        widths.push(prevW + (s.borderWidth - prevW) * t);
      }
      prevW = s.borderWidth;
    }

    // Sans embout, le dernier tronçon s'affine en pointe arrondie, comme le serpent d'origine.
    const n = pts.length;
    if (!this.tail) {
      for (let k = 0; k <= STEPS; k++) {
        const i = n - 1 - k;
        if (i <= 0) break;
        const f = k / STEPS;
        widths[i] = widths[i]! * (0.25 + 0.75 * Math.sqrt(f));
      }
    }

    // Ruban : deux sommets par point, de part et d'autre de la trajectoire.
    const pos = new Float32Array(n * 4);
    const uvs = new Float32Array(n * 4);
    const idx = new Uint32Array((n - 1) * 6);
    // Longueur d'une période du motif : proportionnelle à l'épaisseur près de la tête.
    const period = widths[0]! * this.skin.bodyAspect;
    let dist = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i]!;
      const a = pts[Math.max(0, i - 1)]!;
      const b = pts[Math.min(n - 1, i + 1)]!;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      if (i > 0) dist += Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y);
      const h = widths[i]! / 2;
      pos.set([p.x - dy * h, p.y + dx * h, p.x + dy * h, p.y - dx * h], i * 4);
      // Motif ancré à la tête : les rayures avancent avec le serpent au lieu de glisser dessus.
      const u = dist / period;
      uvs.set([u, 0, u, 1], i * 4);
      if (i < n - 1) {
        const v = i * 2;
        idx.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6);
      }
    }
    this.geometry.positions = pos;
    this.geometry.uvs = uvs;
    this.geometry.indices = idx;

    // Couleurs d'effet : invincibilité (potion bleue) et queue qui s'efface (potion verte).
    const normal = snake.color === 0x009900;
    this.mesh.tint = normal ? 0xffffff : 0x9fc4ff;
    this.mesh.alpha = this.skin.alpha * (normal ? 1 : 0.75);
    // Bout de queue (si le skin en a un), orienté dans le prolongement du corps.
    if (this.tail) {
      const last = pts[n - 1]!;
      const before = pts[Math.max(0, n - 3)]!;
      this.tail.alpha = snake.alphaVal;
      this.tail.position.set(last.x, last.y);
      this.tail.rotation = Math.atan2(last.y - before.y, last.x - before.x);
      this.tail.scale.set(Math.max(widths[n - 1]!, 6) / this.skin.tailTube);
    }

    // Ciseaux : le tronçon visé est cerclé de rouge.
    const cut = snake.colorQpos > 0 ? segs.find((s) => s.rank === snake.colorQpos) : undefined;
    if (cut) {
      this.marker.moveTo(cut.from.x, cut.from.y).quadraticCurveTo(cut.ctrl.x, cut.ctrl.y, cut.to.x, cut.to.y);
      this.marker.stroke({ width: cut.borderWidth + 4, color: cut.color, alpha: 0.55, cap: 'round' });
    }
  }
}

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function quad(a: Point, c: Point, b: Point, t: number): Point {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}
