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
 * Entraînement (ajout Frutiparc) : nouvelle partie, ou partie rejouée depuis sa clé. Au clavier, la clé se
 * tape directement dans le panneau (Entrée sans clé : nouvelle partie) ; au toucher, « Jouer une clé »
 * ouvre un clavier dessiné dans le jeu, comme la saisie du pseudo de l'arène.
 */
export class KeyChoice implements Mode {
  private readonly panel: TextScreen;
  private readonly buttons: ButtonRow;
  private value = '';
  private error = '';
  private done = false;
  private readonly onKeyDown = (e: KeyboardEvent) => this.key(e);
  /** Ctrl+V / Cmd+V, ou « Coller » du menu du navigateur. */
  private readonly onPaste = (e: ClipboardEvent) => this.paste(e.clipboardData?.getData('text') ?? '');
  private touchView: Container | null = null;
  private keypad: Keypad | null = null;
  private touchValue: Text | null = null;
  private touchHelp: Text | null = null;

  constructor(
    private readonly ctx: GameContext,
    private readonly onNew: () => void,
    private readonly onKey: (key: string) => void,
    private readonly onCancel: () => void,
    private readonly parent: Container = ctx.root,
  ) {
    this.panel = new TextScreen(ctx, parent, SCREEN.text, '');
    this.panel.setTextOffset(-30);
    const touch = ctx.touch.active;
    // Les boutons sont dans le panneau : ils suivent son animation d'ouverture.
    const holder = new Container();
    holder.x = -WIDTH / 2;
    this.panel.container.addChild(holder);
    this.buttons = new ButtonRow(
      [
        { label: 'Nouvelle partie', onTap: () => this.startNew() },
        { label: touch ? 'Jouer une clé' : 'Jouer la clé', onTap: () => (touch ? this.openKeypad() : this.submit()) },
      ],
      78,
      holder,
    );
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('paste', this.onPaste);
    this.refresh();
  }

  private key(e: KeyboardEvent): void {
    if (this.done || this.keypad || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') return this.value ? this.submit() : this.startNew();
    if (e.key === 'Escape') return this.cancel();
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
    const key = findKey(text);
    if (key) this.value = key;
    this.error = key ? '' : 'Pas de clé dans le texte collé';
    this.ctx.play('sound_selmenu');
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
      this.error = this.value ? BAD_KEY : 'Tape la clé de la partie à rejouer';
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
    // « Coller », à droite de la case : le presse-papiers du téléphone (le navigateur peut demander l'accord).
    const pasteHolder = new Container();
    pasteHolder.position.set(cx + 190 - WIDTH / 2, 0);
    v.addChild(pasteHolder);
    new ButtonRow(
      [{ label: 'Coller', onTap: () => void readText().then((t) => (t === null ? this.pasteRefused() : this.paste(t))) }],
      view.top + 89,
      pasteHolder,
    );
    this.keypad = new Keypad(v, view, (k) => this.tapKey(k));
    // Une clé s'écrit en majuscules : le clavier les montre.
    this.keypad.setShift(true);
    this.refresh();
  }

  private pasteRefused(): void {
    this.error = 'Le navigateur refuse le presse-papiers : tape la clé';
    this.refresh();
  }

  private tapKey(k: string): void {
    if (this.done) return;
    if (k === OK) return this.submit();
    if (k === CANCEL) return this.cancel();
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
      return;
    }
    if (this.ctx.touch.active) {
      this.panel.setText('Entraînement\n\nUne nouvelle partie, ou une partie\nrejouée depuis sa clé (donnée\nà la fin de chaque partie).');
      return;
    }
    const help = this.error || (this.value ? 'Entrée : jouer cette clé' : 'Entrée : nouvelle partie, Échap : retour');
    this.panel.setText(`Entraînement\n\nPour rejouer une partie, tape ou colle sa clé :\n${this.value.padEnd(KEY_LENGTH, '·')}\n${help}`);
  }

  main(): void {
    this.panel.main();
  }

  close(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('paste', this.onPaste);
    this.touchView?.destroy({ children: true });
    this.buttons.destroy();
    this.panel.close();
  }
}
