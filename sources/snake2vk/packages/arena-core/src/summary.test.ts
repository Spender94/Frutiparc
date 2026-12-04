import { describe, expect, it } from 'vitest';
import { arenaConfig } from './config';
import { ArenaSnake } from './snake';
import { boardSummary, heatBytes, heatGrid, heatLevels } from './summary';

describe('heatGrid', () => {
  it('additionne la valeur des fruits par case', () => {
    const fruits = [
      { x: 10, y: 10, value: 1 },
      { x: 50, y: 90, value: 0.5 },
      { x: 150, y: 150, value: 3 },
    ];
    const g = heatGrid(fruits, 200, 200, 2);
    expect([...g]).toEqual([1.5, 0, 0, 3]);
  });

  it('range les fruits du bord dans la dernière case', () => {
    const g = heatGrid([{ x: 200, y: 200, value: 1 }], 200, 200, 2);
    expect(g[3]).toBe(1);
  });
});

describe('heatLevels', () => {
  /** Grille 12 × 12 remplie d'une valeur de fond, avec des cases modifiées. */
  function grid(base: number, cells: Record<number, number> = {}): Float32Array {
    const g = new Float32Array(144).fill(base);
    for (const [i, v] of Object.entries(cells)) g[Number(i)] = v;
    return g;
  }

  it('reste éteinte sur des fruits répartis, même avec un fruit rare isolé', () => {
    const levels = heatLevels(grid(1, { 40: 4 }), 12);
    expect([...levels].every((v) => v === 0)).toBe(true);
  });

  it("allume un festin (tas de fruits sur plusieurs cases) à pleine intensité en son centre", () => {
    const levels = heatLevels(grid(1, { 65: 20, 66: 20, 77: 20, 78: 20 }), 12);
    expect(levels[65]).toBe(1);
    expect(levels[0]).toBe(0);
  });
});

function snake(id: number, len: number, isBot = true): ArenaSnake {
  const s = new ArenaSnake(arenaConfig(), { id, name: `s${id}`, isBot, colorIndex: id % 7, pos: { x: 500, y: 500 }, ang: 0 });
  s.len = len;
  return s;
}

describe('boardSummary', () => {
  it('top trié par points puis longueur, place du joueur, humains et bots comptés', () => {
    const all = [snake(1, 30), snake(2, 50, false), ...Array.from({ length: 12 }, (_, i) => snake(10 + i, 20 - i))];
    const b = boardSummary(all, 21, 10);
    expect(b.top.map((e) => e.id).slice(0, 2)).toEqual([2, 1]);
    expect(b.top).toHaveLength(10);
    expect(b.me).toEqual({ rank: 14, entry: { id: 21, name: 's21', len: 9, score: 0, colorIndex: 0, isBot: true } });
    expect(b.humans).toBe(1);
    expect(b.bots).toBe(13);
  });

  it('pas de place sans joueur', () => {
    expect(boardSummary([snake(1, 10)], null).me).toBeNull();
  });
});

describe('heatBytes', () => {
  it('niveaux de heatLevels ramenés à 0..255', () => {
    const bytes = heatBytes([{ x: 10, y: 10, value: 50 }], 240, 240, 24);
    expect(bytes).toHaveLength(24 * 24);
    expect(Math.max(...bytes)).toBe(255);
  });
});

describe('boardSummary par points', () => {
  it('un serpent plus court mais plus riche en points passe devant', () => {
    const long = snake(1, 50);
    const rich = snake(2, 12);
    rich.score = 800;
    const b = boardSummary([long, rich], 1);
    expect(b.top.map((e) => e.id)).toEqual([2, 1]);
    expect(b.top[0]).toMatchObject({ id: 2, score: 800, len: 12 });
    expect(b.me).toMatchObject({ rank: 2 });
  });
  it('à points égaux, le plus long passe devant', () => {
    expect(boardSummary([snake(1, 20), snake(2, 30)], 1).top.map((e) => e.id)).toEqual([2, 1]);
  });
});
