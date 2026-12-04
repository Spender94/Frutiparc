import { Container, Graphics, Text } from 'pixi.js';
import { HEIGHT, WIDTH } from '../game/const';
import { FONT } from '../game/context';
import { ButtonRow, type RowButton } from '../touch/buttonRow';
import type { ConnectView } from './connectState';

const TEXTS: Record<Exclude<ConnectView, 'none'>, string> = {
  connecting: "Connexion à l'arène",
  waking: "Le serveur de l'Arène se réveille\n(jusqu'à une minute)\n\nÉchap : menu",
  failed: 'Le serveur ne répond pas.\n\nEntrée : jouer hors ligne contre les bots\nÉchap : menu',
  lost: 'Connexion perdue.\n\nR : réessayer · Entrée : jouer hors ligne\nÉchap : menu',
  outdated: 'Une nouvelle version du jeu est en ligne :\nrecharge la page.\n\nÉchap : menu',
};

/** Mêmes panneaux au toucher : les touches sont remplacées par des boutons. */
const TOUCH_TEXTS: Record<Exclude<ConnectView, 'none'>, string> = {
  connecting: "Connexion à l'arène",
  waking: "Le serveur de l'Arène se réveille\n(jusqu'à une minute)",
  failed: 'Le serveur ne répond pas.',
  lost: 'Connexion perdue.',
  outdated: 'Une nouvelle version du jeu est en ligne :\nrecharge la page.',
};

/** Ce que font les boutons tactiles des panneaux. */
export interface ConnectActions {
  menu(): void;
  offline(): void;
  retry(): void;
}

/** Panneaux de connexion de l'Arène en ligne (attente, réveil du serveur, échec, perte). */
export class ConnectScreen {
  readonly container = new Container();
  private readonly text = new Text({
    text: '',
    style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 18, fill: 0xffffff, align: 'center', stroke: { color: 0x1f4a00, width: 4 } },
  });
  private view: ConnectView = 'none';
  private row: ButtonRow | null = null;

  constructor(
    parent: Container,
    private readonly touch: () => boolean = () => false,
    private readonly actions: ConnectActions = { menu: () => undefined, offline: () => undefined, retry: () => undefined },
  ) {
    // Au-delà du terrain : couvre aussi les côtés d'un écran de téléphone.
    const shade = new Graphics().rect(-WIDTH, -HEIGHT, WIDTH * 3, HEIGHT * 3).fill({ color: 0x000000, alpha: 0.45 });
    this.text.anchor.set(0.5);
    this.text.position.set(WIDTH / 2, HEIGHT / 2);
    this.container.addChild(shade, this.text);
    this.container.visible = false;
    parent.addChild(this.container);
  }

  /** `t` : secondes écoulées, pour les points de suspension qui s'animent. */
  show(v: ConnectView, t: number): void {
    const touch = this.touch();
    if (v !== this.view) {
      this.row?.destroy();
      const list = v === 'none' ? [] : this.rowFor(v);
      this.row = touch && list.length > 0 ? new ButtonRow(list, HEIGHT - 70, this.container) : null;
    }
    this.view = v;
    this.container.visible = v !== 'none';
    if (v === 'none') return;
    const dots = v === 'connecting' || v === 'waking' ? '.'.repeat(1 + (Math.floor(t * 2) % 3)) : '';
    const [first, ...rest] = (touch ? TOUCH_TEXTS : TEXTS)[v].split('\n');
    const s = [first + dots, ...rest].join('\n');
    if (this.text.text !== s) this.text.text = s;
  }

  private rowFor(v: Exclude<ConnectView, 'none'>): RowButton[] {
    const menu = { label: 'Menu', onTap: () => this.actions.menu() };
    const offline = { label: 'Jouer hors ligne', onTap: () => this.actions.offline() };
    if (v === 'failed') return [offline, menu];
    if (v === 'lost') return [{ label: 'Réessayer', onTap: () => this.actions.retry() }, offline, menu];
    if (v === 'connecting') return [];
    return [menu];
  }

  get current(): ConnectView {
    return this.view;
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
