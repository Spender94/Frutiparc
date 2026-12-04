/**
 * Équivalent de `Std.tmod` / `Std.deltaT` de la lib asml (Motion Twin).
 *
 * Deux nombres à ne pas confondre (relus dans snake3.swf) :
 * - l'en-tête du SWF dit 40 images/s : la cadence à laquelle Flash rejoue les timelines et
 *   appelle le code « à chaque image » ;
 * - `Std.wantedFPS` vaut 32 : l'image « nominale » à laquelle `Std.tmod` ramène les vitesses.
 *   À 40 images/s, tmod vaut donc 0,8. Le portage comptait sur 40 : le serpent, les sauts, la
 *   frutibarre, la durée de vie des fruits… tout allait 25 % trop vite.
 *
 * - `tmod` : 1 quand il s'est écoulé 1/32 s ; les vitesses « par image » du code d'origine se
 *   multiplient par lui.
 * - `frames` : le nombre d'images Flash (1/40 s) écoulées. Pour le code d'origine qui avançait
 *   d'un cran par image SANS tmod (rotation de la flèche bleue, traînées de fruits, timelines
 *   du .fla), et pour les ajouts Frutiback réglés à l'œil sur cette base.
 * - `deltaT` : la durée de l'image en secondes (timers des bonus, popups).
 */
export const WANTED_FPS = 32;
/** Cadence du SWF (en-tête de snake3.swf). */
export const SWF_FPS = 40;

/** Au-delà (en images Flash), on considère que le jeu a « sauté » (onglet caché…) et on borne. */
export const MAX_TMOD = 3;

export class Clock {
  tmod = WANTED_FPS / SWF_FPS;
  frames = 1;
  deltaT = 1 / SWF_FPS;

  update(deltaMS: number): void {
    const frameMS = 1000 / SWF_FPS;
    this.frames = Math.min(Math.max(deltaMS / frameMS, 0.01), MAX_TMOD);
    this.deltaT = (this.frames * frameMS) / 1000;
    this.tmod = this.deltaT * WANTED_FPS;
  }

  /** `Std.tmod = 1` : utilisé par le code d'origine après un menu lent. */
  reset(): void {
    this.tmod = 1;
    this.frames = SWF_FPS / WANTED_FPS;
    this.deltaT = 1 / WANTED_FPS;
  }
}
