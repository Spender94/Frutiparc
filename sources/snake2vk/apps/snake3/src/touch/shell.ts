import { vibrate, type HapticKind } from './haptics';
import type { TouchMode } from './touchMode';

/** Pause demandée par le téléphone : portrait (tant qu'il dure) ou sortie du plein écran (une image). */
export class PauseRequest {
  portrait = false;
  private pulse = false;

  exitedFullscreen(): void {
    this.pulse = true;
  }

  get interrupted(): boolean {
    return this.portrait || this.pulse;
  }

  endFrame(): void {
    this.pulse = false;
  }
}

type WakeLock = { release(): Promise<void> };

/**
 * Ce qui fait « appli » sur téléphone : plein écran et paysage bloqué (Android ; Safari sur iPhone
 * ne le permet pas), pause en portrait ou en quittant le plein écran, écran qui reste allumé
 * pendant une partie, vibrations. Tous les refus du navigateur sont ignorés en silence.
 */
export class Shell {
  readonly pause = new PauseRequest();
  private lock: WakeLock | null = null;
  private awake = false;
  private readonly portrait = matchMedia('(orientation: portrait)');

  constructor(private readonly touch: TouchMode) {
    this.portrait.addEventListener('change', () => this.refreshPortrait());
    this.refreshPortrait();
    let full = false;
    document.addEventListener('fullscreenchange', () => {
      const now = document.fullscreenElement !== null;
      if (full && !now) this.pause.exitedFullscreen();
      full = now;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.awake) void this.requestLock();
    });
  }

  /** Portrait sur une page plein écran (téléphone) : l'écran « Tourne ton téléphone » est affiché. */
  refreshPortrait(): void {
    this.pause.portrait = this.portrait.matches && document.documentElement.classList.contains('mobile');
  }

  /** À appeler pendant un geste du joueur (toucher d'une entrée du menu principal). */
  enterFullscreen(): void {
    if (!this.touch.active || !document.fullscreenEnabled || document.fullscreenElement) return;
    document.documentElement
      .requestFullscreen({ navigationUI: 'hide' })
      .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
      .catch(() => undefined);
  }

  /** Écran allumé pendant une partie (Wake Lock), relâché au menu. */
  setAwake(on: boolean): void {
    if (on === this.awake) return;
    this.awake = on;
    if (on) void this.requestLock();
    else {
      void this.lock?.release().catch(() => undefined);
      this.lock = null;
    }
  }

  haptic(kind: HapticKind): void {
    vibrate(kind, this.touch.active, navigator);
  }

  endFrame(): void {
    this.pause.endFrame();
  }

  private async requestLock(): Promise<void> {
    const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLock> } }).wakeLock;
    if (!wl || this.lock) return;
    try {
      this.lock = await wl.request('screen');
      // Relâché par le navigateur (onglet caché) : on le redemandera au retour.
      (this.lock as WakeLock & { addEventListener?: (t: string, f: () => void) => void }).addEventListener?.('release', () => (this.lock = null));
    } catch {
      this.lock = null;
    }
  }
}
