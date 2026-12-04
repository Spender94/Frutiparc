/**
 * Presse-papiers (clé de partie) : l'API moderne quand la page y a droit (HTTPS, localhost), sinon
 * l'ancienne commande « copy » sur un champ caché. Renvoie vrai si le texte a été copié.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Refusé : on tente l'ancienne méthode.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Texte du presse-papiers, ou null si le navigateur le refuse. */
export async function readText(): Promise<string | null> {
  try {
    return (await navigator.clipboard?.readText?.()) ?? null;
  } catch {
    return null;
  }
}
