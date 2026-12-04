import { describe, expect, it } from 'vitest';
import { Snake, type Bounds } from './snake';

const bounds: Bounds = { left: 10, top: 60, right: 690, bottom: 470 };

function run(snake: Snake, frames: number, onFrame?: (i: number) => void): boolean {
  for (let i = 0; i < frames; i++) {
    onFrame?.(i);
    if (snake.move(bounds, 1)) return true;
  }
  return false;
}

describe('Snake', () => {
  it('avance tout droit sans collision au départ', () => {
    const s = new Snake({ x: 60, y: 110 });
    s.ang = Math.PI / 4;
    expect(run(s, 20)).toBe(false);
    expect(s.x).toBeGreaterThan(60);
    expect(s.y).toBeGreaterThan(110);
  });

  it('meurt contre un mur', () => {
    const s = new Snake({ x: 60, y: 110 });
    s.ang = Math.PI; // vers la gauche
    expect(run(s, 40)).toBe(true);
  });

  it('rebondit au lieu de mourir avec wallRebonds', () => {
    // En biais : un rebond perpendiculaire renverrait la tête dans le corps (comme dans l'original).
    const s = new Snake({ x: 60, y: 300 });
    s.ang = (3 * Math.PI) / 4;
    s.wallRebonds = true;
    expect(run(s, 40)).toBe(false);
    expect(Math.cos(s.ang)).toBeGreaterThan(0);
  });

  it('se mord la queue en tournant en rond serré', () => {
    const s = new Snake({ x: 350, y: 260 });
    for (let i = 0; i < 12; i++) s.addQueue(1);
    s.eat = 0;
    // Virage maximal permanent : cercle de rayon ~26 px, plus petit que le serpent.
    expect(run(s, 400, () => (s.ang += s.deltaAng))).toBe(true);
  });

  it('ne se mord pas en ligne droite même long', () => {
    const s = new Snake({ x: 30, y: 265 });
    for (let i = 0; i < 20; i++) s.addQueue(1);
    s.ang = 0;
    expect(run(s, 150)).toBe(false);
  });

  it('s’allonge en mangeant et rétrécit en explosant', () => {
    const s = new Snake({ x: 100, y: 100 });
    s.addQueue(42);
    expect(s.len).toBe(4);
    expect(s.lastFruitId).toBe(42);
    expect(s.eat).toBe(3);
    s.popTail();
    expect(s.len).toBe(3);
  });

  it('produit un tronçon par unité de longueur, plus large vers la tête', () => {
    const s = new Snake({ x: 100, y: 100 });
    run(s, 30);
    const segs = s.segments();
    expect(segs).toHaveLength(3);
    expect(segs[0]!.rank).toBe(3);
    expect(segs[0]!.borderWidth).toBeGreaterThan(segs[2]!.borderWidth);
  });

  it('colore le tronçon visé par les ciseaux puis coupe', () => {
    const s = new Snake({ x: 100, y: 100 });
    for (let i = 0; i < 5; i++) s.addQueue(1);
    s.setColor(2, 0xff0000);
    const segs = s.segments();
    expect(segs.find((g) => g.rank === 2)!.color).toBe(0xff0000);
    expect(segs.find((g) => g.rank === 3)!.color).toBe(s.color);
    s.cut(2);
    expect(s.len).toBe(6);
  });

  it('inverse le sens du serpent (inverseur)', () => {
    const s = new Snake({ x: 100, y: 265 });
    for (let i = 0; i < 6; i++) s.addQueue(1);
    s.ang = 0;
    run(s, 60);
    const headX = s.x;
    s.reverse();
    expect(s.x).toBeLessThan(headX);
    expect(Math.cos(s.ang)).toBeLessThan(0);
  });

  it('régurgite le fruit en fin de digestion (potion fuca)', () => {
    const s = new Snake({ x: 100, y: 265 });
    s.ang = 0;
    const out: number[] = [];
    s.onDigested = (_p, id) => out.push(id);
    s.addQueue(77);
    run(s, 20);
    expect(out).toEqual([77]);
    expect(s.len).toBe(3);
  });
});
