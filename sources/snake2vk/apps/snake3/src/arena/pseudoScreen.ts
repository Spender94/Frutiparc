import { normalizePseudo, PSEUDO_MAX, PSEUDO_MIN } from '@frutiback/arena-core';
import { Container, Graphics, Text } from 'pixi.js';
import { WIDTH } from '../game/const';
import { FONT, type GameContext, type Mode } from '../game/context';
import { SCREEN, TextScreen } from '../game/textScreen';
import { CANCEL, Keypad, OK, pressKey } from '../touch/keypad';

/**
 * Saisie du pseudo de l'arène, dans un panneau du jeu. Les caractères viennent des événements
 * clavier du navigateur (Keyboard ne connaît que l'état des touches, pas le texte tapé). Au
 * toucher, un clavier dessiné dans le jeu remplace le panneau : celui du téléphone cacherait
 * l'écran et l'on ne verrait plus ce qu'on écrit.
 */
export class PseudoScreen implements Mode {
  private readonly panel: TextScreen;
  private value: string;
  private error = '';
  private done = false;
  private readonly onKey = (e: KeyboardEvent) => this.key(e);
  /** Au toucher : écran de saisie (voile, titre, pseudo, aide) et clavier. */
  private touchView: Container | null = null;
  private keypad: Keypad | null = null;
  private shift = true;
  private touchValue: Text | null = null;
  private touchHelp: Text | null = null;

  constructor(
    private readonly ctx: GameContext,
    initial: string,
    private readonly onDone: (pseudo: string) => void,
    private readonly onCancel: () => void,
    parent: Container = ctx.root,
  ) {
    this.value = initial;
    this.panel = new TextScreen(ctx, parent, SCREEN.text, '');
    window.addEventListener('keydown', this.onKey);
    if (ctx.touch.active) this.openKeypad(parent);
    this.refresh();
  }

  get container(): Container {
    return this.panel.container;
  }

  private key(e: KeyboardEvent): void {
    if (this.done || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') return this.submit();
    if (e.key === 'Escape') return this.cancel();
    if (e.key === 'Backspace') {
      e.preventDefault();
      this.value = [...this.value].slice(0, -1).join('');
    } else if ([...e.key].length === 1 && [...this.value].length < PSEUDO_MAX) {
      this.value += e.key;
    } else return;
    this.error = '';
    this.refresh();
  }

  private submit(): void {
    if (this.done) return;
    const p = normalizePseudo(this.value);
    if (p) {
      this.done = true;
      this.ctx.play('sound_selmenu');
      this.onDone(p);
    } else {
      this.error = `De ${PSEUDO_MIN} à ${PSEUDO_MAX} caractères : lettres, chiffres, espace, - et _`;
      this.refresh();
    }
  }

  private cancel(): void {
    if (this.done) return;
    this.done = true;
    this.onCancel();
  }

  private openKeypad(parent: Container): void {
    this.panel.container.visible = false;
    const view = this.ctx.screen.view;
    const v = new Container();
    const shade = new Graphics().rect(-WIDTH, -WIDTH, WIDTH * 3, WIDTH * 3).fill({ color: 0x07030f, alpha: 0.7 });
    shade.eventMode = 'static';
    const cx = (view.left + view.right) / 2;
    const title = new Text({ text: "Ton pseudo pour l'arène", style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 20, fill: 0xffffff } });
    title.anchor.set(0.5);
    title.position.set(cx, view.top + 34);
    const box = new Graphics().roundRect(cx - 190, view.top + 62, 380, 54, 14).fill({ color: 0xffffff, alpha: 0.95 }).stroke({ color: 0x83ca22, width: 4 });
    this.touchValue = new Text({ text: '', style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 26, fill: 0x1f3a05 } });
    this.touchValue.anchor.set(0.5);
    this.touchValue.position.set(cx, view.top + 89);
    this.touchHelp = new Text({ text: '', style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 13, fill: 0xffffff, align: 'center', wordWrap: true, wordWrapWidth: 520 } });
    this.touchHelp.anchor.set(0.5, 0);
    this.touchHelp.position.set(cx, view.top + 128);
    v.addChild(shade, title, box, this.touchValue, this.touchHelp);
    parent.addChild(v);
    this.touchView = v;
    this.shift = this.value === '';
    this.keypad = new Keypad(v, view, (key) => this.tapKey(key));
    this.keypad.setShift(this.shift);
  }

  private tapKey(key: string): void {
    if (this.done) return;
    if (key === OK) return this.submit();
    if (key === CANCEL) return this.cancel();
    const s = pressKey({ value: this.value, shift: this.shift }, key, PSEUDO_MAX);
    this.value = s.value;
    this.shift = s.shift;
    this.keypad?.setShift(this.shift);
    this.error = '';
    this.ctx.play('sound_selmenu');
    this.refresh();
  }

  private refresh(): void {
    if (this.touchValue && this.touchHelp) {
      this.touchValue.text = `${this.value}_`;
      this.touchHelp.text = this.error || `De ${PSEUDO_MIN} à ${PSEUDO_MAX} caractères`;
      this.touchHelp.style.fill = this.error ? 0xffb45a : 0xffffff;
      return;
    }
    const help = this.error || 'Entrée pour valider, Échap pour annuler';
    this.panel.setText(`Ton pseudo pour l'arène :\n\n${this.value}_\n\n${help}`);
  }

  main(): void {
    this.panel.main();
  }

  close(): void {
    window.removeEventListener('keydown', this.onKey);
    this.touchView?.destroy({ children: true });
    this.panel.close();
  }
}
