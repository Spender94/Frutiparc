import { Key } from '@frutiback/mt-engine';
import { Container, FillGradient, Graphics, Text } from 'pixi.js';
import { HEIGHT, WIDTH } from './const';
import { FONT, type GameContext, type Mode } from './context';

interface Choice {
  label: string;
  hint: string;
  night: boolean;
  icon: (g: Graphics) => void;
}

/** Les deux modes ; en Difficile, les fruits rapportent `hardScore` fois plus de points. */
function choices(hardScore: number): readonly Choice[] {
  const bonus = hardScore === 2 ? 'les fruits valent double !' : `les fruits valent ×${hardScore} !`;
  return [
    { label: 'Facile', hint: 'Le terrain reste éclairé.', night: false, icon: lanternIcon },
    {
      label: 'Difficile',
      hint: hardScore > 1 ? `De nuit, gare aux frayeurs… mais ${bonus}` : 'Mode nuit : seule une faible lueur vous éclaire… gare aux frayeurs !',
      night: true,
      icon: moonIcon,
    },
  ];
}

const PANEL_W = 480;
const PANEL_H = 372;
const CARD_W = 206;
const CARD_H = 128;
const CARD_Y = 84;

export const ORANGE = 0xff9a3c;
export const LAVENDER = 0xc9b6f0;
export const INK = 0x140c24;
/** Texte courant en Verdana normal (FONT, le gras des panneaux, est réservé aux titres). */
export const BODY = 'Verdana, sans-serif';

/**
 * Panneau d'un événement (ajout Frutiback) : affiché par-dessus le menu quand on lance
 * « Challenge ». Présente l'événement et ses deux modes ; Difficile = mode nuit.
 * ← → pour choisir, Entrée / Espace pour jouer, Échap pour revenir au menu ; ou à la souris.
 */
export class DifficultyChoice implements Mode {
  private readonly container = new Container();
  private readonly panel = new Container();
  private readonly cards: { root: Container; frame: Graphics; glow: Graphics }[] = [];
  private readonly choices: readonly Choice[];
  private index = 0;
  private latch = true;
  private done = false;
  private t = 0;
  private pulse = 0;

  constructor(
    private readonly ctx: GameContext,
    title: string,
    intro: string,
    hardScore: number,
    private readonly onChoose: (night: boolean) => void,
    private readonly onCancel: () => void,
  ) {
    this.choices = choices(hardScore);
    // Au-delà du terrain : couvre aussi les côtés d'un écran de téléphone.
    const shade = new Graphics().rect(-WIDTH, -HEIGHT, WIDTH * 3, HEIGHT * 3).fill({ color: 0x07030f, alpha: 0.62 });
    shade.eventMode = 'static';
    shade.on('pointertap', () => this.cancel());

    const badge = new Container();
    const badgeText = new Text({
      text: 'ÉVÉNEMENT EN COURS',
      style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 10, fill: ORANGE, letterSpacing: 2 },
    });
    badgeText.anchor.set(0.5);
    const bw = badgeText.width + 22;
    badge.addChild(
      new Graphics().roundRect(-bw / 2, -10, bw, 20, 10).fill({ color: ORANGE, alpha: 0.12 }).stroke({ color: ORANGE, width: 1, alpha: 0.7 }),
      badgeText,
    );
    badge.position.set(0, -158);

    const heading = new Text({
      text: title,
      style: {
        fontFamily: 'Alba',
        fontSize: 52,
        fill: new FillGradient({
          type: 'linear',
          start: { x: 0, y: 0 },
          end: { x: 0, y: 1 },
          colorStops: [
            { offset: 0, color: 0xffe08a },
            { offset: 1, color: 0xff7a1a },
          ],
          textureSpace: 'local',
        }),
        stroke: { color: INK, width: 7, join: 'round' },
      },
    });
    heading.anchor.set(0.5);
    heading.position.set(0, -120);
    // Halo de citrouille derrière le titre.
    const halo = new Graphics().ellipse(0, -120, 150, 34).fill(
      new FillGradient({
        type: 'radial',
        center: { x: 0.5, y: 0.5 },
        innerRadius: 0,
        outerCenter: { x: 0.5, y: 0.5 },
        outerRadius: 0.5,
        colorStops: [
          { offset: 0, color: 'rgba(255,154,60,0.28)' },
          { offset: 1, color: 'rgba(255,154,60,0)' },
        ],
        textureSpace: 'local',
      }),
    );

    const text = new Text({
      text: intro,
      style: { fontFamily: BODY, fontSize: 13, fill: 0xece4ff, align: 'center', wordWrap: true, wordWrapWidth: 410, lineHeight: 19 },
    });
    text.anchor.set(0.5, 0);
    text.position.set(0, -78);

