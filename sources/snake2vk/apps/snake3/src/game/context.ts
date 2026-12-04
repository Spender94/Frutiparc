import type { Clock, Keyboard, SoundManager, UpdateList } from '@frutiback/mt-engine';
import type { Container } from 'pixi.js';
import type { Library, SoundName } from './assets';
import type { SaveData } from './save';
import type { GameEvent } from './events';
import type { Skin } from './skins';
import type { FrutiparcSession } from './frutiparc';
import type { Circle } from '../touch/layout';
import type { Shell } from '../touch/shell';
import type { Bounds } from './snake';
import type { TouchMode } from '../touch/touchMode';

/** Ce que le Manager d'origine exposait en statique, regroupé et passé explicitement. */
export interface GameContext {
  clock: Clock;
  keys: Keyboard;
  /** Manager.updates : effets qui survivent aux changements d'écran (particules…). */
  updates: UpdateList;
  /** Racine de dessin des écrans (le `mc` d'origine), masquée pendant les transitions. */
  root: Container;
  lib: Library;
  sound: SoundManager;
  /** Manager.smanager.play, sans effet si les sons sont coupés. */
  play(name: SoundName): void;
  save: SaveData;
  keyConfig: number[];
  /** Skin du serpent (ajout Frutiback), null = apparence d'origine. */
  skin: Skin | null;
  /** Événement saisonnier actif (ajout Frutiback), null = style normal. */
  event: GameEvent | null;
  /** Compte de la plateforme qui héberge le jeu (Frutiparc), null = jeu hors ligne. */
  frutiparc: FrutiparcSession | null;
  /** Mode nuit pour la prochaine partie (difficulté « Difficile » d'un événement). */
  nightMode: boolean;
  /** Commandes tactiles actives (ajout Frutiback). */
  touch: TouchMode;
  /** Plein écran, pauses du téléphone, écran allumé, vibrations (ajout Frutiback). */
  shell: Shell;
  /**
   * Écran en coordonnées du jeu : zone visible (le terrain 700×480 sur ordinateur, plus large sur
   * téléphone) et bouton pause tactile, que le HUD de l'arène évite. `full` : l'écran en cours (l'Arène)
   * occupe toute la fenêtre, même hébergé par une plateforme où les autres écrans gardent le terrain seul.
   */
  screen: { view: Bounds; pause: Circle | null; full: boolean };
  /** Recalcule la mise en page (changement de main, bascule tactile). */
  relayout(): void;
}

/** Un écran du jeu (Menu, Text, Game, Transition…), comme `Manager.mode`. */
export interface Mode {
  main(): void;
  close(): void;
}

/**
 * Police des textes des panneaux (Text.as) : Verdana gras, celle du système. DejaVu Sans
 * (libre, embarquée) prend le relais là où Verdana n'est pas installée (Linux, Android).
 */
export const FONT = 'Verdana, "DejaVu Sans", sans-serif';

// Canaux de asml.SoundManager (Const.as).
export const CHANNEL_SOUNDS = 0;
export const CHANNEL_MUSIC_1 = 1;
export const CHANNEL_MUSIC_2 = 2;
export const MUSIC_FADE_LENGTH = 1.5;
