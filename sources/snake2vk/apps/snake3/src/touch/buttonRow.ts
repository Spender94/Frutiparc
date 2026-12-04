import { Container, Graphics, Text } from 'pixi.js';
import { WIDTH } from '../game/const';
import { FONT, type GameContext } from '../game/context';
import { writeSave } from '../game/save';

export interface RowButton {
  label: string;
  onTap: () => void;
  /** Action principale du panneau : bouton jaune, comme « Valider » et les flèches du menu. */
  primary?: boolean;
}

const BUTTON_H = 46;
/** Zone sensible au-delà du dessin (coordonnées 700×480, agrandies d'environ 0,8 sur téléphone). */
const PAD = 10;
const GAP = 14;

/** Rangée de boutons centrée, dans le style des panneaux (pause, fin de partie, connexion). */
export class ButtonRow {
  readonly container = new Container();

  constructor(buttons: RowButton[], y: number, parent: Container, size: { minWidth?: number; height?: number; fontSize?: number; padding?: number } = {}) {
    const H = size.height ?? BUTTON_H;
    const views = buttons.map((b) => {
      const v = new Container();
      const fontSize = size.fontSize ?? 16;
      const text = new Text({
        text: b.label,
        style: b.primary
          ? { fontFamily: FONT, fontWeight: 'bold', fontSize: fontSize + 1, fill: 0xffffff, stroke: { color: 0x9a5200, width: 3, join: 'round' } }
          : { fontFamily: FONT, fontWeight: 'bold', fontSize, fill: 0xffffff },
      });
      text.anchor.set(0.5);
      const w = Math.max(size.minWidth ?? 120, text.width + (size.padding ?? 36));
      const r = H / 2;
      // Ombre portée : les boutons se détachent du panneau.
      const shadow = new Graphics().roundRect(-w / 2, -H / 2 + 3, w, H, r).fill({ color: 0x000000, alpha: 0.25 });
      const bg = new Graphics()
        .roundRect(-w / 2, -H / 2, w, H, r)
        .fill(b.primary ? { color: 0xffc21a } : { color: 0x2f6a00, alpha: 0.92 })
        .stroke({ color: 0xffffff, width: 3 });
      // Reflet sur la moitié haute, pour un relief discret.
      const shine = new Graphics()
        .roundRect(-w / 2 + 6, -H / 2 + 4, w - 12, H / 2 - 4, (H / 2 - 4) / 2)
        .fill({ color: 0xffffff, alpha: b.primary ? 0.28 : 0.12 });
      v.addChild(shadow, bg, shine, text);
      v.eventMode = 'static';
      v.cursor = 'pointer';
      v.hitArea = { contains: (x: number, yy: number) => Math.abs(x) <= w / 2 + PAD && Math.abs(yy) <= H / 2 + PAD };
      v.on('pointerdown', () => v.scale.set(0.94));
      v.on('pointerupoutside', () => v.scale.set(1));
      v.on('pointertap', (e) => {
        e.stopPropagation();
        v.scale.set(1);
        b.onTap();
      });
      return { v, w };
    });
    const total = views.reduce((a, b) => a + b.w, 0) + GAP * (views.length - 1);
    let x = WIDTH / 2 - total / 2;
    for (const { v, w } of views) {
      v.position.set(x + w / 2, y);
      x += w + GAP;
      this.container.addChild(v);
    }
    parent.addChild(this.container);
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}

/** Bouton « Inverser les commandes » : joystick de l'autre côté, enregistré pour tous les modes. */
export function handednessButton(ctx: GameContext): RowButton {
  return {
    label: 'Inverser les commandes',
    onTap: () => {
      ctx.save.leftHanded = !ctx.save.leftHanded;
      writeSave(ctx.save);
      ctx.play('sound_selmenu');
      ctx.relayout();
    },
  };
}
