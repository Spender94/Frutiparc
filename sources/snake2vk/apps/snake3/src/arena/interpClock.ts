const STEP_MS = 25;
/** Délai d'affichage minimal (pas) : un état tous les 2 pas, plus une marge. */
const MIN_DELAY = 4;
/** Délai au plus (pas) : 300 ms, au-delà les autres serpents seraient trop en retard. */
const MAX_DELAY = 12;
/** Durée (ms) sur laquelle on observe les à-coups de livraison. */
const WINDOW_MS = 3000;
/** Écart (pas) au-delà duquel on saute en avant au lieu de rattraper. */
const JUMP = 10;

/**
 * Instant (en pas du serveur) auquel afficher les autres serpents. Le délai suit les à-coups de
 * livraison des états observés sur les 3 dernières secondes (serveur qui se fige, réseau
 * irrégulier) : assez pour avoir toujours deux états qui encadrent l'instant affiché, sans plus.
 * L'instant affiché avance en douceur (ralentit ou accélère un peu) et ne recule jamais.
 */
export class InterpClock {
  /** États reçus : heure d'arrivée et avance du pas sur notre horloge (pas - heure). */
  private samples: { at: number; lead: number }[] = [];
  private render: number | null = null;
  private last = 0;

  onSnapshot(tick: number, now: number): void {
    this.samples.push({ at: now, lead: tick - now / STEP_MS });
    while (this.samples.length > 0 && this.samples[0]!.at < now - WINDOW_MS) this.samples.shift();
  }

  renderTick(now: number): number {
    if (this.samples.length === 0) return this.render ?? 0;
    let best = -Infinity;
    let worst = Infinity;
    for (const s of this.samples) {
      best = Math.max(best, s.lead);
      worst = Math.min(worst, s.lead);
    }
    const delay = Math.min(MAX_DELAY, MIN_DELAY + Math.ceil(best - worst));
    const target = now / STEP_MS + best - delay;
    if (this.render === null || target - this.render > JUMP) this.render = target;
    else {
      // En retard sur la cible : on accélère un peu ; en avance : on ralentit franchement (jusqu'à
      // l'arrêt si l'écart est grand), pour ne jamais dépasser les états reçus.
      const dt = (now - this.last) / STEP_MS;
      const err = target - (this.render + dt);
      const rate = err < -JUMP ? 0 : 1 + Math.max(-0.5, Math.min(0.1, err * 0.1));
      this.render += dt * rate;
    }
    this.last = now;
    return this.render;
  }

  /** Tout oublier (réapparition, reconnexion). */
  reset(): void {
    this.samples = [];
    this.render = null;
  }
}
