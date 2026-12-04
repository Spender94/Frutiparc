import { Key, type Keyboard } from '@frutiback/mt-engine';
import { Container, Graphics, Text } from 'pixi.js';
import { FONT } from '../game/context';
import { inCircle, type Circle, type Layout } from './layout';
import { Stick } from './stick';
import { quadrant, steer, type ControlState, type Turn } from './steer';

/** Points d'une ellipse tournée (Graphics ne tourne pas une forme seule). */
function ellipse(cx: number, cy: number, rx: number, ry: number, ang: number): number[] {
  const pts: number[] = [];
  for (let i = 0; i < 20; i++) {
    const t = (i / 20) * Math.PI * 2;
    const x = Math.cos(t) * rx;
    const y = Math.sin(t) * ry;
    pts.push(cx + x * Math.cos(ang) - y * Math.sin(ang), cy + x * Math.sin(ang) + y * Math.cos(ang));
  }
  return pts;
}

/** Lièvre qui court, vers la droite, centré en (cx, cy) ; `s` : demi-largeur. Icône d'Accélérer. */
export function drawHare(g: Graphics, cx: number, cy: number, s: number, color = 0xffffff): void {
  const fill = { color, alpha: 0.95 };
  g.poly(ellipse(cx - 0.08 * s, cy + 0.08 * s, 0.46 * s, 0.26 * s, -0.12)).fill(fill); // corps
  g.poly(ellipse(cx - 0.42 * s, cy + 0.3 * s, 0.3 * s, 0.11 * s, 0.35)).fill(fill); // patte arrière
  g.poly(ellipse(cx + 0.36 * s, cy + 0.3 * s, 0.24 * s, 0.07 * s, -0.55)).fill(fill); // pattes avant
  g.circle(cx + 0.4 * s, cy - 0.16 * s, 0.2 * s).fill(fill); // tête
  g.poly(ellipse(cx + 0.24 * s, cy - 0.56 * s, 0.07 * s, 0.32 * s, -0.55)).fill(fill); // oreilles
  g.poly(ellipse(cx + 0.36 * s, cy - 0.58 * s, 0.07 * s, 0.3 * s, -0.3)).fill(fill);
  g.circle(cx - 0.56 * s, cy - 0.04 * s, 0.1 * s).fill(fill); // queue
  // Traits de vitesse derrière le lièvre.
  for (const [dy, len] of [[-0.3, 0.3], [0, 0.4], [0.3, 0.26]] as const) {
    g.moveTo(cx - 0.78 * s, cy + dy * s).lineTo(cx - (0.78 + len) * s, cy + dy * s).stroke({ color, width: Math.max(2, 0.07 * s), alpha: 0.8, cap: 'round' });
  }
}

const ARROWS = { right: Key.RIGHT, up: Key.UP, left: Key.LEFT, down: Key.DOWN } as const;
const BUTTONS = ['boost', 'action', 'reverse', 'pause'] as const;
type ButtonName = (typeof BUTTONS)[number];

/** État de pilotage + joystick + Accélérer → touches à tenir (sans Pixi, testé). */
export class ControlKeys {
  private turn: Turn = 0;

  /** `keys` : ← → ↑ du joueur (ctx.keyConfig). */
  constructor(private readonly keys: readonly number[]) {}

  held(state: ControlState | null, aim: number | null, boost: boolean): Set<number> {
    const out = new Set<number>();
    if (!state) {
      this.turn = 0;
      return out;
    }
    const [left, right, up] = this.keys;
    if (state.fourWay) {
      // Potion jaune : ↑ est une direction, Accélérer ne la tient pas.
      if (aim !== null) out.add(ARROWS[quadrant(aim)]);
      this.turn = 0;
      return out;
    }
    if (boost) out.add(up!);
    this.turn = steer(aim, state.heading, this.turn, state.turnStep / 2);
    if (this.turn === -1) out.add(left!);
    if (this.turn === 1) out.add(right!);
    return out;
  }
}

/**
 * Calque des commandes tactiles, en coordonnées écran, au-dessus du jeu : joystick flottant dans
 * une moitié d'écran, Accélérer / Action / Inverser et Pause. Visible seulement en mode tactile
 * pendant une partie ; il enfonce des touches virtuelles, le jeu ne voit que le clavier.
 */
export class TouchControls {
  readonly view = new Container();
  private layout: Layout | null = null;
  private readonly stick = new Stick(60);
  private readonly logic: ControlKeys;
  private boostId: number | null = null;
  private held = new Set<number>();
  private state: ControlState | null = null;
  private readonly stickG = new Graphics();
  private readonly buttons: Record<ButtonName, { g: Graphics; label: Text }>;