    const modes = new Text({
      text: 'Deux modes de jeu pour cet événement :',
      style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 11, fill: LAVENDER },
    });
    modes.anchor.set(0.5);
    modes.position.set(0, 2);

    const footer = new Text({
      text: '← →  choisir     Entrée  jouer     Échap  revenir',
      style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 9.5, fill: LAVENDER },
    });
    footer.alpha = 0.6;
    footer.anchor.set(0.5);
    footer.position.set(0, PANEL_H / 2 - 18);

    this.panel.addChild(eventPanel(PANEL_W, PANEL_H), badge, halo, heading, text, modes);
    this.choices.forEach((c, i) => this.panel.addChild(this.card(c, i)));
    this.panel.addChild(footer);

    this.panel.position.set(WIDTH / 2, HEIGHT / 2);
    this.panel.scale.set(0);
    this.container.addChild(shade, this.panel);
    ctx.root.addChild(this.container);
    this.focus(0, true);
  }

  private card(c: Choice, i: number): Container {
    const root = new Container();
    root.position.set((i - 0.5) * (CARD_W + 18), CARD_Y);
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.on('pointerover', () => this.focus(i));
    root.on('pointertap', () => {
      this.focus(i);
      this.choose();
    });
    const glow = new Graphics()
      .roundRect(-CARD_W / 2 - 5, -CARD_H / 2 - 5, CARD_W + 10, CARD_H + 10, 18)
      .fill({ color: ORANGE, alpha: 0.18 });
    const frame = new Graphics();
    const icon = new Graphics();
    c.icon(icon);
    icon.position.set(0, -32);
    const label = new Text({ text: c.label, style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 17, fill: 0xffffff } });
    label.anchor.set(0.5);
    label.position.set(0, 4);
    const hint = new Text({
      text: c.hint,
      style: { fontFamily: BODY, fontSize: 10.5, fill: 0xd9ccf7, align: 'center', wordWrap: true, wordWrapWidth: CARD_W - 28, lineHeight: 14 },
    });
    hint.anchor.set(0.5, 0);
    hint.position.set(0, 18);
    root.addChild(glow, frame, icon, label, hint);
    this.cards.push({ root, frame, glow });
    return root;
  }

  private focus(i: number, silent = false): void {
    if (i !== this.index && !silent) this.ctx.play('sound_rotmenu');
    this.index = i;
    this.cards.forEach(({ root, frame, glow }, k) => {
      const on = k === i;
      frame
        .clear()
        .roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 14)
        .fill({ color: on ? 0x3d2a66 : 0x1c1233, alpha: 0.95 })
        .stroke({ color: on ? ORANGE : LAVENDER, width: on ? 2.5 : 1, alpha: on ? 1 : 0.35 });
      glow.visible = on;
      root.alpha = on ? 1 : 0.7;
      root.scale.set(on ? 1.03 : 1);
    });
  }

  private choose(): void {
    if (this.done) return;
    this.done = true;
    this.ctx.play('sound_selmenu');
    this.onChoose(this.choices[this.index]!.night);
  }

  private cancel(): void {
    if (this.done) return;
    this.done = true;
    this.ctx.play('sound_retmenu');
    this.onCancel();
  }

  main(): void {
    // Ajout Frutiback, réglé sur la cadence du SWF (pas sur Std.tmod).
    const tmod = this.ctx.clock.frames;
    // Apparition élastique, comme les panneaux de partie (asml.PopupFX).
    if (this.t < 1) {
      this.t = Math.min(1, this.t + 0.08 * tmod);
      this.panel.scale.set(1 - Math.cos(this.t * Math.PI * 2.5) * Math.exp(-this.t * 5));
    }
    // La carte choisie « respire » doucement.
    this.pulse += 0.06 * tmod;
    const sel = this.cards[this.index];
    if (sel) sel.glow.alpha = 0.6 + 0.4 * Math.sin(this.pulse);

    const keys = this.ctx.keys;
    const l = keys.isDown(Key.LEFT);
    const r = keys.isDown(Key.RIGHT);
    const enter = keys.isDown(Key.ENTER) || keys.isDown(Key.SPACE);
    const esc = keys.isDown(Key.ESCAPE);
    if (!this.latch && !this.done) {
      if (l) this.focus(0);
      if (r) this.focus(1);
      if (enter) this.choose();
      else if (esc) this.cancel();
    }
    this.latch = l || r || enter || esc;
  }

  /** Fermé par le menu (annulation, ou menu fermé par la transition vers la partie). */
  close(): void {
    if (!this.container.destroyed) this.container.destroy({ children: true });
  }
}

/**
 * Fond des panneaux d'événement : dégradé violet, liseré orangé et toiles d'araignée dans les
 * coins. Centré en (0, 0) et cliquable (bloque les clics vers ce qui est dessous).
 */
