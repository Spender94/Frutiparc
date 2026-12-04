import type { SoundManager } from '@frutiback/mt-engine';
import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { coverRect } from '../touch/layout';
import { DEFAULT_KEYS, HEIGHT, WIDTH } from './const';
import { CHANNEL_MUSIC_1, CHANNEL_MUSIC_2, CHANNEL_SOUNDS, type GameContext, type Mode } from './context';
import { writeSave, type SaveData } from './save';

/** Nom d'une touche, pour la grille des commandes (champ `toucheCode` du panneau d'origine). */
export function keyName(code: number): string {
  const special: Record<number, string> = { 37: 'gauche', 39: 'droite', 38: 'haut', 40: 'bas', 32: 'espace' };
  if (special[code]) return special[code];
  if (code >= 48 && code <= 57) return String(code - 48);
  if (code >= 65 && code <= 90) return String.fromCharCode(code);
  if (code >= 96 && code <= 105) return `pav ${code - 96}`;
  return String(code);
}

/** Libellé d'un réglage dans sa pilule : « activée » pour la musique, « activés » pour les effets. */
export function onOffLabel(kind: 'music' | 'effects', on: boolean): string {
  if (kind === 'music') return on ? 'activée' : 'désactivée';
  return on ? 'activés' : 'désactivés';
}

/**
 * Résolution de rendu d'un texte : le jeu est agrandi avec la fenêtre (`scale`), et un texte dessiné à
 * la résolution de l'écran seul serait étiré, donc flou. On le dessine à `densité × échelle`.
 */
export function textResolution(devicePixelRatio: number, scale: number): number {
  return Math.min(4, Math.max(1, devicePixelRatio * scale));
}

/** Applique les réglages de la sauvegarde aux canaux de son (au démarrage et à chaque bascule). */
export function applySoundOptions(sound: SoundManager, save: SaveData): void {
  sound.enable(CHANNEL_MUSIC_1, save.music);
  sound.enable(CHANNEL_MUSIC_2, save.music);
  sound.enable(CHANNEL_SOUNDS, save.effects);
}

// Poses d'auteur relevées dans le SWF. Origine des coordonnées du panneau : (PANEL_X, PANEL_Y) ; le
// dessin commence 9,68 px plus haut.
const PANEL_X = 120;
const PANEL_Y = 29.84;
const PANEL_TOP = -9.68;

const LABEL = 'Verdana14St, Verdana, sans-serif';
const LABEL_SMALL = 'Verdana12StB, Verdana, sans-serif';
const LABEL_COLOR = 0xdaeea2;

// Touches des joueurs 2 à 4 (le Battle à plusieurs sur un clavier n'est pas encore actif) : 1 2 3, K L M, pavé 7 8 9.
const OTHER_PLAYERS_KEYS = [49, 50, 51, 75, 76, 77, 103, 104, 105];
const GRID_COLUMNS = [179.9, 279, 379.45];
const GRID_ROWS = [215.5, 238.1, 260.45, 282.5];

/**
 * Port de snake3/MenuOptions.as : le panneau centré, avec ses libellés écrits en texte (champs de
 * texte du SWF), trois zones cliquables (musique, effets sonores, retour au menu) et la grille des
 * touches. « Formatter l'encyclopédie » reste masqué, comme dans l'original (`format._visible = false`).
 */
export class MenuOptions implements Mode {
  private readonly container = new Container();
  private readonly bg: Sprite;
  private readonly musicValue: Text;
  private readonly effectsValue: Text;
  private readonly texts: Text[] = [];
  private resolution = 0;

  constructor(
    private readonly ctx: GameContext,
    private readonly onBack: () => void,
  ) {
    this.bg = new Sprite(ctx.lib.texture('menuBackground'));
    const panel = new Sprite(ctx.lib.texture('optionPanel'));
    panel.position.set(PANEL_X, PANEL_Y + PANEL_TOP);
    this.container.addChild(this.bg, panel);

    this.text('musique', 23, 53, 14, false, 'left', LABEL);
    this.text('effets sonores', 23, 101, 14, false, 'left', LABEL);
    this.text('Controles :', 23, 151, 14, false, 'left', LABEL);
    this.text('Retour au Menu >', 300, 406, 14, false, 'left', LABEL);
    this.musicValue = this.text('', 160, 70, 12, true, 'center', LABEL_SMALL);
    this.effectsValue = this.text('', 160, 118, 12, true, 'center', LABEL_SMALL);
    this.refresh();

    const keys = [...ctx.keyConfig, ...OTHER_PLAYERS_KEYS];
    for (let p = 0; p < 4; p++) {
      this.text(`joueur ${p + 1} :`, 36, 219 + p * 22, 12, true, 'left', LABEL_SMALL);
      for (let i = 0; i < 3; i++) {
        const code = keys[p * 3 + i] ?? DEFAULT_KEYS[i] ?? 0;
        this.text(keyName(code), GRID_COLUMNS[i]!, GRID_ROWS[p]! + 9, 12, true, 'center', LABEL_SMALL, 0xffffff);
      }
    }

    this.zone(18, 52, 285, 26, () => this.toggle('music'));
    this.zone(18, 100, 285, 26, () => this.toggle('effects'));
    this.zone(290, 385, 180, 30, () => {
      this.ctx.play('sound_retmenu');
      this.onBack();
    });
    ctx.root.addChild(this.container);
    this.main();
  }

  /** Texte posé sur la ligne de base `y` du panneau, comme un `fillText`. */
  private text(content: string, x: number, y: number, size: number, bold: boolean, align: 'left' | 'center', family: string, color = LABEL_COLOR): Text {
    const t = new Text({
      text: content,
      style: { fontFamily: family, fontSize: size, fontWeight: bold ? 'bold' : 'normal', fill: color },
    });
    t.anchor.set(align === 'center' ? 0.5 : 0, 0.82);
    t.position.set(PANEL_X + x, PANEL_Y + y);
    this.container.addChild(t);
    this.texts.push(t);
    return t;
  }

  private zone(x: number, y: number, w: number, h: number, onTap: () => void): void {
    const g = new Graphics().rect(PANEL_X + x, PANEL_Y + y, w, h).fill({ color: 0xffffff, alpha: 0.001 });
    g.eventMode = 'static';
    g.cursor = 'pointer';
    g.on('pointertap', onTap);
    this.container.addChild(g);
  }

  private toggle(kind: 'music' | 'effects'): void {
    const { save } = this.ctx;
    save[kind] = !save[kind];
    applySoundOptions(this.ctx.sound, save);
    writeSave(save);
    this.ctx.play('sound_option');
    this.refresh();
  }

  private refresh(): void {
    this.musicValue.text = onOffLabel('music', this.ctx.save.music);
    this.effectsValue.text = onOffLabel('effects', this.ctx.save.effects);
  }

  main(): void {
    // Texte net à toute taille de fenêtre : l'échelle vient de la matrice du conteneur (mise à jour à chaque image).
    const wt = this.container.worldTransform;
    const res = textResolution(window.devicePixelRatio || 1, Math.hypot(wt.a, wt.b));
    if (Math.abs(res - this.resolution) > 0.05) {
      this.resolution = res;
      for (const t of this.texts) t.resolution = res;
    }
    const c = coverRect(this.ctx.screen.view, WIDTH, HEIGHT);
    this.bg.position.set(c.x, c.y);
    this.bg.setSize(c.w, c.h);
  }

  close(): void {
    this.container.destroy({ children: true });
  }
}
