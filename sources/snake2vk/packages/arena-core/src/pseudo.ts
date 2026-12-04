export const PSEUDO_MIN = 3;
export const PSEUDO_MAX = 16;

const ALLOWED = /^[\p{L}\p{N} _-]+$/u;

/**
 * Pseudo affiché au-dessus du serpent : 3 à 16 caractères, lettres (accentuées comprises),
 * chiffres, espace, - et _. Renvoie le pseudo sans espaces autour, ou null s'il est refusé.
 * Sert aussi à revalider un pseudo relu dans la sauvegarde (qui a pu être modifiée à la main).
 */
export function normalizePseudo(raw: string): string | null {
  const p = raw.trim();
  const n = [...p].length;
  if (n < PSEUDO_MIN || n > PSEUDO_MAX) return null;
  return ALLOWED.test(p) ? p : null;
}
