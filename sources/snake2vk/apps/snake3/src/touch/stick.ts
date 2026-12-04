/** Part du rayon, au centre, où le joystick ne vise rien (le serpent va tout droit). */
export const DEAD_ZONE = 0.15;

/**
 * Joystick flottant : la base apparaît sous le doigt qui se pose, le bouton suit le doigt ; si le
 * doigt s'éloigne au-delà du rayon, la base le suit (on ne « sort » jamais du joystick). Un seul
 * doigt le pilote ; un nouveau doigt posé de ce côté le reprend (l'ancien a pu être perdu sans
 * annulation : un seul pouce par côté).
 */
export class Stick {
  private id: number | null = null;
  private bx = 0;
  private by = 0;
  private kx = 0;
  private ky = 0;

  constructor(public radius: number) {}

  get pointer(): number | null {
    return this.id;
  }

  down(id: number, x: number, y: number): void {
    this.id = id;
    this.bx = this.kx = x;
    this.by = this.ky = y;
  }

  move(id: number, x: number, y: number): void {
    if (id !== this.id) return;
    this.kx = x;
    this.ky = y;
    const d = Math.hypot(x - this.bx, y - this.by);
    if (d > this.radius) {
      const k = (d - this.radius) / d;
      this.bx += (x - this.bx) * k;
      this.by += (y - this.by) * k;
    }
  }

  up(id: number): void {
    if (id === this.id) this.reset();
  }

  reset(): void {
    this.id = null;
  }

  get aim(): number | null {
    if (this.id === null) return null;
    const dx = this.kx - this.bx;
    const dy = this.ky - this.by;
    if (Math.hypot(dx, dy) < DEAD_ZONE * this.radius) return null;
    return Math.atan2(dy, dx);
  }

  get base(): { x: number; y: number } | null {
    return this.id === null ? null : { x: this.bx, y: this.by };
  }

  get knob(): { x: number; y: number } | null {
    return this.id === null ? null : { x: this.kx, y: this.ky };
  }
}
