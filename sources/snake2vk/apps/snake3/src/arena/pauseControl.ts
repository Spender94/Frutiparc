export type PauseAction = 'none' | 'pause' | 'resume' | 'quit';

/**
 * Pause de l'arène, comme dans le mode solo : Échap met en pause (et reprend), la perte de
 * focus aussi. Quitter vers le menu demande d'être en pause puis d'appuyer sur Q, pour ne jamais
 * perdre un serpent sur un seul appui. Les touches ne comptent qu'au moment où on les enfonce.
 */
export class PauseControl {
  paused = false;
  /** Vrai au départ : une touche déjà tenue en arrivant ne compte pas. */
  private escLatch = true;
  private menuLatch = true;

  /** Une image : Échap enfoncé, Q (menu) enfoncé, fenêtre inactive (cachée ou sans focus). */
  update(esc: boolean, menu: boolean, focusLost: boolean): PauseAction {
    const escPressed = esc && !this.escLatch;
    const menuPressed = menu && !this.menuLatch;
    this.escLatch = esc;
    this.menuLatch = menu;
    if (!this.paused) {
      if (escPressed || focusLost) {
        this.paused = true;
        return 'pause';
      }
      return 'none';
    }
    if (menuPressed) return 'quit';
    if (escPressed && !focusLost) {
      this.paused = false;
      return 'resume';
    }
    return 'none';
  }
}
