import type { ArenaSnake } from './snake';

/** Lignes du classement affichées. */
export const BOARD_SIZE = 10;
/** Côté de la grille de la carte de chaleur. */
export const HEAT_CELLS = 24;

/** Une ligne du classement. */
export interface BoardEntry {
  id: number;
  name: string;
  len: number;
  /** Points marqués avec les fruits : le critère du classement. */
  score: number;
  colorIndex: number;
  isBot: boolean;
}

/** Classement d'une arène vu par un joueur : top, sa place, et qui joue. */
export interface BoardSummary {
  top: BoardEntry[];
  /** Place du joueur (1 = premier) et sa ligne ; null s'il n'a pas de serpent. */
  me: { rank: number; entry: BoardEntry } | null;
  humans: number;
  bots: number;
}

export function boardSummary(snakes: Iterable<ArenaSnake>, playerId: number | null, size = BOARD_SIZE): BoardSummary {
  // Classé aux points ; à points égaux, le plus long, puis le plus ancien.
  const sorted = [...snakes].sort((a, b) => b.score - a.score || b.len - a.len || a.id - b.id);
  const entry = (s: ArenaSnake): BoardEntry => ({ id: s.id, name: s.name, len: s.len, score: s.score, colorIndex: s.colorIndex, isBot: s.isBot });
  const i = playerId === null ? -1 : sorted.findIndex((s) => s.id === playerId);
  let humans = 0;
  for (const s of sorted) if (!s.isBot) humans++;
  return {
    top: sorted.slice(0, size).map(entry),
    me: i < 0 ? null : { rank: i + 1, entry: entry(sorted[i]!) },
    humans,
    bots: sorted.length - humans,
  };
}

/**
 * Carte de chaleur de la mini-carte : valeur totale des fruits par case, sur une grille n × n
 * qui couvre l'arène (ligne par ligne, de haut en bas).
 */
export function heatGrid(
  fruits: Iterable<{ x: number; y: number; value: number }>,
  width: number,
  height: number,
  n: number,
): Float32Array {
  const grid = new Float32Array(n * n);
  for (const f of fruits) {
    const cx = Math.min(n - 1, Math.max(0, Math.floor((f.x / width) * n)));
    const cy = Math.min(n - 1, Math.max(0, Math.floor((f.y / height) * n)));
    grid[cy * n + cx]! += f.value;
  }
  return grid;
}

/** Une zone ne s'allume qu'au-delà de 2,5 fois la moyenne de l'arène, une fois lissée. */
const HEAT_THRESHOLD = 2.5;

/**
 * Intensité 0..1 de chaque case d'une grille n × n. La grille est d'abord lissée sur les 3 × 3
 * cases voisines : un fruit rare isolé se dilue, un tas de fruits (festin) ressort. Les fruits
 * répartis partout restent éteints ; une zone deux fois au-dessus du seuil est pleine.
 */
export function heatLevels(grid: Float32Array, n: number): Float32Array {
  const smooth = new Float32Array(n * n);
  let sum = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let s = 0;
      let c = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue;
          s += grid[yy * n + xx]!;
          c++;
        }
      }
      smooth[y * n + x] = s / c;
      sum += grid[y * n + x]!;
    }
  }
  const threshold = (sum / (n * n)) * HEAT_THRESHOLD;
  if (threshold <= 0) return smooth.map((v) => (v > 0 ? 1 : 0));
  return smooth.map((v) => Math.min(1, Math.max(0, (v - threshold) / threshold)));
}

/** Carte de chaleur prête à envoyer ou à dessiner : un octet (0..255) par case. */
export function heatBytes(
  fruits: Iterable<{ x: number; y: number; value: number }>,
  width: number,
  height: number,
  n = HEAT_CELLS,
): Uint8Array {
  return Uint8Array.from(heatLevels(heatGrid(fruits, width, height, n), n), (v) => Math.round(v * 255));
}
