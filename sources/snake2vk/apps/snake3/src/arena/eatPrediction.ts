import { type ArenaFruit, fruitEaten, type Point } from '@frutiback/arena-core';

/** Un fruit mangé d'avance réapparaît si le serveur ne l'a pas retiré dans ce délai (ms). */
export const EAT_CONFIRM_MS = 300;

/**
 * Manger sans attendre le serveur : le fruit sous la tête prédite disparaît et le « glurps »
 * sonne tout de suite. Si le serveur n'est pas d'accord, le fruit revient.
 */
export class EatPrediction {
  private readonly hidden = new Map<number, number>();
  private readonly confirmed = new Set<number>();
  /** « glurps » déjà joués d'avance, à ne pas rejouer quand l'événement du serveur arrive. */
  private sounds = 0;

  /** Fruits que la tête avale (même règle que le serveur, `fruitEaten`) : cachés d'avance. */
  check(head: Point, headWidth: number, fruits: Iterable<ArenaFruit>, now: number): ArenaFruit[] {
    const out: ArenaFruit[] = [];
    for (const f of fruits) {
      if (this.hidden.has(f.uid)) continue;
      if (!fruitEaten(head, headWidth, f)) continue;
      this.hidden.set(f.uid, now);
      this.sounds++;
      out.push(f);
    }
    return out;
  }

  isHidden(uid: number): boolean {
    return this.hidden.has(uid);
  }

  /** Le serveur a retiré le fruit : la prédiction était juste. */
  confirm(uid: number): void {
    if (this.hidden.delete(uid)) this.confirmed.add(uid);
  }

  expire(now: number): void {
    for (const [uid, at] of this.hidden) if (now - at > EAT_CONFIRM_MS) this.hidden.delete(uid);
    this.confirmed.clear();
  }

  /** Tout oublier (réapparition). */
  reset(): void {
    this.hidden.clear();
    this.confirmed.clear();
    this.sounds = 0;
  }

  /** Vrai si un « glurps » a déjà été joué d'avance (et le décompte). */
  takeSound(): boolean {
    if (this.sounds === 0) return false;
    this.sounds--;
    return true;
  }
}
