import { Key } from '@frutiback/mt-engine';
import { DEFAULT_KEYS } from './const';

/**
 * Touches du joueur 1 (gauche, droite, accélérer), choisies dans les Options (ajout de la version test,
 * le panneau d'origine les affichait sans permettre de les changer).
 */

/** Touche de son (SoundToggle). */
const KEY_M = 77;

/**
 * Touches qui gardent leur rôle et ne peuvent pas diriger le serpent : Échap (pause, et annule le choix
 * d'une touche), Espace (bonus), ↓ (inverser), M (son), Entrée (menus), Tab (navigation du navigateur).
 * Les touches de fonction (F1 à F12) restent au navigateur (F5, F11…).
 */
export function isReservedKey(code: number): boolean {
  if ([Key.ESCAPE, Key.SPACE, Key.DOWN, Key.ENTER, 9, KEY_M].includes(code as never)) return true;
  if (code >= 112 && code <= 123) return true;
  // 0 et 229 : touche inconnue ou saisie en cours d'un clavier de composition (IME).
  return code <= 0 || code === 229;
}

/**
 * Assigne `code` à l'action `index` (0 gauche, 1 droite, 2 accélérer). Une touche déjà prise par une autre
 * action lui est échangée, pour ne jamais avoir deux actions sur la même touche. `null` si la touche
 * est réservée.
 */
export function assignKey(config: readonly number[], index: number, code: number): number[] | null {
  if (isReservedKey(code)) return null;
  const next = [...config];
  const other = next.indexOf(code);
  if (other >= 0 && other !== index) next[other] = next[index]!;
  next[index] = code;
  return next;
}

/** Touches lues dans la sauvegarde : celles par défaut si elles manquent ou sont invalides. */
export function loadKeyConfig(saved: unknown): number[] {
  if (!Array.isArray(saved) || saved.length !== DEFAULT_KEYS.length) return [...DEFAULT_KEYS];
  const ok = saved.every((c) => Number.isInteger(c) && !isReservedKey(c as number));
  if (!ok || new Set(saved).size !== saved.length) return [...DEFAULT_KEYS];
  return [...(saved as number[])];
}

/** Vrai si les touches sont celles par défaut (rien à enregistrer). */
export function isDefaultKeyConfig(config: readonly number[]): boolean {
  return config.length === DEFAULT_KEYS.length && config.every((c, i) => c === DEFAULT_KEYS[i]);
}
