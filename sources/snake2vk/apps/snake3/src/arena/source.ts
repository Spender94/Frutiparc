import type {
  ArenaBomb,
  ArenaBonus,
  ArenaEvent,
  ArenaFruit,
  ArenaInput,
  ArenaSnake,
  BoardSummary,
} from '@frutiback/arena-core';

/**
 * D'où vient l'arène affichée par ArenaMode : la simulation locale (hors ligne) ou le serveur
 * (en ligne). Le dessin, le HUD et les sons ne dépendent que de cette interface.
 */
export interface ArenaSource {
  readonly width: number;
  readonly height: number;
  readonly snakes: ReadonlyMap<number, ArenaSnake>;
  readonly fruits: readonly ArenaFruit[];
  readonly bonuses: readonly ArenaBonus[];
  readonly bombs: readonly ArenaBomb[];
  /** Serpent du joueur ; null s'il est mort ou pas encore entré. */
  readonly playerId: number | null;
  /** Fraction du pas suivant (interpolation locale) ; 1 en ligne (positions déjà interpolées). */
  readonly alpha: number;
  readonly online: boolean;
  readonly board: BoardSummary | null;
  readonly heat: Uint8Array | null;
  /** Avance de `deltaT` secondes ; `input()` lu une fois par pas, `beforeStep()` avant chaque pas. */
  update(deltaT: number, input: () => ArenaInput, beforeStep: () => void): ArenaEvent[];
  /** (Ré)entre dans l'arène. */
  join(pseudo: string, skinId: string | null): void;
  /** Grondement du tonnerre décidé côté client (hors ligne) ; sans effet en ligne. */
  rumble(): void;
  close(): void;
}
