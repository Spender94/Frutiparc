/** Cadence de la simulation : celle de snake3.swf (40 images/s). */
export const TICKS_PER_SECOND = 40;

/**
 * `Std.tmod` d'une image à 40 images/s : le SWF déclare `Std.wantedFPS = 32`, donc 32/40 = 0,8.
 * Les vitesses d'origine (Const.as, « par image ») se multiplient par lui. L'arène les prenait
 * telles quelles : son serpent avançait et tournait 25 % trop vite, comme au Challenge.
 */
export const TICK_TMOD = 32 / TICKS_PER_SECOND;

export interface SnakeColors {
  color: number;
  border: number;
}

/** Couleurs du Battle d'origine (Const.BATTLE_COLORS / BATTLE_BORDER_COLORS). */
export const BATTLE_COLORS: readonly SnakeColors[] = [
  { color: 0x009900, border: 0x006c00 },
  { color: 0xdf2020, border: 0x841313 },
  { color: 0xe6d306, border: 0xa48006 },
  { color: 0xff9617, border: 0xb45a01 },
];

/**
 * Couleurs de l'arène, partagées par le serveur et le client : celles du Battle, puis bleu,
 * violet et rose (le client recolore la tête verte pour ces trois-là, voir palette.ts).
 */
export const ARENA_COLORS: readonly SnakeColors[] = [
  ...BATTLE_COLORS,
  { color: 0x2f80ed, border: 0x1b4f96 },
  { color: 0x9b51e0, border: 0x5e2b8f },
  { color: 0xff6fb5, border: 0xa8457a },
];

/** Tous les réglages de l'arène. Les durées sont en pas (1/40 s), les distances en px. */
export interface ArenaConfig {
  width: number;
  height: number;
  /** Serpents au plus (joueurs et bots). */
  capacity: number;
  /** Population que les bots maintiennent quand il manque des joueurs. */
  targetPopulation: number;
  startLength: number;
  /** On ne peut accélérer qu'au-dessus de cette longueur. */
  minBoostLength: number;
  speed: number;
  boostMul: number;
  turn: number;
  /** Accélérer coûte `boostLoss` tronçon tous les `boostLossEvery` pas. */
  boostLossEvery: number;
  boostLoss: number;
  headWidthMin: number;
  headWidthMax: number;
  /** Ajoutés à la largeur du tronçon pour le contour et le remplissage (comme Snake.as). */
  borderLine: number;
  fillLine: number;
  /** Distance au corps le plus proche recherchée pour apparaître. */
  spawnClearance: number;
  botRespawnDelay: number;
  /** Surface (px²) par fruit naturel. */
  fruitDensity: number;
  /** Part de la longueur rendue en fruits à la mort. */
  deathFruitRatio: number;
  maxBonuses: number;
  bonusSpawnEvery: number;
  gridCell: number;
  /** Noms des bots, fournis par l'application (noms de fruits). */
  botNames: readonly string[];
  /** Palette : l'index 0 est celle des joueurs, les suivantes celles des bots. */
  colors: readonly SnakeColors[];
}

export function arenaConfig(over: Partial<ArenaConfig> = {}): ArenaConfig {
  return {
    width: 6000,
    height: 6000,
    capacity: 50,
    targetPopulation: 20,
    startLength: 10,
    minBoostLength: 10,
    // Const.SNAKE_DEFAULT_SPEED et SNAKE_DEFAULT_TURN, par pas de 1/40 s.
    speed: 3.3 * TICK_TMOD,
    boostMul: 2,
    turn: 0.125 * TICK_TMOD,
    boostLossEvery: 8,
    boostLoss: 0.25,
    headWidthMin: 15,
    headWidthMax: 45,
    borderLine: 8,
    fillLine: 5,
    spawnClearance: 300,
    botRespawnDelay: 3 * TICKS_PER_SECOND,
    fruitDensity: 40000,
    deathFruitRatio: 0.7,
    maxBonuses: 15,
    bonusSpawnEvery: 2 * TICKS_PER_SECOND,
    gridCell: 200,
    botNames: ['bot'],
    colors: BATTLE_COLORS,
    ...over,
  };
}
