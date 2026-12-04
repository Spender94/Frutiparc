import type { Container } from 'pixi.js';
import { HEIGHT, WIDTH } from '../game/const';
import type { Bounds } from '../game/snake';

/** Caméra centrée sur le serpent du joueur ; peut trembler (explosions, tonnerre). */
export class Camera {
  x = 0;
  y = 0;
  /** Amplitude de la secousse en px, amortie à chaque image. */
  shake = 0;
  /** Zone de l'écran en coordonnées du jeu : le terrain 700×480, plus large sur téléphone. */
  screen: Bounds = { left: 0, top: 0, right: WIDTH, bottom: HEIGHT };
  /** Grondement (tonnerre) : amplitude de départ en px, images restantes et durée totale. */
  private rumble = 0;
  private rumbleT = 0;
  private rumbleLength = 0;

  /** Tremblement long qui faiblit jusqu'à s'arrêter (le sol qui gronde), en plus des secousses. */
  quake(frames: number, amplitude: number): void {
    this.rumble = amplitude;
    this.rumbleT = frames;
    this.rumbleLength = frames;
  }

  apply(world: Container): void {
    const amp = this.shake + (this.rumbleT > 0 ? this.rumble * (this.rumbleT / this.rumbleLength) : 0);
    const sx = amp > 0 ? (Math.random() - 0.5) * amp : 0;
    const sy = amp > 0 ? (Math.random() - 0.5) * amp : 0;
    const { left, top, right, bottom } = this.screen;
    world.position.set((left + right) / 2 - this.x + sx, (top + bottom) / 2 - this.y + sy);
    this.shake = this.shake > 0.5 ? this.shake * 0.85 : 0;
    if (this.rumbleT > 0) this.rumbleT--;
  }

  /** Zone visible, élargie d'une marge pour ne pas voir les objets surgir au bord. */
  view(margin = 80): Bounds {
    const hw = (this.screen.right - this.screen.left) / 2;
    const hh = (this.screen.bottom - this.screen.top) / 2;
    return {
      left: this.x - hw - margin,
      right: this.x + hw + margin,
      top: this.y - hh - margin,
      bottom: this.y + hh + margin,
    };
  }
}
