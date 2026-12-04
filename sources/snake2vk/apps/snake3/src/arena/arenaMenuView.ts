import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { FONT, type GameContext } from '../game/context';
import { loadArenaMenuImage } from './arenaTheme';

/** Les images du menu sont dessinées à 3× (comme les atlas HD) : affichées au tiers. */
const MENU_IMAGE_RES = 3;

/**
 * Étiquette « new » posée en haut à droite de l'entrée, dessinée par le jeu (et non dans
 * l'image) pour pouvoir la retirer le jour où le mode ne sera plus nouveau. Jaune des flèches du
 * menu, bord blanc et tranche plus foncée, comme un bouton en relief.
 */
function makeNewBadge(): Container {
  const c = new Container();
  const w = 86;
  const h = 40;
  const r = h / 2;
  const edge = new Graphics().roundRect(-w / 2, -h / 2 + 6, w, h, r).fill(0xc77700);
  const face = new Graphics().roundRect(-w / 2, -h / 2, w, h, r).fill(0xffcc00).stroke({ width: 4, color: 0xffffff });
  const shine = new Graphics().roundRect(-w / 2 + 10, -h / 2 + 5, w - 20, h / 2 - 6, (h / 2 - 6) / 2).fill({ color: 0xffffff, alpha: 0.35 });
  const t = new Text({
    text: 'new',
    style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 21, fill: 0xffffff, stroke: { color: 0xa85a00, width: 4 } },
  });
  t.anchor.set(0.5);
  t.y = 1;
  c.addChild(edge, face, shine, t);
  c.rotation = 0.18;
  return c;
}

/**
 * Entrée « Arène » du menu : l'image déclarée dans arena.json (`menu`) dès qu'elle est chargée,
 * un visuel provisoire en attendant (ou s'il n'y en a pas), et l'étiquette « new ».
 */
export function makeArenaMenuView(ctx: GameContext): Container {
  const c = new Container();
  const placeholder = new Container();
  const bg = new Graphics().roundRect(-130, -55, 260, 110, 24).fill(0x009900).stroke({ width: 6, color: 0xffffff });
  const t = new Text({ text: 'Arène', style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 44, fill: 0xffffff } });
  t.anchor.set(0.5);
  placeholder.addChild(bg, t);
  const badge = makeNewBadge();
  badge.position.set(120, -50);
  c.addChild(placeholder, badge);
  void loadArenaMenuImage(import.meta.env.BASE_URL, ctx.event).then((tex) => {
    // Le menu a pu être quitté pendant le chargement.
    if (!tex || c.destroyed) return;
    const img = new Sprite(tex);
    img.anchor.set(0.5);
    img.scale.set(1 / MENU_IMAGE_RES);
    placeholder.destroy({ children: true });
    c.addChildAt(img, 0);
    badge.position.set(img.width * 0.3, -img.height * 0.42);
  });
  return c;
}
