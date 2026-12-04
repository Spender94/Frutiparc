import { describe, expect, it } from 'vitest';
import { Arena, type ArenaEvent, ArenaFullError } from './arena';
import { ARENA_BONUS_IDS, AURA_RADIUS, BLACK_BOMB_DELAY, BLACK_BOMB_RADIUS, BOMB_RADIUS, BONUS, DEBUFF, MELASSE_SPEED } from './bonuses';
import { arenaConfig, type ArenaConfig, TICK_TMOD } from './config';
import { mulberry32 } from './rng';
import type { ArenaInput } from './snake';

/** Arène de test : petite, sans bots, sans fruits ni bonus naturels. */
function quiet(over: Partial<ArenaConfig> = {}): Arena {
  return new Arena(
    arenaConfig({ width: 2000, height: 2000, targetPopulation: 0, fruitDensity: Infinity, bonusSpawnEvery: 1e9, ...over }),
    mulberry32(1),
  );
}

function run(arena: Arena, ticks: number, inputs: ReadonlyMap<number, ArenaInput> = new Map()): ArenaEvent[] {
  const out: ArenaEvent[] = [];
  for (let i = 0; i < ticks; i++) out.push(...arena.tick(inputs));
  return out;
}

const deaths = (events: ArenaEvent[]) => events.filter((e) => e.type === 'death');

function player(arena: Arena, name: string, x: number, y: number, ang: number) {
  const s = arena.snakes.get(arena.join(name))!;
  s.placeAt({ x, y }, ang);
  return s;
}

