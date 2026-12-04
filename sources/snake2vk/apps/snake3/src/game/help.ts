import { Key } from '@frutiback/mt-engine';
import { Container, Graphics, Text } from 'pixi.js';
import { HEIGHT, WIDTH } from './const';
import { FONT, type GameContext } from './context';
import { BODY, eventPanel, lanternIcon, moonIcon } from './difficulty';
import { type PanelStyle, panelStyleFor } from './helpStyle';
import { CREDITS_LINE, type HelpPage } from '../arena/arenaHelp';
import { isEmbedded } from './embed';
import type { EventHelp } from './events';
import { drawDisc, SOUND_BUTTON } from './soundToggle';

const PANEL_W = 660;
const PANEL_H = 456;
const COLUMN_W = 292;
const COLUMNS_Y = -PANEL_H / 2 + 96;
const TOUCH_FOOTER = isEmbedded() ? 'Touche pour fermer' : `Touche pour fermer · ${CREDITS_LINE}`;

/** Ombre légère du texte sur le lime des panneaux du jeu (lisibilité du blanc) ; aucune sur le panneau d'événement. */
function shadowFor(style: PanelStyle): { dropShadow?: { color: number; alpha: number; distance: number; blur: number; angle: number } } {
  return style.kind === 'game' ? { dropShadow: { color: 0x1f4a00, alpha: 0.55, distance: 1, blur: 0, angle: Math.PI / 4 } } : {};
}

/** Fond des panneaux d'aide aux couleurs du jeu : le vert des Options, avec un liseré clair. Centré en (0, 0), cliquable. */
function gamePanel(w: number, h: number): Container {
  // Même lime que les panneaux de message (Game over, pause…), liseré blanc et ombre portée.
  const shadow = new Graphics().roundRect(-w / 2, -h / 2 + 6, w, h, 22).fill({ color: 0x000000, alpha: 0.28 });
  const bg = new Graphics().roundRect(-w / 2, -h / 2, w, h, 22).fill(0x6fb81c).stroke({ color: 0xffffff, width: 4 });
  bg.eventMode = 'static';
  const shine = new Graphics().roundRect(-w / 2 + 6, -h / 2 + 6, w - 12, 86, 17).fill({ color: 0xffffff, alpha: 0.12 });
  const panel = new Container();
  panel.addChild(shadow, bg, shine);
  return panel;
}

/** Section de panneau : titre (avec son pictogramme éventuel) puis une puce par ligne. */
interface Section {
  title: string;
  icon?: (g: Graphics) => void;
  items: string[];
}

/**
 * Aide (ajout Frutiback) : pastille « ? » à côté du bouton son, qui ouvre un panneau. Dans le mode
 * Arène, il explique ce mode ; ailleurs, ce que l'événement en cours change dans les deux modes du
 * solo (sans événement, la pastille n'apparaît qu'en Arène). Tant que le panneau est ouvert, le jeu
 * est figé (voir `blocking`).
 */
export class HelpButton {
  readonly view = new Container();
  /** Panneau, à placer sous les boutons mais au-dessus de tous les écrans. */
  readonly overlay = new Container();
  /** Panneau de l'événement (null sans événement) et panneau du mode Arène. */
  private readonly eventPanel: Container | null;
  private readonly eventTouchPanel: Container | null;
  private readonly arenaPanel: Container;
  /** Au toucher : aide de l'Arène et aide des commandes (avec les mentions), sans touches. */
  private readonly arenaTouchPanel: Container;
  private readonly touchPanel: Container;
  private panel: Container;
  /** Vrai quand l'écran en cours est le mode Arène : la pastille ouvre alors son aide. */
  arena = false;
  private readonly disc = new Graphics();
  private isOpen = false;
  private t = 1;
  private escLatch = false;
  /** Fermé avec Échap : le jeu attend qu'on relâche la touche (sinon elle le mettrait en pause). */
  private holdEsc = false;

