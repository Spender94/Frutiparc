import type { ActiveEffect, ArenaBomb, ArenaBonus, ArenaEvent, ArenaFruit, BoardSummary, Point, SnakeState } from '@frutiback/arena-core';

/** À changer à chaque modification du format : un client trop ancien est prié de recharger la page. */
export const PROTOCOL_VERSION = 2;
/** Taille maximale d'un message du client (octets), assez pour un `hello` avec un pseudo UTF-8. */
export const MAX_CLIENT_MESSAGE = 256;

export type ClientMessage =
  | { t: 'hello'; version: number; pseudo: string }
  | { t: 'input'; seq: number; turn: -1 | 0 | 1; boost: boolean; drop: boolean }
  | { t: 'respawn' };

/** Un serpent déjà connu du client : sa tête seulement (le client reconstruit le corps). */
export interface NetSnakeHead {
  id: number;
  x: number;
  y: number;
  ang: number;
  len: number;
  boosting: boolean;
  effects: ActiveEffect[];
}

/** Un serpent qui entre dans la vue : tout ce qu'il faut pour le dessiner, corps compris. */
export interface NetSnakeEnter extends NetSnakeHead {
  name: string;
  isBot: boolean;
  colorIndex: number;
  skin: string | null;
  /** `ArenaSnake.bodySamples()` : un point par tronçon, de la queue à la tête. */
  body: Point[];
}

/** Ce qui a changé autour du joueur depuis le dernier envoi (20 fois par seconde). */
export interface Snapshot {
  t: 'snapshot';
  tick: number;
  /** Dernier n° d'`input` appliqué pour ce joueur (0 : aucun). */
  ack: number;
  /** État complet de son serpent, pour recaler la prédiction ; null s'il n'en a pas. */
  self: SnakeState | null;
  enter: NetSnakeEnter[];
  update: NetSnakeHead[];
  leave: number[];
  fruitsAdd: ArenaFruit[];
  fruitsRemove: number[];
  fruitsMove: { uid: number; x: number; y: number }[];
  bonusesAdd: ArenaBonus[];
  bonusesRemove: number[];
  bombsAdd: ArenaBomb[];
  bombsRemove: number[];
  events: ArenaEvent[];
}

export type ErrorCode = 'outdated' | 'full' | 'rate_limited' | 'bad_message';
export const ERROR_CODES: readonly ErrorCode[] = ['outdated', 'full', 'rate_limited', 'bad_message'];

export type ServerMessage =
  | { t: 'welcome'; playerId: number; tick: number; width: number; height: number }
  | Snapshot
  | { t: 'board'; board: BoardSummary; heat: Uint8Array }
  | { t: 'error'; code: ErrorCode };

/** Codes de type, premier octet de chaque message. */
export const CODE = {
  HELLO: 1,
  INPUT: 2,
  RESPAWN: 3,
  WELCOME: 10,
  SNAPSHOT: 11,
  BOARD: 12,
  ERROR: 13,
} as const;
