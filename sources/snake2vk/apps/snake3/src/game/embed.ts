/**
 * Page hébergée par une plateforme (elle reçoit `?sid=`) : la page prend la classe `embed` avant le
 * chargement du jeu (voir index.html). Le jeu y prend toute la fenêtre et n'affiche aucune mention.
 */
export function isEmbedded(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('embed');
}
