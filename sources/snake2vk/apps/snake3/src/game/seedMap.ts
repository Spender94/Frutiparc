import { random, randomProbas, type Rng } from '@frutiback/mt-engine';
import { BARRE_UP, BONUS_FREQ, BONUS_MAX, BORDER, FRUTIBARRE_SIZE, HEIGHT, PROBABILITIES, UNIQUE_BONUSES, WIDTH } from './const';

/**
 * Clés de partie (ajout Frutiparc, idée d'un joueur) : une clé de six caractères fixe les options de la
 * partie (lesquelles, où, quand). Deux joueurs qui jouent la même clé voient tomber les mêmes options aux
 * mêmes endroits et aux mêmes instants ; les fruits, eux, restent tirés en partie (ils dépendent de la
 * frutibarre, donc du jeu de chacun).
 *
 * Même loi que l'ancien Frutisnake (public/snake3/carte.js) : un dé par unité de tmod (32 par seconde),
 * k = BONUS_FREQ·(posées+1) − attente/6, dix options au plus, les uniques tirés une seule fois, position
 * de Level.generate_pos et durée de vie 300 + hasard(150). Seule différence avec une partie ordinaire :
 * le terme score/500 dépend du joueur, il est omis.
 */

/** Sans 0/O, 1/I/L : une clé se lit et se recopie sans hésiter. */
export const KEY_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const KEY_LENGTH = 6;
/**
 * Version du générateur, mêlée à la graine. Toute modification de la loi (poids, cadence, marges) doit la
 * changer : sinon une clé partagée avant la mise à jour donnerait une autre partie.
 */
export const MAP_VERSION = 'v1';

/** Une clé neuve, au hasard. */
export function newKey(rng: Rng = Math.random): string {
  let s = '';
  for (let i = 0; i < KEY_LENGTH; i++) s += KEY_ALPHABET[random(KEY_ALPHABET.length, rng)];
  return s;
}

/** La clé tapée par le joueur, en majuscules, sans espaces ni tirets ; null si elle n'est pas valide. */
export function normalizeKey(input: string): string | null {
  const s = input.toUpperCase().replace(/[\s-]/g, '');
  if (s.length !== KEY_LENGTH) return null;
  for (const c of s) if (!KEY_ALPHABET.includes(c)) return null;
  return s;
}

/**
 * La clé dans un texte collé (« Clé de la partie : QKMN7V (record : 65) », « qkmn7v »…) : six caractères
 * de l'alphabet, seuls ou entourés d'autre chose que des lettres et des chiffres ; null s'il n'y en a pas.
 */
export function findKey(text: string): string | null {
  const direct = normalizeKey(text.trim());
  if (direct) return direct;
  for (const m of text.toUpperCase().matchAll(/[A-Z0-9]+/g)) {
    const k = normalizeKey(m[0]);
    if (k) return k;
  }
  return null;
}

/** FNV-1a 32 bits (comme hacherGraine de carte.js). */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 : hasard reproductible dans [0, 1[ à partir d'un texte, le même sur toutes les machines. */
export function seededRng(seed: string): Rng {
  let a = hashSeed(seed) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Le hasard d'une clé, pour un usage donné (`stream`) : chaque usage a sa suite, indépendante des autres. */
export function keyRng(key: string, stream: string): Rng {
  return seededRng(`${MAP_VERSION}:${key}:${stream}`);
}

/** Level.generate_pos : centre d'un dessin de `w`×`h` dans le terrain, à BORDER + 10 des bords. */
export function fieldPos(w: number, h: number, rng: Rng = Math.random): { x: number; y: number } {
  const b = BORDER + 10;
  const x = b + random(Math.trunc(WIDTH - b * 2 - w), rng) + w / 2;
  const y = b + BARRE_UP + random(Math.trunc(HEIGHT - b * 2 - h - BARRE_UP - FRUTIBARRE_SIZE), rng) + h / 2;
  return { x, y };
}

export interface MapEntry {
  /** Instant de chute, en unités de tmod (32 par seconde de jeu). */
  t: number;
  /** L'option (1..37). */
  id: number;
  /** Centre de l'option. */
  x: number;
  y: number;
  /** Durée à l'écran, en unités de tmod. */
  life: number;
}

/**
 * La carte des options d'une clé, déroulée au fil de la partie (sans horizon : une partie peut durer
 * aussi longtemps qu'on veut). `sizeOf` donne la taille naturelle du dessin d'une option.
 */
export class BonusMap {
  private readonly rng: Rng;
  private readonly weights = [...PROBABILITIES];
  /** Fins de vie des options posées par la carte. */
  private readonly alive: number[] = [];
  private wait = 0;
  /** Prochaine unité de temps à tirer. */
  private t = 0;

  constructor(
    readonly key: string,
    private readonly sizeOf: (id: number) => { w: number; h: number },
  ) {
    this.rng = keyRng(key, 'options');
  }

  /** Les options qui tombent jusqu'à l'instant `time` (unités de tmod depuis le début), dans l'ordre. */
  until(time: number): MapEntry[] {
    const out: MapEntry[] = [];
    while (this.t <= time) {
      const e = this.step(this.t++);
      if (e) out.push(e);
    }
    return out;
  }

  private step(t: number): MapEntry | null {
    for (let i = this.alive.length - 1; i >= 0; i--) if (this.alive[i]! <= t) this.alive.splice(i, 1);
    if (this.alive.length >= BONUS_MAX) return null;
    const k = Math.round(BONUS_FREQ * (this.alive.length + 1) - this.wait / 6);
    if (random(Math.max(1, k), this.rng) !== 0) {
      this.wait++;
      return null;
    }
    this.wait = 0;
    const id = 1 + randomProbas(this.weights, this.rng);
    if (UNIQUE_BONUSES.includes(id)) this.weights[id - 1] = 0;
    const life = 300 + random(150, this.rng);
    const { w, h } = this.sizeOf(id);
    const p = fieldPos(w, h, this.rng);
    this.alive.push(t + life);
    return { t, id, x: p.x, y: p.y, life };
  }
}
