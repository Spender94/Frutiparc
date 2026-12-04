import { Container, type Filter, type Sprite, Text } from 'pixi.js';
import { HEIGHT, WIDTH } from './const';
import { FONT, type GameContext, type Mode } from './context';
import { fruitImageIndex } from './rules';

/** Frames du clip « screens » (titres dessinés dans l'image). */
export const SCREEN = {
  gameOver: 1,
  connexion: 2,
  resultat: 3,
  fruit: 4,
  text: 5,
} as const;

/** Centre du cercle du fruit dans la frame « Nouveau fruit », relatif au centre du panneau. */
const FRUIT_SLOT = { x: -131, y: 8 };

/**
 * Port de snake3/Text.as : panneau central (clip « screens »), texte en Verdana gras blanc.
 * L'apparition reprend asml.PopupFX (zoom élastique), coupé dans le port Eternaltwin.
 */
export class TextScreen implements Mode {
  readonly container = new Container();
  private readonly panel: Sprite;
  private readonly body: Text;
  private fruit: Sprite | null = null;
  private t = 0;
  private onPress: (() => void) | null = null;
  private keyLatch = true;
  /** Décalage vertical du texte (px), pour laisser de la place à un bouton sous lui. */
  private bodyDy = 0;
  /** Largeur des lignes (px) sans le cercle du fruit ; plus large en texte compact. */
  private wrap = 340;

  constructor(
    private readonly ctx: GameContext,
    parent: Container,
    screen: number,
    text: string,
  ) {
    this.container.position.set(WIDTH / 2, HEIGHT / 2);
    this.panel = ctx.lib.sprite('screens', screen);
    this.body = new Text({
      text,
      style: {
        fontFamily: FONT,
        fontWeight: 'bold',
        fontSize: 15,
        fill: 0xffffff,
        align: 'center',
        wordWrap: true,
        wordWrapWidth: 340,
        lineHeight: 21,
        dropShadow: { color: 0x2f6a00, alpha: 0.6, distance: 1, blur: 0, angle: Math.PI / 4 },
      },
    });
    this.body.anchor.set(0.5);
    this.container.addChild(this.panel, this.body);
    this.container.scale.set(0);
    parent.addChild(this.container);
    this.layout();
  }

  /** Filtres sur le fond du panneau seulement (thème d'événement), le texte reste intact. */
  setPanelFilters(filters: Filter[]): void {
    this.panel.filters = filters;
  }

  setScreen(screen: number): void {
    this.panel.texture = this.ctx.lib.texture('screens', screen);
  }

  setText(txt: string): void {
    this.body.text = txt;
    this.layout();
  }

  setFruit(id: number): void {
    this.fruit?.destroy();
    this.fruit = this.ctx.lib.sprite('fruit_type', fruitImageIndex(id));
    this.fruit.position.set(FRUIT_SLOT.x, FRUIT_SLOT.y);
    this.container.addChild(this.fruit);
    this.layout();
  }

  /** Clic (ou Entrée / Espace) pour continuer, une seule fois. */
  setPress(fn: () => void): void {
    this.onPress = fn;
    this.keyLatch = true;
    this.container.eventMode = 'static';
    this.container.cursor = 'pointer';
    this.container.removeAllListeners('pointertap');
    this.container.once('pointertap', () => this.fire());
  }

  private fire(): void {
    const fn = this.onPress;
    this.onPress = null;
    this.container.cursor = 'default';
    fn?.();
  }

  /** Texte centré sous le titre ; décalé à droite quand le cercle du fruit est affiché. */
  private layout(): void {
    const withFruit = this.fruit !== null;
    this.body.style.wordWrapWidth = withFruit ? 220 : this.wrap;
    this.body.position.set(withFruit ? 60 : 0, 18 + this.bodyDy);
  }

  /** Hauteur du texte affiché (px, dans le repère du panneau). */
  get textHeight(): number {
    return this.body.height;
  }

  /** Texte compact, pour un message long qui doit tenir dans le panneau avec un bouton (ajout Frutiback). */
  setCompact(): void {
    this.body.style.fontSize = 12.5;
    this.body.style.lineHeight = 17;
    this.wrap = 390;
    this.layout();
  }

  setTextOffset(dy: number): void {
    this.bodyDy = dy;
    this.layout();
  }

  main(): void {
    if (this.t < 1) {
      this.t = Math.min(1, this.t + 0.08 * this.ctx.clock.tmod);
      const k = 1 - Math.cos(this.t * Math.PI * 2.5) * Math.exp(-this.t * 5);
      this.container.scale.set(k);
    }
    if (this.onPress) {
      const down = this.ctx.keys.isDown(13) || this.ctx.keys.isDown(32);
      if (down && !this.keyLatch) this.fire();
      this.keyLatch = down;
    }
  }

  close(): void {
    this.container.destroy({ children: true });
  }
}
