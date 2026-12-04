import { Text, type Sprite } from 'pixi.js';
import { HEIGHT, WIDTH } from './const';
import { FONT, type GameContext, type Mode } from './context';

/**
 * Port de snake3/Transition.as : le masque « snakeMask » (une tête de serpent)
 * se referme sur l'écran courant, on change d'écran quand il est fermé,
 * puis il se rouvre sur le nouveau.
 */
export class Transition implements Mode {
  private readonly mask: Sprite;
  private size = 400;
  private reversed = false;
  /** Images passées masque fermé, à attendre la fin du chargement (ajout Frutiback). */
  private waited = 0;
  private waitText: Text | null = null;

  constructor(
    private readonly ctx: GameContext,
    public mode: Mode | null,
    private readonly next: () => Mode | null,
    private readonly done: (mode: Mode | null) => void,
    /**
     * Faux tant que l'écran suivant ne peut pas s'ouvrir : le jeu se charge encore derrière le
     * menu (voir `Library.ready`). Le masque reste fermé jusque-là.
     */
    private readonly canOpen: () => boolean = () => true,
  ) {
    this.mask = ctx.lib.sprite('snakeMask');
    this.mask.position.set(WIDTH / 2, HEIGHT / 2);
    ctx.root.parent?.addChild(this.mask);
    ctx.root.mask = this.mask;
    this.main();
  }

  /** Manager.forceNextMode pendant une transition : on rouvre directement vers le nouvel écran. */
  restart(): void {
    this.reversed = false;
  }

  main(): void {
    this.size -= this.ctx.clock.tmod * 15;
    this.mask.scale.set(Math.abs(this.size) / 100);
    this.mode?.main();

    if (!this.reversed && this.size < 0 && !this.canOpen()) {
      this.size = 0;
      this.wait();
      return;
    }
    if (!this.reversed && this.size < 0) {
      this.waitText?.destroy();
      this.waitText = null;
      this.reversed = true;
      this.mode?.close();
      this.mode = this.next();
    }
    if (this.size < -400) {
      const m = this.mode;
      this.mode = null;
      this.done(m);
    }
  }

  /** Connexion lente : au bout d'un tiers de seconde, on dit qu'on charge. */
  private wait(): void {
    this.waited += this.ctx.clock.frames;
    if (this.waited < 13) return;
    if (!this.waitText) {
      this.waitText = new Text({ text: '', style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 18, fill: 0xffffff } });
      this.waitText.anchor.set(0.5);
      this.waitText.position.set(WIDTH / 2, HEIGHT / 2);
      this.ctx.root.parent?.addChild(this.waitText);
    }
    const s = this.ctx.lib.failed ? 'Chargement impossible : recharge la page.' : 'Chargement…';
    if (this.waitText.text !== s) this.waitText.text = s;
  }

  close(): void {
    this.waitText?.destroy();
    this.mode?.close();
    this.ctx.root.mask = null;
    this.mask.destroy();
  }
}
