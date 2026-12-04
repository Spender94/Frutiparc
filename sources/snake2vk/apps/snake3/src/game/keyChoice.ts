import { Container, Graphics, Text } from 'pixi.js';
import { BACK, CANCEL, Keypad, OK, SHIFT, SPACE } from '../touch/keypad';
import { ButtonRow } from '../touch/buttonRow';
import { WIDTH } from './const';
import { FONT, type GameContext, type Mode } from './context';
import { readText } from './clipboard';
import { findKey, KEY_LENGTH, normalizeKey } from './seedMap';
import { SCREEN, TextScreen } from './textScreen';

const BAD_KEY = `${KEY_LENGTH} caractères, sans 0, O, 1, I ni L`;

/**
 * Mise en page du panneau (repère du panneau, origine au centre de l'image ; le panneau dessiné va
 * d'environ -118 à +110). Chaque étape : un titre, une phrase, puis la ligne des boutons, l'action
 * principale (jaune) à droite.
 */
const TITLE_Y = -76;
const BUTTONS_Y = 72;
/** Boutons du bas : assez compacts pour tenir à deux dans le panneau. */
const BUTTON_SIZE = { fontSize: 15, height: 42, minWidth: 110, padding: 30 };
/** La clé : une case par caractère, comme un code, et « Coller » à droite. */
const CELL_W = 34;
const CELL_H = 42;
const CELL_GAP = 6;
const CELLS_W = KEY_LENGTH * CELL_W + (KEY_LENGTH - 1) * CELL_GAP;
const PASTE_W = 86;
const CELLS_LEFT = -(CELLS_W + 12 + PASTE_W) / 2;
const CELLS_Y = -8;
const PASTE_X = CELLS_LEFT + CELLS_W + 12 + PASTE_W / 2;

const TITLE_STYLE = { fontFamily: FONT, fontWeight: 'bold', fontSize: 21, fill: 0xffffff, stroke: { color: 0x2f6a00, width: 4, join: 'round' } } as const;
const BODY_STYLE = { fontFamily: FONT, fontWeight: 'bold', fontSize: 14, lineHeight: 20, fill: 0xffffff, align: 'center' } as const;

function label(text: string, style: object, y: number): Text {
  const t = new Text({ text, style });
  t.anchor.set(0.5);
  t.position.set(0, y);
  return t;
}

/**
 * Entraînement (ajout Frutiparc), en deux temps pour ne pas mêler les deux choix :
 *   1. « Nouvelle partie » ou « Rejouer une partie » ;
 *   2. pour rejouer : la clé dans une case (tapée, ou collée avec « Coller » / Ctrl+V), puis « Jouer ».
 * Au toucher, la case ouvre un clavier dessiné dans le jeu, comme la saisie du pseudo de l'arène.
 * « Copier » n'est pas ici : il est à l'écran de fin de partie, là où la clé est donnée.
 */
export class KeyChoice implements Mode {
  private readonly panel: TextScreen;
  /** Étape 1 (le choix) et étape 2 (la clé), dans le panneau : elles suivent son animation d'ouverture. */
  private readonly choiceView = new Container();
  private readonly keyView = new Container();
  private step: 'choice' | 'key' = 'choice';
  private value = '';
  private error = '';
  private done = false;
  private readonly onKeyDown = (e: KeyboardEvent) => this.key(e);
  /**
   * Ouverture du panneau (ms) : l'appui sur Entrée qui l'a ouvert depuis le menu, ou sa répétition, ne doit
   * pas lancer aussitôt une nouvelle partie.
   */
  private readonly openedAt = performance.now();
  /** Ctrl+V / Cmd+V, ou « Coller » du menu du navigateur. */
  private readonly onPaste = (e: ClipboardEvent) => this.paste(e.clipboardData?.getData('text') ?? '');
  private touchView: Container | null = null;
  private keypad: Keypad | null = null;
  private touchValue: Text | null = null;
  private touchHelp: Text | null = null;
  /** Les six cases de la clé : fond redessiné à chaque frappe, et leur caractère. */
  private readonly cells: { bg: Graphics; ch: Text }[] = [];
  private readonly help: Text;