describe('Arena : règles', () => {
  it('un serpent meurt contre le mur et se change en fruits (70 % de sa longueur)', () => {
    const a = quiet();
    const s = player(a, 'moi', 1900, 1000, 0);
    const d = deaths(run(a, 60));
    expect(d).toEqual([{ type: 'death', snake: s.id, killer: null, length: 10, x: expect.any(Number), y: 1000 }]);
    expect(a.snakes.has(s.id)).toBe(false);
    expect(a.fruits).toHaveLength(10);
    expect(a.fruits.reduce((t, f) => t + f.value, 0)).toBeCloseTo(7);
  });

  it("meurt en touchant le corps d'un autre, qui survit", () => {
    const a = quiet();
    const victim = player(a, 'a', 800, 1000, 0);
    const b = player(a, 'b', 700, 900, Math.PI / 2);
    const d = deaths(run(a, 40));
    expect(d.map((e) => [e.snake, e.type === 'death' && e.killer])).toEqual([[b.id, victim.id]]);
    expect(a.snakes.has(victim.id)).toBe(true);
  });

  it('son propre corps ne tue pas', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    expect(deaths(run(a, 300, new Map([[s.id, { turn: 1, boost: false }]])))).toEqual([]);
  });

  it('tête contre tête : les deux meurent', () => {
    const a = quiet();
    const s1 = player(a, 'a', 900, 1000, 0);
    const s2 = player(a, 'b', 1000, 1000, Math.PI);
    const ids = deaths(run(a, 20)).map((e) => e.snake).sort();
    expect(ids).toEqual([s1.id, s2.id].sort());
  });

  it("couper la route : celui qui percute le cou de l'autre meurt seul", () => {
    const a = quiet();
    const cutter = player(a, 'a', 1000, 1000, 0);
    const b = player(a, 'b', 1025, 1060, -Math.PI / 2);
    const d = deaths(run(a, 30));
    expect(d.map((e) => e.snake)).toEqual([b.id]);
    expect(a.snakes.has(cutter.id)).toBe(true);
  });

  it('touches en liste : aucune, le serpent attend ce pas ; deux, il fait deux pas (serveur en ligne)', () => {
    const a = quiet();
    const s = player(a, 'kiwi', 1000, 1000, 0);
    const ref = player(a, 'ref', 1000, 1400, 0);
    const go: ArenaInput = { turn: 1, boost: false };
    a.tick(new Map<number, ArenaInput | ArenaInput[]>([[s.id, []], [ref.id, go]]));
    expect(s.x).toBe(1000);
    a.tick(new Map<number, ArenaInput | ArenaInput[]>([[s.id, [go, go]], [ref.id, go]]));
    expect(s.x).toBeCloseTo(ref.x, 6);
    expect(s.y - 1000).toBeCloseTo(ref.y - 1400, 6);
    expect(s.ang).toBeCloseTo(ref.ang, 6);
  });

  it('mange un fruit devant lui et grandit', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    a.spawnFruit(1050, 1000, 1, 1);
    const events = run(a, 20);
    expect(events.some((e) => e.type === 'eat' && e.snake === s.id)).toBe(true);
    expect(s.len).toBe(11);
    expect(a.fruits).toHaveLength(0);
  });

  it('un fruit naturel rapporte les points du vrai jeu, portés par l’événement', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    a.spawnFruit(1050, 1000, 40, 1);
    const eats = run(a, 20).filter((e) => e.type === 'eat');
    expect(eats).toEqual([{ type: 'eat', snake: s.id, kind: 40, x: expect.any(Number), y: expect.any(Number), points: 200 }]);
    expect(s.score).toBe(200);
  });

  it('un fruit lâché par un autre (reste d’un éliminé) rapporte ses points', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    a.spawnFruit(1050, 1000, 20, 1, { dropped: true });
    const eats = run(a, 20).filter((e) => e.type === 'eat');
    expect(eats[0]).toMatchObject({ points: 100 });
    expect(s.score).toBe(100);
    expect(s.len).toBe(11);
  });

  it('ses propres fruits d’accélération le font grandir mais ne lui rapportent aucun point', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    a.spawnFruit(1050, 1000, 20, 1, { dropped: true, owner: s.id });
    const eats = run(a, 20).filter((e) => e.type === 'eat');
    expect(eats[0]).toMatchObject({ points: 0 });
    expect(s.len).toBe(11);
    expect(s.score).toBe(0);
  });

  it('accélérer marque les fruits lâchés du serpent qui accélère', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    s.grow(10);
    s.placeAt({ x: 1000, y: 1000 }, 0);
    run(a, 80, new Map([[s.id, { turn: 0, boost: true }]]));
    expect(a.fruits.length).toBeGreaterThan(0);
    expect(a.fruits.every((f) => f.dropped && f.owner === s.id)).toBe(true);
  });

  it('un serpent qui revient après sa mort repart de zéro point', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    s.score = 500;
    expect(a.join('autre')).not.toBe(s.id);
    expect(a.snakes.get(a.join('neuf'))!.score).toBe(0);
  });

  it("un fruit atteint par deux têtes au même pas n'est mangé qu'une fois", () => {
    const a = quiet();
    const s1 = player(a, 'a', 1000, 1000, 0);
    const s2 = player(a, 'b', 1000, 1040, 0);
    a.spawnFruit(1100, 1020, 1, 1);
    run(a, 40);
    expect(s1.len + s2.len).toBe(21);
  });

  it('accélérer lâche des fruits et coûte de la longueur', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    s.grow(10);
    s.placeAt({ x: 1000, y: 1000 }, 0);
    run(a, 80, new Map([[s.id, { turn: 0, boost: true }]]));
    expect(a.fruits).toHaveLength(10);
    expect(s.len).toBe(17);
  });
});

describe('Arena : population', () => {
  it('les bots maintiennent la population, un joueur prend la place du plus court', () => {
    const a = new Arena(arenaConfig({ targetPopulation: 5, fruitDensity: Infinity }), mulberry32(2));
    expect(a.snakes.size).toBe(5);
    const id = a.join('moi');
    expect(a.snakes.size).toBe(5);
    expect([...a.snakes.values()].filter((s) => s.isBot)).toHaveLength(4);
    a.leave(id);
    expect(a.snakes.size).toBe(4);
    run(a, a.cfg.botRespawnDelay + 1);
    expect(a.snakes.size).toBe(5);
  });

  it('arène pleine de joueurs : join lève ArenaFullError', () => {
    const a = new Arena(arenaConfig({ capacity: 2, targetPopulation: 2, fruitDensity: Infinity }), mulberry32(3));
    a.join('a');
    a.join('b');
    expect(() => a.join('c')).toThrow(ArenaFullError);
    expect(a.snakes.size).toBe(2);
  });

  it("trouve une place même quand aucune n'est libre", () => {
    const a = new Arena(arenaConfig({ targetPopulation: 5, spawnClearance: 1e6, fruitDensity: Infinity }), mulberry32(4));
    expect(a.snakes.has(a.join('moi'))).toBe(true);
  });

  it('est déterministe : même graine et mêmes touches donnent le même état', () => {
    const snapshot = () => {
      const a = new Arena(arenaConfig({ targetPopulation: 10 }), mulberry32(42));
      const id = a.join('moi');
      for (let i = 0; i < 400; i++) a.tick(new Map([[id, { turn: i % 50 < 25 ? 1 : 0, boost: false } as ArenaInput]]));
      return JSON.stringify({
        snakes: [...a.snakes.values()].map((s) => [s.id, s.x, s.y, s.len]),
        fruits: a.fruits.length,
      });
    };
    expect(snapshot()).toBe(snapshot());
  });
});

