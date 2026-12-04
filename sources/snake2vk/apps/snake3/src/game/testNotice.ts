import { OFFLINE_NOTICE } from '../arena/offlineNotice';

/** Mention des builds sans classement (VITE_NO_SCORES) : au lancement de chaque mode et en fin de partie. */
export const TEST_NOTICE = 'Version test, aucun score n’est enregistré';

/**
 * Message affiché au lancement de chaque mode (Challenge, Entraînement, Arène) d'un build sans classement.
 * `arenaOffline` : l'Arène se joue contre des bots, on le dit dans le même message (un seul panneau).
 */
export function testIntro(arenaOffline: boolean): string {
  const lines = [
    `${TEST_NOTICE}.`,
    '',
    'Cette nouvelle version de Frutisnake tourne sous une nouvelle technologie\u00a0: on teste son comportement.',
    'Un bug, une idée d’amélioration\u00a0? Un sujet est ouvert dans le forum «\u00a0Jeux Frutiparc\u00a0» pour en parler.',
  ];
  if (arenaOffline) lines.push('Dans l’Arène, vous jouez contre des bots.');
  return lines.join('\n');
}

/**
 * Message à afficher au lancement d'un mode, ou null. `game` : Challenge ou Entraînement ; `arena` : l'Arène.
 * Build sans scores : la version test est rappelée à chaque lancement ; sinon, seule l'Arène hors ligne
 * prévient qu'on joue contre des bots.
 */
export function launchNotice(mode: 'game' | 'arena', noScores: boolean, arenaOffline: boolean): string | null {
  const offline = mode === 'arena' && arenaOffline;
  if (noScores) return testIntro(offline);
  return offline ? OFFLINE_NOTICE : null;
}