export function eventPanel(w: number, h: number): Container {
  const bg = new Graphics()
    .roundRect(-w / 2, -h / 2, w, h, 22)
    .fill(
      new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 0, y: 1 },
        colorStops: [
          { offset: 0, color: 0x2f2052 },
          { offset: 1, color: 0x120a22 },
        ],
        textureSpace: 'local',
      }),
    )
    .stroke({ color: LAVENDER, width: 2, alpha: 0.55 });
  bg.eventMode = 'static';
  // Liseré intérieur orangé, comme une lueur de citrouille.
  const rim = new Graphics()
    .roundRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 17)
    .stroke({ color: ORANGE, width: 1, alpha: 0.25 });
  const webs = new Graphics();
  web(webs, -w / 2 + 4, -h / 2 + 4, 1, 88);
  web(webs, w / 2 - 4, -h / 2 + 4, -1, 70);
  webs.stroke({ color: LAVENDER, width: 1, alpha: 0.28 });
  // Les toiles partent des coins : on les découpe à la forme arrondie du panneau.
  const websMask = new Graphics()
    .roundRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 20)
    .fill(0xffffff);
  webs.mask = websMask;
  const root = new Container();
  root.addChild(bg, rim, websMask, webs);
  return root;
}

/** Toile d'araignée dans un coin : rayons et fils légèrement affaissés (trait posé ensuite). */
function web(g: Graphics, x: number, y: number, dir: 1 | -1, r: number): void {
  const rays = 6;
  const angle = (k: number) => (k / (rays - 1)) * (Math.PI / 2);
  for (let k = 0; k < rays; k++) {
    const a = angle(k);
    g.moveTo(x, y).lineTo(x + dir * Math.cos(a) * r, y + Math.sin(a) * r);
  }
  for (const f of [0.3, 0.55, 0.8, 1]) {
    for (let k = 0; k < rays - 1; k++) {
      const a0 = angle(k);
      const a1 = angle(k + 1);
      const am = (a0 + a1) / 2;
      const p0 = { x: x + dir * Math.cos(a0) * r * f, y: y + Math.sin(a0) * r * f };
      const p1 = { x: x + dir * Math.cos(a1) * r * f, y: y + Math.sin(a1) * r * f };
      const c = { x: x + dir * Math.cos(am) * r * f * 0.86, y: y + Math.sin(am) * r * f * 0.86 };
      g.moveTo(p0.x, p0.y).quadraticCurveTo(c.x, c.y, p1.x, p1.y);
    }
  }
}

/** Facile : une lanterne allumée. */
export function lanternIcon(g: Graphics): void {
  g.circle(0, 2, 20).fill({ color: ORANGE, alpha: 0.18 });
  g.circle(0, 2, 13).fill({ color: ORANGE, alpha: 0.25 });
  g.roundRect(-8, -9, 16, 22, 5).fill(0xffc35a).stroke({ color: 0x8a4a12, width: 1.5 });
  g.roundRect(-4, -4, 8, 12, 3).fill(0xfff2c4);
  g.rect(-9, -12, 18, 4).fill(0x5a3416);
  g.rect(-9, 12, 18, 3).fill(0x5a3416);
  g.moveTo(-5, -12).quadraticCurveTo(0, -20, 5, -12).stroke({ color: 0x5a3416, width: 1.5 });
}

/** Difficile : un croissant de lune et deux étoiles. */
export function moonIcon(g: Graphics): void {
  g.circle(0, 0, 20).fill({ color: LAVENDER, alpha: 0.12 });
  // Croissant : arc extérieur du disque, puis retour par l'arc du disque qui le « mord ».
  const [x1, y1, r1] = [-2, 0, 14];
  const [x2, y2, r2] = [5, -4, 12];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(r1 * r1 - a * a);
  const px = x1 + (a * dx) / d;
  const py = y1 + (a * dy) / d;
  const pts = [
    { x: px + (h * dy) / d, y: py - (h * dx) / d },
    { x: px - (h * dy) / d, y: py + (h * dx) / d },
  ];
  const ang = (cx: number, cy: number, p: { x: number; y: number }) => Math.atan2(p.y - cy, p.x - cx);
  g.arc(x1, y1, r1, ang(x1, y1, pts[0]!), ang(x1, y1, pts[1]!), true)
    .arc(x2, y2, r2, ang(x2, y2, pts[1]!), ang(x2, y2, pts[0]!), false)
    .closePath()
    .fill(0xf3eccf);
  for (const [sx, sy, s] of [
    [13, 8, 3],
    [17, -11, 2],
  ] as const) {
    g.moveTo(sx, sy - s).lineTo(sx + s * 0.35, sy - s * 0.35).lineTo(sx + s, sy).lineTo(sx + s * 0.35, sy + s * 0.35)
      .lineTo(sx, sy + s).lineTo(sx - s * 0.35, sy + s * 0.35).lineTo(sx - s, sy).lineTo(sx - s * 0.35, sy - s * 0.35)
      .closePath().fill(0xf3eccf);
  }
}
