/** Chemin de base du jeu : VITE_BASE s'il est fourni (build pour Frutiparc), sinon celui du déploiement autonome. */
export function resolveBase(env: Record<string, string | undefined>): string {
  const base = env.VITE_BASE;
  if (!base) return '/frutisnake3/';
  return base.endsWith('/') ? base : `${base}/`;
}