describe('Arena : bots', () => {
  it('un bot seul survit 60 s sans percuter de mur', () => {
    const a = new Arena(arenaConfig({ width: 3000, height: 3000, targetPopulation: 1 }), mulberry32(5));
    expect(deaths(run(a, 60 * 40))).toEqual([]);
  });

  it('dans un coin, un bot fait demi-tour au lieu de foncer dans l\'autre mur (100 parties)', () => {
    let morts = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const a = new Arena(arenaConfig({ width: 3000, height: 3000, targetPopulation: 1 }), mulberry32(seed));
      morts += deaths(run(a, 60 * 40)).length;
    }
    expect(morts).toBe(0);
  });

  it('un bot va chercher un fruit proche', () => {
    const a = quiet({ targetPopulation: 1 });
    const bot = [...a.snakes.values()][0]!;
    bot.placeAt({ x: 1000, y: 1000 }, -Math.PI / 2);
    a.spawnFruit(1150, 1000, 1, 1);
    run(a, 150);
    expect(a.fruits).toHaveLength(0);
    expect(bot.len).toBe(11);
  });
});

describe('Arena : bonus', () => {
  it('ramasser un bonus déclenche son effet (pilule : vitesse ×1,5)', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    a.spawnBonus(1040, 1000, BONUS.PILULE);
    const events = run(a, 10);
    expect(events.some((e) => e.type === 'bonus' && e.bonusId === BONUS.PILULE)).toBe(true);
    expect(s.hasEffect(BONUS.PILULE)).toBe(true);
    const x0 = s.x;
    run(a, 10);
    expect(s.x - x0).toBeCloseTo(10 * 3.3 * TICK_TMOD * 1.5);
  });

  it("potion bleue : on traverse le corps d'un autre", () => {
    const a = quiet();
    player(a, 'a', 800, 1000, 0);
    const b = player(a, 'b', 700, 900, Math.PI / 2);
    b.addEffect(BONUS.POTION_BLEUE, 200);
    expect(deaths(run(a, 40))).toEqual([]);
  });

  it('bombe : les tronçons proches partent en fruits, le poseur est épargné', () => {
    const a = quiet();
    const owner = player(a, 'a', 1000, 1000, 0);
    const victim = player(a, 'v', 1300, 1200, 0);
    a.placeBomb(owner.id, 1000, 1200);
    a.bombs[0]!.remaining = 1;
    const events = a.tick(new Map());
    expect(events.some((e) => e.type === 'explosion')).toBe(true);
    expect(a.snakes.has(victim.id)).toBe(true);
    expect(victim.len).toBeLessThan(10);
    expect(a.fruits).toHaveLength(10 - victim.len);
    expect(owner.len).toBe(10);
  });

  it('bombe : une tête dans le rayon meurt', () => {
    const a = quiet();
    const owner = player(a, 'a', 500, 500, 0);
    const victim = player(a, 'v', 1100, 1000, 0);
    a.placeBomb(owner.id, 1000, 1000);
    a.bombs[0]!.remaining = 1;
    expect(deaths(a.tick(new Map()))).toEqual([
      { type: 'death', snake: victim.id, killer: owner.id, length: 10, x: expect.any(Number), y: 1000 },
    ]);
  });

  it('compte les adversaires tués, sans compter le suicide', () => {
    const a = quiet();
    const owner = player(a, 'a', 500, 500, 0);
    player(a, 'v', 1100, 1000, 0);
    a.placeBomb(owner.id, 1000, 1000);
    a.bombs[0]!.remaining = 1;
    a.tick(new Map());
    expect(owner.kills).toBe(1);
    a.placeBomb(owner.id, owner.x, owner.y);
    a.bombs[0]!.remaining = 1;
    a.tick(new Map());
    expect(owner.kills).toBe(1);
  });

  it('moveFruit : déplace un fruit, qui reste mangeable à sa nouvelle place, sans sortir de l’arène', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    a.spawnFruit(300, 300, 1, 1);
    a.moveFruit(a.fruits[0]!, 1060, 1000);
    run(a, 20);
    expect(s.len).toBe(11);
    a.spawnFruit(300, 300, 1, 1);
    a.moveFruit(a.fruits[0]!, -50, 5000);
    expect(a.fruits[0]!.x).toBeGreaterThan(0);
    expect(a.fruits[0]!.y).toBeLessThan(2000);
  });

  describe('bombe noire', () => {
    /** Fait éliminer `n` adversaires à `owner` (bombes bonus posées sur eux). */
    function killFor(a: Arena, owner: ReturnType<typeof player>, n: number): void {
      for (let i = 0; i < n; i++) {
        const v = player(a, `v${i}`, 1500, 300 + i * 400, 0);
        a.placeBomb(owner.id, v.x, v.y);
        a.bombs.at(-1)!.remaining = 1;
        a.tick(new Map());
      }
    }

    it('ne se gagne plus aux éliminations', () => {
      const a = quiet();
      const owner = player(a, 'moi', 300, 1000, 0);
      killFor(a, owner, 4);
      expect(owner.kills).toBe(4);
      expect(owner.blackBomb).toBe(false);
    });

    it('se pose avec la touche dédiée, à la tête, et seulement si on en a une', () => {
      const a = quiet();
      const s = player(a, 'moi', 1000, 1000, 0);
      a.tick(new Map([[s.id, { turn: 0, boost: false, drop: true }]]));
      expect(a.bombs).toHaveLength(0);
      s.blackBomb = true;
      const ev = a.tick(new Map([[s.id, { turn: 0, boost: false, drop: true }]]));
      expect(a.bombs).toHaveLength(1);
      // Posée au début du pas, elle a déjà été décomptée une fois à la fin de ce pas.
      expect(a.bombs[0]).toMatchObject({ owner: s.id, black: true, remaining: BLACK_BOMB_DELAY - 1 });
      expect(s.blackBomb).toBe(false);
      expect(ev).toContainEqual(expect.objectContaining({ type: 'blackBombPlaced', snake: s.id }));
    });

    it("souffle : les fruits proches sont projetés à l'opposé du centre (événements fruitHop)", () => {
      const a = quiet();
      const s = player(a, 'moi', 300, 300, 0);
      a.placeBomb(s.id, 1000, 1000, true);
      const f = a.spawnFruit(1100, 1000, 1, 1);
      const far = a.spawnFruit(1800, 1800, 1, 1);
      a.bombs[0]!.remaining = 1;
      const hops = a.tick(new Map()).filter((e) => e.type === 'fruitHop');
      const hop = hops.find((e) => e.type === 'fruitHop' && e.uid === f.uid)!;
      expect(hop).toMatchObject({ fromX: 1100, fromY: 1000, blast: true });
      expect(f.x).toBeGreaterThan(1100 + 40);
      expect(hops.some((e) => e.type === 'fruitHop' && e.uid === far.uid)).toBe(false);
    });

    it('explose après son chrono, plus loin que la bombe bonus, et tue aussi son poseur', () => {
      const a = quiet();
      const s = player(a, 'moi', 1000, 1000, 0);
      const far = player(a, 'loin', 1000, 1000 + BLACK_BOMB_RADIUS - 20, 0);
      s.blackBomb = true;
      a.tick(new Map([[s.id, { turn: 0, boost: false, drop: true }]]));
      a.bombs[0]!.remaining = 1;
      const d = deaths(a.tick(new Map()));
      expect(BLACK_BOMB_RADIUS).toBeGreaterThan(BOMB_RADIUS);
      expect(d.map((e) => e.snake).sort()).toEqual([s.id, far.id].sort());
    });
  });

  it('join : couleur choisie par le serveur pour un joueur', () => {
    const a = quiet();
    const s = a.snakes.get(a.join('moi', null, 4))!;
    expect(s.colorIndex).toBe(4);
    expect(a.snakes.get(a.join('toi'))!.colorIndex).toBe(0);
  });

  it('rumble : chaque fruit saute de 15 à 40 px, un événement fruitHop par fruit', () => {
    const a = quiet();
    const f = a.spawnFruit(1000, 1000, 1, 1);
    a.rumble();
    const ev = a.tick(new Map()).filter((e) => e.type === 'fruitHop');
    expect(ev).toHaveLength(1);
    const d = Math.hypot(f.x - 1000, f.y - 1000);
    expect(d).toBeGreaterThanOrEqual(15);
    expect(d).toBeLessThanOrEqual(40);
    expect(ev[0]).toMatchObject({ uid: f.uid, fromX: 1000, fromY: 1000, x: f.x, y: f.y, blast: false });
  });

  it('thunder : un événement pour les clients', () => {
    const a = quiet();
    a.thunder();
    expect(a.tick(new Map())).toContainEqual({ type: 'thunder' });
  });

  it('poupée : les fruits proches sont attirés vers la tête', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    s.addEffect(BONUS.POUPEE, 400);
    a.spawnFruit(1000, 1200, 1, 1);
    run(a, 60);
    expect(s.len).toBe(11);
  });

  it('dynamite : retire des tronçons côté queue, lâchés en fruits', () => {
    const a = quiet();
    const s = player(a, 'moi', 1000, 1000, 0);
    s.grow(10);
    a.cutTail(s, 4);
    expect(s.len).toBe(16);
    expect(a.fruits).toHaveLength(4);
  });

  describe('auras et double points', () => {
    it('inverseur : le virage des serpents proches est inversé, pas celui des lointains', () => {
      const a = quiet();
      const porteur = player(a, 'porteur', 1000, 1000, 0);
      const proche = player(a, 'proche', 1000, 1000 + AURA_RADIUS - 20, 0);
      const loin = player(a, 'loin', 1000, 1000 + AURA_RADIUS + 200, 0);
      porteur.addEffect(BONUS.INVERSEUR, 400);
      a.tick(new Map([[proche.id, { turn: 1, boost: false }], [loin.id, { turn: 1, boost: false }]]));
      expect(proche.hasEffect(DEBUFF.INVERSE)).toBe(true);
      expect(proche.ang).toBeLessThan(0);
      expect(loin.hasEffect(DEBUFF.INVERSE)).toBe(false);
      expect(loin.ang).toBeGreaterThan(0);
      expect(porteur.hasEffect(DEBUFF.INVERSE)).toBe(false);
    });

    it('l’effet s’éteint environ une seconde après avoir quitté la zone', () => {
      const a = quiet();
      const porteur = player(a, 'porteur', 1000, 1000, 0);
      const proche = player(a, 'proche', 1000, 1100, 0);
      porteur.addEffect(BONUS.INVERSEUR, 400);
      a.tick(new Map());
      porteur.effects = [];
      run(a, 45);
      expect(proche.hasEffect(DEBUFF.INVERSE)).toBe(false);
    });

    it('mélasse : vitesse réduite et accélération impossible pour les serpents proches', () => {
      const a = quiet();
      const porteur = player(a, 'porteur', 1000, 1000, 0);
      const proche = player(a, 'proche', 1000, 1100, 0);
      const libre = player(a, 'libre', 300, 300, 0);
      porteur.addEffect(BONUS.MELASSE, 400);
      const x0 = proche.x;
      const l0 = libre.x;
      a.tick(new Map([[proche.id, { turn: 0, boost: true }], [libre.id, { turn: 0, boost: false }]]));
      expect(proche.boosting).toBe(false);
      expect(proche.x - x0).toBeCloseTo((libre.x - l0) * MELASSE_SPEED, 5);
    });

    it('double points : les fruits mangés valent le double, événement compris', () => {
      const a = quiet();
      const s = player(a, 'moi', 1000, 1000, 0);
      s.addEffect(BONUS.DOUBLE, 400);
      a.spawnFruit(s.x + 3, s.y, 40, 1);
      const ev = a.tick(new Map());
      const eat = ev.find((e) => e.type === 'eat') as Extract<ArenaEvent, { type: 'eat' }>;
      expect(eat.points).toBe(400);
      expect(s.score).toBe(eat.points);
    });

    it('les trois bonus font partie du tirage', () => {
      expect(ARENA_BONUS_IDS).toEqual(expect.arrayContaining([BONUS.INVERSEUR, BONUS.MELASSE, BONUS.DOUBLE]));
    });
  });
});
