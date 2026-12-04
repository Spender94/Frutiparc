/** Vert d'origine du cadre et de la page. */
const GREEN = 0x83ca22;

/**
 * Couleur de la page autour du jeu (bandes, encoche, écran « Tourne ton téléphone ») : celle de
 * l'événement (`colors.page` dans event.json), sinon celle de son cadre, pour se marier au terrain.
 */
export function pageColor(event: { page: number | null; frame: number | null } | null): number {
  return event?.page ?? event?.frame ?? GREEN;
}

/** Couleur du texte posé sur cette couleur : clair sur fond sombre, vert foncé sur fond clair. */
export function inkFor(color: number): string {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5 ? '#f4ecff' : '#1f3a05';
}

export function cssColor(color: number): string {
  return '#' + color.toString(16).padStart(6, '0');
}