  constructor(
    private readonly ctx: GameContext,
    x: number,
    event: { name: string; help: EventHelp } | null,
    arenaHelp: HelpPage,
    arenaTouchHelp: HelpPage,
    touchHelp: HelpPage,
  ) {
    this.view.position.set(x, SOUND_BUTTON.y);
    this.view.eventMode = 'static';
    this.view.cursor = 'pointer';
    this.view.hitArea = { contains: (x: number, y: number) => x * x + y * y <= (SOUND_BUTTON.r + 3) ** 2 };
    this.view.on('pointertap', () => (this.isOpen ? this.close() : this.open()));
    this.view.on('pointerover', () => this.setHover(true));
    this.view.on('pointerout', () => this.setHover(false));
    const mark = new Text({ text: '?', style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 15, fill: 0xffffff } });
    mark.anchor.set(0.5);
    mark.position.set(0.5, 0.5);
    this.view.addChild(this.disc, mark);
    drawDisc(this.disc, false);

    // Au-delà du terrain : couvre aussi les côtés d'un écran de téléphone.
    const shade = new Graphics().rect(-WIDTH, -HEIGHT, WIDTH * 3, HEIGHT * 3).fill({ color: 0x07030f, alpha: 0.62 });
    this.eventPanel = event
      ? this.buildPanel(event.name, {
          intro: event.help.intro,
          left: [
            { title: 'Dans les deux modes', items: event.help.common },
            { title: 'Facile', icon: lanternIcon, items: event.help.easy },
          ],
          right: [{ title: 'Difficile', icon: moonIcon, items: event.help.hard }],
        }, undefined, panelStyleFor(true))
      : null;
    this.eventTouchPanel = event
      ? this.buildPanel(event.name, {
          intro: event.help.intro,
          left: [
            { title: 'Dans les deux modes', items: event.help.common },
            { title: 'Facile', icon: lanternIcon, items: event.help.easy },
          ],
          right: [{ title: 'Difficile', icon: moonIcon, items: event.help.hard }],
        }, TOUCH_FOOTER, panelStyleFor(true))
      : null;
    // Hors événement, l'aide garde les couleurs normales du jeu (pas celles d'Halloween).
    const style = panelStyleFor(event !== null);
    this.arenaPanel = this.buildPanel('Arène', arenaHelp, undefined, style);
    this.arenaTouchPanel = this.buildPanel('Arène', arenaTouchHelp, TOUCH_FOOTER, style);
    this.touchPanel = this.buildPanel('Frutisnake 3', touchHelp, TOUCH_FOOTER, style);
    this.panel = this.eventPanel ?? this.arenaPanel;
    for (const p of [this.eventPanel, this.eventTouchPanel, this.arenaPanel, this.arenaTouchPanel, this.touchPanel]) {
      if (!p) continue;
      p.position.set(WIDTH / 2, HEIGHT / 2);
      p.visible = false;
    }
    this.overlay.addChild(shade, ...[this.eventPanel, this.eventTouchPanel].filter((p) => p !== null), this.arenaPanel, this.arenaTouchPanel, this.touchPanel);
    this.overlay.eventMode = 'static';
    this.overlay.on('pointertap', () => this.close());
    this.overlay.visible = false;
  }

  /** Vrai si la pastille a une aide à ouvrir sur l'écran en cours. */
  get available(): boolean {
    return this.arena || this.eventPanel !== null || this.ctx.touch.active;
  }

  /** Vrai tant que le jeu doit rester figé. */
  get blocking(): boolean {
    return this.isOpen || this.holdEsc;
  }

  update(): void {
    const esc = this.ctx.keys.isDown(Key.ESCAPE);
    if (this.isOpen && esc && !this.escLatch) {
      this.close();
      this.holdEsc = true;
    }
    if (!esc) this.holdEsc = false;
    this.escLatch = esc;

    // Apparition élastique, comme le panneau de choix de difficulté.
    if (this.isOpen && this.t < 1) {
      this.t = Math.min(1, this.t + 0.08 * this.ctx.clock.frames);
      this.panel.scale.set(1 - Math.cos(this.t * Math.PI * 2.5) * Math.exp(-this.t * 5));
    }
  }

  private setHover(on: boolean): void {
    this.view.scale.set(on ? 1.1 : 1);
    drawDisc(this.disc, on || this.isOpen);
  }

  private open(): void {
    this.isOpen = true;
    this.t = 0;
    this.panel.visible = false;
    const touch = this.ctx.touch.active;
    if (this.arena) this.panel = touch ? this.arenaTouchPanel : this.arenaPanel;
    else this.panel = (touch ? this.eventTouchPanel : this.eventPanel) ?? (touch ? this.touchPanel : this.arenaPanel);
    this.panel.visible = true;
    this.panel.scale.set(0);
    this.overlay.visible = true;
    this.ctx.play('sound_selmenu');
    drawDisc(this.disc, true);
  }

  private close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.overlay.visible = false;
    this.ctx.play('sound_retmenu');
    drawDisc(this.disc, false);
  }

  private buildPanel(
    title: string,
    page: { intro: string; left: Section[]; right: Section[] },
    footerText = 'Échap ou clic pour fermer',
    style: PanelStyle = panelStyleFor(false),
  ): Container {
    const panel = new Container();
    panel.addChild(style.kind === 'event' ? eventPanel(PANEL_W, PANEL_H) : gamePanel(PANEL_W, PANEL_H));

    const heading = new Text({
      text: title,
      style: { fontFamily: 'Alba', fontSize: 40, fill: style.title, stroke: { color: style.titleStroke, width: 6, join: 'round' } },
    });
    heading.anchor.set(0.5);
    heading.position.set(0, -PANEL_H / 2 + 40);
    const intro = new Text({ text: page.intro, style: { fontFamily: BODY, fontSize: 12, fill: style.muted, ...shadowFor(style) } });
    intro.anchor.set(0.5);
    intro.position.set(0, -PANEL_H / 2 + 74);
    panel.addChild(heading, intro);

    const left = -PANEL_W / 2 + 28;
    const right = PANEL_W / 2 - 28 - COLUMN_W;
    for (const [x, sections] of [
      [left, page.left],
      [right, page.right],
    ] as const) {
      let y = COLUMNS_Y;
      for (const sec of sections) y = section(panel, sec.title, sec.icon ?? null, sec.items, x, y, style) + 14;
    }
    const divider = new Graphics()
      .moveTo((left + COLUMN_W + right) / 2, COLUMNS_Y)
      .lineTo((left + COLUMN_W + right) / 2, PANEL_H / 2 - 42)
      .stroke({ color: style.muted, width: 1, alpha: style.kind === 'game' ? 0.35 : 0.18 });
    panel.addChild(divider);

    const footer = new Text({
      text: footerText,
      style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 9.5, fill: style.muted },
    });
    footer.alpha = 0.6;
    footer.anchor.set(0.5);
    footer.position.set(0, PANEL_H / 2 - 18);
    panel.addChild(footer);
    return panel;
  }
}

/** Titre de section (avec son pictogramme éventuel) puis une puce par ligne ; renvoie le bas. */
function section(
  parent: Container,
  title: string,
  icon: ((g: Graphics) => void) | null,
  items: string[],
  x: number,
  y: number,
  style: PanelStyle,
): number {
  let tx = x;
  if (icon) {
    const g = new Graphics();
    icon(g);
    g.scale.set(0.5);
    g.position.set(x + 9, y + 8);
    parent.addChild(g);
    tx += 24;
  }
  const head = new Text({ text: title, style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 13, fill: style.accent, ...shadowFor(style) } });
  head.position.set(tx, y);
  parent.addChild(head);
  y += 26;
  for (const item of items) {
    const dot = new Graphics().circle(x + 4, y + 7.5, 2).fill({ color: style.accent, alpha: 0.85 });
    const text = new Text({
      text: item,
      style: { fontFamily: BODY, fontSize: 11, fill: style.text, wordWrap: true, wordWrapWidth: COLUMN_W - 14, lineHeight: 15, ...shadowFor(style) },
    });
    text.position.set(x + 14, y);
    parent.addChild(dot, text);
    y += text.height + 4;
  }
  return y;
}
