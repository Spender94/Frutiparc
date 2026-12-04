import { normalizePseudo, PSEUDO_MAX } from '@frutiback/arena-core';

/**
 * Pseudo d'Arène d'un joueur connecté à la plateforme : son nom de compte, nettoyé pour respecter les règles
 * de l'Arène (3 à 16 caractères : lettres, chiffres, espace, - et _). Renvoie null si le compte n'a pas de nom
 * utilisable : le jeu demande alors un pseudo, comme hors plateforme.
 */
export function accountPseudo(username: string | null | undefined): string | null {
  if (!username) return null;
  const cleaned = [...username.replace(/[^\p{L}\p{N} _-]/gu, '').trim()].slice(0, PSEUDO_MAX).join('');
  return normalizePseudo(cleaned);
}