  constructor(
    private readonly ctx: GameContext,
    private readonly onNew: () => void,
    private readonly onKey: (key: string) => void,
    private readonly onCancel: () => void,
    private readonly parent: Container = ctx.root,
  ) {
    this.panel = new TextScreen(ctx, parent, SCREEN.text, '');
    const c = this.panel.container;
    c.addChild(this.choiceView, this.keyView);
    const row = (view: Container, x = 0) => {
      const h = new Container();
      h.x = x - WIDTH / 2;
      view.addChild(h);
      return h;
    };

    // Étape 1 : le choix.
    this.choiceView.addChild(
      label('Entraînement', TITLE_STYLE, TITLE_Y),
      label('Une partie sans classement, pour t’exercer,\nou une partie déjà jouée, grâce à sa clé.', BODY_STYLE, -22),
    );
    new ButtonRow(
      [
        { label: 'Rejouer une partie', onTap: () => this.showKeyStep() },
        { label: 'Nouvelle partie', onTap: () => this.startNew(), primary: true },
      ],
      BUTTONS_Y,
      row(this.choiceView),
      BUTTON_SIZE,
    );

    // Étape 2 : la clé, une case par caractère.
    this.keyView.addChild(
      label('Rejouer une partie', TITLE_STYLE, TITLE_Y),
      label('La clé est donnée à la fin de chaque partie.', { ...BODY_STYLE, fontSize: 13 }, -46),
    );
    const cells = new Container();
    // Au toucher, les cases ouvrent le clavier dessiné ; au clavier, on tape directement.
    cells.eventMode = 'static';
    cells.cursor = 'text';
    cells.on('pointertap', (e) => {
      e.stopPropagation();
      if (this.ctx.touch.active) this.openKeypad();
    });
    for (let i = 0; i < KEY_LENGTH; i++) {
      const bg = new Graphics();
      bg.position.set(CELLS_LEFT + i * (CELL_W + CELL_GAP), CELLS_Y - CELL_H / 2);
      const ch = new Text({ text: '', style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 24, fill: 0x1f3a05 } });
      ch.anchor.set(0.5);
      ch.position.set(CELLS_LEFT + i * (CELL_W + CELL_GAP) + CELL_W / 2, CELLS_Y + 1);
      cells.addChild(bg, ch);
      this.cells.push({ bg, ch });
    }
    this.help = label('', { ...BODY_STYLE, fontSize: 12 }, CELLS_Y + 40);
    this.keyView.addChild(cells, this.help);
    new ButtonRow([{ label: 'Coller', onTap: () => this.pasteFromClipboard() }], CELLS_Y, row(this.keyView, PASTE_X), {
      minWidth: PASTE_W,
      height: CELL_H,
      fontSize: 14,
    });
    new ButtonRow(
      [
        { label: 'Retour', onTap: () => this.showChoiceStep() },
        { label: 'Jouer', onTap: () => (this.ctx.touch.active && !this.value ? this.openKeypad() : this.submit()), primary: true },
      ],
      BUTTONS_Y,
      row(this.keyView),
      BUTTON_SIZE,
    );

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('paste', this.onPaste);
    this.showChoiceStep();
  }

  private showChoiceStep(): void {
    if (this.done) return;
    this.step = 'choice';
    this.choiceView.visible = true;
    this.keyView.visible = false;
  }

  private showKeyStep(): void {
    if (this.done) return;
    this.ctx.play('sound_selmenu');
    this.step = 'key';
    this.choiceView.visible = false;
    this.keyView.visible = true;
    this.error = '';
    this.refresh();
  }

  private key(e: KeyboardEvent): void {
    if (this.done || this.keypad || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' && (e.repeat || performance.now() - this.openedAt < 300)) return;
    if (this.step === 'choice') {
      if (e.key === 'Enter') return this.startNew();
      if (e.key === 'Escape') return this.cancel();
      return;
    }
    if (e.key === 'Enter') return this.submit();
    if (e.key === 'Escape') return this.showChoiceStep();
    if (e.key === 'Backspace') {
      e.preventDefault();
      this.value = this.value.slice(0, -1);
    } else if (/^[a-z0-9]$/i.test(e.key) && this.value.length < KEY_LENGTH) {
      this.value += e.key.toUpperCase();
    } else return;
    this.error = '';
    this.refresh();
  }

  /** Clé collée : on la reprend dans le texte (même avec « Clé de la partie : » autour). */
  private paste(text: string): void {
    if (this.done) return;
    // Coller une clé depuis le choix mène directement à l'étape de la clé.
    if (this.step === 'choice') this.showKeyStep();
    const key = findKey(text);
    if (key) this.value = key;
    this.error = key ? '' : 'Pas de clé dans le texte collé';
    this.ctx.play('sound_selmenu');
    this.refresh();
  }

  /** « Coller » : le presse-papiers (le navigateur peut demander l'accord). */
  private pasteFromClipboard(): void {
    if (this.done) return;
    void readText().then((t) => (t === null ? this.pasteRefused() : this.paste(t)));
  }

  private pasteRefused(): void {
    this.error = 'Presse-papiers refusé : Ctrl+V ou tape la clé';
    this.refresh();
  }

  private startNew(): void {
    if (this.done) return;
    this.done = true;
    this.ctx.play('sound_selmenu');
    this.onNew();
  }

  private submit(): void {
    if (this.done) return;
    const key = normalizeKey(this.value);
    if (!key) {
      this.error = this.value ? BAD_KEY : 'Tape ou colle la clé de la partie';
      this.refresh();
      return;
    }
    this.done = true;
    this.ctx.play('sound_selmenu');
    this.onKey(key);
  }

  private cancel(): void {
    if (this.done) return;
    this.done = true;
    this.onCancel();
  }

  private openKeypad(): void {
    if (this.done || this.keypad) return;
    this.ctx.play('sound_selmenu');
    this.panel.container.visible = false;
    const view = this.ctx.screen.view;
    const v = new Container();
    const shade = new Graphics().rect(-WIDTH, -WIDTH, WIDTH * 3, WIDTH * 3).fill({ color: 0x07030f, alpha: 0.7 });
    shade.eventMode = 'static';
    const cx = (view.left + view.right) / 2;
    const title = new Text({ text: 'Clé de la partie à rejouer', style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 20, fill: 0xffffff } });
    title.anchor.set(0.5);
    title.position.set(cx, view.top + 34);
    const box = new Graphics().roundRect(cx - 120, view.top + 62, 240, 54, 14).fill({ color: 0xffffff, alpha: 0.95 }).stroke({ color: 0x83ca22, width: 4 });
    this.touchValue = new Text({ text: '', style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 28, letterSpacing: 4, fill: 0x1f3a05 } });
    this.touchValue.anchor.set(0.5);
    this.touchValue.position.set(cx, view.top + 89);
    this.touchHelp = new Text({ text: '', style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 13, fill: 0xffffff, align: 'center', wordWrap: true, wordWrapWidth: 520 } });
    this.touchHelp.anchor.set(0.5, 0);
    this.touchHelp.position.set(cx, view.top + 128);
    v.addChild(shade, title, box, this.touchValue, this.touchHelp);
    this.parent.addChild(v);
    this.touchView = v;
    // « Coller », à droite de la case.
    const pasteHolder = new Container();
    pasteHolder.position.set(cx + 190 - WIDTH / 2, 0);
    v.addChild(pasteHolder);
    new ButtonRow([{ label: 'Coller', onTap: () => this.pasteFromClipboard() }], view.top + 89, pasteHolder);
    this.keypad = new Keypad(v, view, (k) => this.tapKey(k));
    // Une clé s'écrit en majuscules : le clavier les montre.
    this.keypad.setShift(true);
    this.refresh();
  }

  /** « Annuler » du clavier dessiné : retour à l'étape de la clé, la saisie gardée. */
  private closeKeypad(): void {
    this.touchView?.destroy({ children: true });
    this.touchView = null;
    this.keypad = null;
    this.touchValue = null;
    this.touchHelp = null;
    this.panel.container.visible = true;
    this.refresh();
  }

  private tapKey(k: string): void {
    if (this.done) return;
    if (k === OK) return this.submit();
    if (k === CANCEL) return this.closeKeypad();
    if (k === SHIFT || k === SPACE) return;
    if (k === BACK) this.value = this.value.slice(0, -1);
    else if (/^[a-z0-9]$/i.test(k) && this.value.length < KEY_LENGTH) this.value += k.toUpperCase();
    else return;
    this.error = '';
    this.ctx.play('sound_selmenu');
    this.refresh();
  }

  private refresh(): void {
    if (this.touchValue && this.touchHelp) {
      this.touchValue.text = `${this.value}_`;
      this.touchHelp.text = this.error || `${KEY_LENGTH} caractères, donnés à la fin de chaque partie`;
      this.touchHelp.style.fill = this.error ? 0xffb45a : 0xffffff;
    }
    // Case remplie : blanche ; case à remplir : liseré jaune ; erreur : liseré orange.
    const bad = this.error !== '' && !this.error.startsWith('Clé ');
    this.cells.forEach(({ bg, ch }, i) => {
      const filled = i < this.value.length;
      const next = i === this.value.length;
      ch.text = this.value[i] ?? '';
      bg.clear()
        .roundRect(0, 3, CELL_W, CELL_H, 9)
        .fill({ color: 0x000000, alpha: 0.18 })
        .roundRect(0, 0, CELL_W, CELL_H, 9)
        .fill({ color: 0xffffff, alpha: filled ? 0.97 : 0.6 })
        .stroke({ color: bad ? 0xff8a3d : next ? 0xffc21a : 0x2f6a00, width: next || bad ? 3 : 2 });
    });
    const hint = this.ctx.touch.active ? 'Touche la case pour écrire la clé' : 'Entrée : jouer, Échap : retour';
    this.help.text = this.error || hint;
    // Erreur en jaune (lisible sur le vert), le reste en blanc.
    this.help.style.fill = bad ? 0xffe27a : 0xffffff;
  }

  main(): void {
    this.panel.main();
  }

  close(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('paste', this.onPaste);
    this.touchView?.destroy({ children: true });
    this.panel.close();
  }
}