  constructor(
    private readonly keys: Keyboard,
    keyConfig: readonly number[],
    private readonly isTouch: () => boolean,
    /** Appui sur Action (petite vibration). */
    private readonly onAction: () => void = () => undefined,
  ) {
    this.logic = new ControlKeys(keyConfig);
    this.view.addChild(this.stickG);
    const make = (icon: string) => {
      const g = new Graphics();
      const label = new Text({ text: icon, style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 24, fill: 0xffffff } });
      label.anchor.set(0.5);
      this.view.addChild(g, label);
      return { g, label };
    };
    this.buttons = { boost: make(''), action: make('✦'), reverse: make('⇅'), pause: make('‖') };
    this.view.eventMode = 'static';
    this.view.hitArea = { contains: (x: number, y: number) => this.hits(x, y) };
    this.view.on('pointerdown', (e) => this.pointerDown(e.pointerId, e.global.x, e.global.y));
    this.view.on('globalpointermove', (e) => this.pointerMove(e.pointerId, e.global.x, e.global.y));
    // Pixi n'écoute pas le `pointercancel` natif : main.ts le transmet à cancel().
    for (const ev of ['pointerup', 'pointerupoutside'] as const) this.view.on(ev, (e) => this.pointerUp(e.pointerId));
    this.view.visible = false;
  }

  /** Nouvelle mise en page (rotation, changement de main) : tout est relâché. */
  setLayout(l: Layout): void {
    this.layout = l;
    this.stick.radius = l.stickRadius;
    this.release();
  }

  /** Une image, avant la logique du jeu : `state` null hors partie (menus, pause, fin). */
  update(state: ControlState | null): void {
    this.state = this.isTouch() ? state : null;
    if (!this.state) this.release();
    const next = this.logic.held(this.state, this.stick.aim, this.boostId !== null);
    for (const k of this.held) if (!next.has(k)) this.keys.release(k);
    for (const k of next) this.keys.press(k);
    this.held = next;
    this.draw();
  }

  private release(): void {
    this.stick.reset();
    this.boostId = null;
    for (const k of this.held) this.keys.release(k);
    this.held.clear();
  }

  private hits(x: number, y: number): boolean {
    const l = this.layout;
    if (!l || !this.state) return false;
    if (inCircle(l.pause, x, y) || inCircle(l.boost, x, y) || inCircle(l.action, x, y)) return true;
    if (this.state.canReverse && inCircle(l.reverse, x, y)) return true;
    return l.stickSide === 'left' ? x < l.width / 2 : x >= l.width / 2;
  }

  /** Doigt annulé par le système (geste, appel) : relâché comme s'il s'était levé. */
  cancel(id: number): void {
    this.pointerUp(id);
  }

  /** Perte de focus, onglet caché : tout est relâché. */
  cancelAll(): void {
    this.release();
  }

  pointerMove(id: number, x: number, y: number): void {
    this.stick.move(id, x, y);
  }

  pointerDown(id: number, x: number, y: number): void {
    const l = this.layout;
    if (!l || !this.state) return;
    if (inCircle(l.pause, x, y)) return this.keys.tap(Key.ESCAPE);
    if (inCircle(l.boost, x, y)) {
      this.boostId = id;
      return;
    }
    if (inCircle(l.action, x, y)) {
      this.keys.tap(Key.SPACE);
      this.onAction();
      return;
    }
    if (this.state.canReverse && inCircle(l.reverse, x, y)) return this.keys.tap(Key.DOWN);
    this.stick.down(id, x, y);
  }

  pointerUp(id: number): void {
    this.stick.up(id);
    if (id === this.boostId) this.boostId = null;
  }

  private draw(): void {
    const l = this.layout;
    this.view.visible = !!l && !!this.state;
    if (!l || !this.state) return;
    const g = this.stickG.clear();
    const base = this.stick.base ?? l.stickRest;
    const knob = this.stick.knob ?? l.stickRest;
    const on = this.stick.base !== null;
    g.circle(base.x, base.y, l.stickRadius).fill({ color: 0x000000, alpha: on ? 0.18 : 0.08 }).stroke({ color: 0xffffff, width: 3, alpha: on ? 0.55 : 0.25 });
    g.circle(knob.x, knob.y, l.stickRadius * 0.45).fill({ color: 0xffffff, alpha: on ? 0.6 : 0.25 });
    for (const name of BUTTONS) {
      const b = this.buttons[name];
      const c: Circle = l[name];
      const shown = name !== 'reverse' || this.state.canReverse;
      b.g.visible = b.label.visible = shown;
      if (!shown) continue;
      const pressed = name === 'boost' && this.boostId !== null;
      b.g
        .clear()
        .circle(c.x, c.y, c.r * (pressed ? 0.92 : 1))
        .fill({ color: 0xffffff, alpha: pressed ? 0.4 : 0.18 })
        .stroke({ color: 0xffffff, width: 3, alpha: 0.55 });
      if (name === 'boost') drawHare(b.g, c.x, c.y, c.r * (pressed ? 0.6 : 0.64));
      b.label.position.set(c.x, c.y);
      b.label.style.fontSize = c.r * 0.8;
    }
  }
}
