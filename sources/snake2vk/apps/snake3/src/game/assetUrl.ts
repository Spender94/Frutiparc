/**
 * Adresse d'une ressource de public/ avec la version du build (`?v=`, voir vite.config.ts).
 * Le serveur de Frutiparc garde ces fichiers une semaine en cache sans les redemander : sans la
 * version, un joueur garderait l'ancien dessin après une mise à jour.
 */
export function assetUrl(url: string): string {
  const v = import.meta.env.VITE_ASSET_VERSION;
  if (!v || v === 'dev') return url;
  return `${url}${url.includes('?') ? '&' : '?'}v=${v}`;
}
