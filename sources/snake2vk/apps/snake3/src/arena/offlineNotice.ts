import { Container, Graphics, Text } from 'pixi.js';
import { FONT, type GameContext, type Mode } from '../game/context';
import { SCREEN, TextScreen } from '../game/textScreen';

export const OFFLINE_NOTICE =
  'Vous allez jouer contre des bots dans cette partie.\nLe mode multijoueur sera bientôt en\u00a0ligne.';

const BUTTON_W = 136;
const BUTTON_H = 38;
/** Espace entre le texte et le bouton. */
const GAP = 20;
/** Décalage vertical que TextScreen ajoute au texte (son centre est à +18 du centre du panneau). */
const TEXT_BASE_Y = 18;

/** Le panneau dessiné est 8 px plus haut que l'origine de son image (l'ombre portée est en bas). */
const PANEL_OFFSET_Y = -8;

/**
 * Centre verticalement le bloc « texte, espace, bouton » sur le centre du panneau (`centerY` : centre du
 * panneau dessiné) : renvoie le centre du texte et celui du bouton (px, repère du panneau, origine au centre).
 */
export function centeredLayout(
  textHeight: number,
  gap: number,
  buttonHeight: number,
  centerY = 0,
): { textY: number; buttonY: number } {
  const top = centerY - (textHeight + gap + buttonHeight) / 2;
  return { textY: top + textHeight / 2, buttonY: top + textHeight + gap + buttonHeight / 2 };
}

/** Bouton jaune du menu (comme ses flèches) : liseré blanc, ombre portée, texte à contour. */
function validateButton(onTap: () => void): Container {
  const v = new Container();
  const shadow = new Graphics().roundRect(-BUTTON_W / 2, -BUTTON_H / 2 + 3, BUTTON_W, BUTTON_H, BUTTON_H / 2).fill({ color: 0x000000, alpha: 0.28 });
  const body = new Graphics()
    .roundRect(-BUTTON_W / 2, -BUTTON_H / 2, BUTTON_W, BUTTON_H, BUTTON_H / 2)
    .fill(0xffc21a)
    .stroke({ color: 0xffffff, width: 3 });
  // Reflet sur la moitié haute, pour un relief discret.
  const shine = new Graphics()
    .roundRect(-BUTTON_W / 2 + 6, -BUTTON_H / 2 + 4, BUTTON_W - 12, BUTTON_H / 2 - 4, (BUTTON_H / 2 - 4) / 2)
    .fill({ color: 0xffffff, alpha: 0.28 });
  const label = new Text({
    text: 'Valider',
    style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 17, fill: 0xffffff, stroke: { color: 0x9a5200, width: 3, join: 'round' } },
  });
  label.anchor.set(0.5);
  v.addChild(shadow, body, shine, label);
  v.eventMode = 'static';
  v.cursor = 'pointer';
  v.on('pointerdown', () => v.scale.set(0.94));
  v.on('pointerupoutside', () => v.scale.set(1));
  v.on('pointertap', (e) => {
    e.stopPropagation();
    v.scale.set(1);
    onTap();
  });
  return v;
}

/** Message affiché avant l'Arène quand aucun serveur n'est configuré ; « Valider » (ou Entrée) lance la partie. */
export class OfflineNotice implements Mode {
  private readonly panel: TextScreen;

  constructor(ctx: GameContext, onContinue: () => void, parent: Container = ctx.root, text = OFFLINE_NOTICE, compact = false) {
    this.panel = new TextScreen(ctx, parent, SCREEN.text, text);
    if (compact) this.panel.setCompact();
    // Texte et bouton forment un bloc centré, horizontalement (tout est centré en x) et verticalement.
    const { textY, buttonY } = centeredLayout(this.panel.textHeight, GAP, BUTTON_H, PANEL_OFFSET_Y);
    this.panel.setTextOffset(textY - TEXT_BASE_Y);
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      onContinue();
    };
    // Le bouton est dans le panneau : il suit son animation d'ouverture.
    const button = validateButton(go);
    button.position.set(0, buttonY);
    this.panel.container.addChild(button);
    this.panel.setPress(go);
  }

  main(): void {
    this.panel.main();
  }

  close(): void {
    this.panel.close();
  }
}
