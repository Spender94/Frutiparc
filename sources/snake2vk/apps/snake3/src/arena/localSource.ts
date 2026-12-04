import {
  Arena,
  ARENA_COLORS,
  arenaConfig,
  type ArenaEvent,
  type ArenaInput,
  boardSummary,
  type BoardSummary,
  heatBytes,
  mulberry32,
} from '@frutiback/arena-core';
import { FRUIT_NAMES } from '../game/fruitNames';
import { FixedStep } from './fixedStep';
import type { ArenaSource } from './source';

/** Noms des bots : les fruits du jeu (sans les fruits pourris). */
const BOT_NAMES = FRUIT_NAMES.slice(0, 300);

/** L'arène hors ligne : simulée dans le navigateur, le joueur contre des bots. */
export class LocalArenaSource implements ArenaSource {
  readonly online = false;
  private readonly arena: Arena;
  private readonly fixed = new FixedStep();
  playerId: number | null = null;
  board: BoardSummary | null = null;
  heat: Uint8Array | null = null;

  constructor(seed: number) {
    this.arena = new Arena(arenaConfig({ botNames: BOT_NAMES, colors: ARENA_COLORS }), mulberry32(seed));
    this.refresh(true);
  }

  get width(): number {
    return this.arena.cfg.width;
  }

  get height(): number {
    return this.arena.cfg.height;
  }

  get snakes() {
    return this.arena.snakes;
  }

  get fruits() {
    return this.arena.fruits;
  }

  get bonuses() {
    return this.arena.bonuses;
  }

  get bombs() {
    return this.arena.bombs;
  }

  get alpha(): number {
    return this.fixed.alpha;
  }

  update(deltaT: number, input: () => ArenaInput, beforeStep: () => void): ArenaEvent[] {
    const out: ArenaEvent[] = [];
    const steps = this.fixed.advance(deltaT);
    for (let i = 0; i < steps; i++) {
      beforeStep();
      const inputs = new Map<number, ArenaInput>();
      if (this.playerId !== null) inputs.set(this.playerId, input());
      const events = this.arena.tick(inputs);
      for (const e of events) if (e.type === 'death' && e.snake === this.playerId) this.playerId = null;
      out.push(...events);
      this.refresh(false);
    }
    return out;
  }

  join(pseudo: string, skinId: string | null): void {
    this.playerId = this.arena.join(pseudo, skinId);
    // Debug (dev uniquement) : #bombe dans l'URL donne une bombe noire dès l'apparition.
    if (import.meta.env.DEV && typeof location !== 'undefined' && location.hash === '#bombe') {
      this.arena.snakes.get(this.playerId)!.blackBomb = true;
    }
    this.refresh(true);
  }

  rumble(): void {
    this.arena.rumble();
  }

  close(): void {}

  /** Classement 2 fois par seconde, carte de chaleur 4 fois par seconde. */
  private refresh(force: boolean): void {
    const tc = this.arena.tickCount;
    if (force || tc % 20 === 0) this.board = boardSummary(this.arena.snakes.values(), this.playerId);
    if (force || tc % 10 === 0) this.heat = heatBytes(this.arena.fruits, this.width, this.height);
  }
}
