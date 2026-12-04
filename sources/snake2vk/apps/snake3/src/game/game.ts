import { Key, random, randomProbas, type Rng, UpdateList } from '@frutiback/mt-engine';
import { type ColorMatrix, ColorMatrixFilter, Container, Sprite, Text } from 'pixi.js';
import { applyBonus, Inverseur, resetBonusState, type BonusHost, type Slot } from './bonuses';
import type { ControlState } from '../touch/steer';
import { ButtonRow, handednessButton, type RowButton } from '../touch/buttonRow';
import { copyText } from './clipboard';
import {
  BARRE_DOWN,
  BARRE_UP,
  BONUS_FREQ,
  BONUS_MAX,
  BORDER,
  CHALLENGE_FRICTION,
  CHALLENGE_SPEED_COEF,
  FBARRE_EAT_FRUIT,
  FBARRE_FRUIT_TIMEOUT,
  FBARRE_MAX,
  FBARRE_PERMANENT_LOOSE,
  FLECHE_ROTATION_SPEED,
  FRUIT_DEBLOK,
  FRUITS_FREQ,
  HEIGHT,
  PROBABILITIES,
  TXT_SCORE_BATTU,
  TXT_SCORE_SAVING,
  TXT_VOTRE_RECORD,
  TXT_VOTRE_SCORE,
  UNIQUE_BONUSES,
  WIDTH,
} from './const';
import { CHANNEL_MUSIC_1, CHANNEL_MUSIC_2, FONT, MUSIC_FADE_LENGTH, type GameContext, type Mode } from './context';
import { APPEAR_BONUS, APPEAR_FRUIT, Bonus, Fruit } from './entities';
import { fbarreWidth, fruitName, genFruitId, isRotten } from './rules';
import { TEST_NOTICE } from './testNotice';
import { recordFruit, saveKeyRecord, saveScore } from './save';
import { BonusMap, keyRng, type MapEntry } from './seedMap';
import { rankingLine } from './frutiparc';
import { Snake, type Bounds } from './snake';
import { SCREEN, TextScreen } from './textScreen';
import { LUMINOUS_CHANCE, NightMode } from './night';
import { Scares, Thunder } from './scares';
import { boneFieldIcon, NIGHT_ICON_BOX } from './nightIcons';
import { generatePos, Hud, makeBackground, overlaps, Popup, SnakeView } from './views';

/** Bonus de nuit (ids 39 et suivants) et leur poids de tirage, à ajouter à PROBABILITIES. */
const NIGHT_BONUSES: readonly [number, number][] = [
  [39, 6], // os phosphorescent (rare)
];

/** Secousse du tonnerre : durée (images) et amplitude maximale du tremblement (px). */
const QUAKE_LENGTH = 40;
const QUAKE_AMPLITUDE = 4;
const KEY_P = 80;
const KEY_O = 79;
const KEY_F = 70;
const KEY_C = 67;

/** Port de snake3/Game.as et Level.as (mode Challenge). */
export class Game implements Mode, BonusHost {
  readonly container = new Container();
  readonly layers = {
    background: new Container(),
    fruitShade: new Container(),
    bonuses: new Container(),
    fruits: new Container(),
    langue: new Container(),
    snake: new Container(),
    /** Frissons dessinés sous la nuit (chauves-souris) : visibles seulement dans la lumière. */
    flyers: new Container(),
    night: new Container(),
    slots: new Container(),
    interface: new Container(),
    dummies: new Container(),
  };
  readonly updates = new UpdateList();
  readonly snake: Snake;
  readonly bounds: Bounds;
  fruits: Fruit[] = [];
  private bonuses: Bonus[] = [];
  private readonly snakeView: SnakeView;
  private readonly hud: Hud;
  private hole: Sprite | null;
  private holeT = 0;

  score = 0;
  fbarre = 0;
  scoreFactor = 1;
  /** Multiplicateur de difficulté : en mode Difficile d'un événement, les fruits valent plus. */
  private readonly difficultyFactor: number;
  fruitTimeFactor = 1;
  looseFrutibar = true;
  enableSnakeKeys = true;
  doCallOnEat = true;
  pieu = false;
  genFruitId: () => number = () => genFruitId(this.fbarre);
  callOnEat: (f: Fruit) => void = (f) => {
    if (f.grows) this.snake.addQueue(f.id);
  };

  private slots: Slot[] = [];
  private uniqueSlots: Slot[] = [];
  private readonly bonusProbabilities = [...PROBABILITIES];
  private bonusTime = 0;
  /** Partie à clé : la carte fixe les options (lesquelles, où, quand) ; null pour une partie ordinaire. */
  private readonly bonusMap: BonusMap | null;
  /** Temps de jeu écoulé (unités de tmod), qui déroule la carte. */
  private mapTime = 0;
  /** Hasard des options tirées en partie (coffre à options) : celui de la clé, s'il y en a une. */
  private readonly bonusRng: Rng;
  private spaceFlag = false;
  /**
   * Développement : touches P (serpent phosphorescent ou normal), O (os phosphorescent),
   * F (fantômes) et C (chauves-souris), voir main.
   */
  private phosphorKey = false;
  private boneKey = false;
  private ghostKey = false;
  private batKey = false;
  private fcounter = 0;
  private gameOverFlag = false;
  private gameOverText: TextScreen | null = null;
  private pause = false;
  private pauseFlag = false;
  private pauseView: Sprite | null = null;
  /** Boutons tactiles de la pause (Reprendre, Inverser les commandes). */
  private pauseButtons: ButtonRow | null = null;
  /** Bouton « Rejouer cette partie » de l'écran de score (partie à clé). */
  private replayButtons: ButtonRow | null = null;
  private readonly night: NightMode;
  /** Frissons de l'événement (orage, ombres de chauves-souris ou de fantôme), en mode Difficile seulement. */
  private readonly scares: Scares | null;
  /** Orage de fond de l'événement (tous modes). */
  private readonly thunder: Thunder | null;
  private readonly lightning: Thunder | null;
  /** Secousse du tonnerre (Difficile) : images écoulées (-1 = aucune) et image du saut de chaque fruit. */
  private quakeT = -1;
  private quake: { f: Fruit; hopAt: number }[] = [];
  /** Vrai entre un `blur` et un `focus` de la fenêtre. */
  private blurred = false;
  private readonly onBlur = () => (this.blurred = true);
  private readonly onFocus = () => (this.blurred = false);
  /** Espèces déjà débloquées avant la partie (Game.fruit_flags). */
  private readonly fruitFlags = new Set<number>();

  constructor(
    readonly ctx: GameContext,
    private readonly onFinished: () => void,
    /** Entraînement : la partie ne compte pas au classement de la plateforme. */
    private readonly practice = false,
    /** Clé de la partie (options reproductibles), ou null. */
    readonly key: string | null = null,
    /** « Rejouer cette partie » à l'écran de score : relance la même clé. */
    private readonly onReplay?: (key: string) => void,
  ) {
    this.bonusMap = key ? new BonusMap(key, (id) => ctx.lib.box('bonus_type', Math.min(id, 37))) : null;
    this.bonusRng = key ? keyRng(key, 'coffre') : Math.random;
    ctx.clock.reset();
    resetBonusState();
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('focus', this.onFocus);
    for (const l of Object.values(this.layers)) this.container.addChild(l);
    ctx.root.addChild(this.container);

    this.layers.background.addChild(makeBackground(ctx.lib, ctx.event));
    this.hud = new Hud(ctx.lib, ctx.event);
    this.layers.interface.addChild(this.hud);

    // Fondu de la musique du menu vers celle du jeu.
    ctx.sound.setVolume(CHANNEL_MUSIC_2, 0);
    ctx.sound.fade(CHANNEL_MUSIC_1, CHANNEL_MUSIC_2, MUSIC_FADE_LENGTH);
    ctx.sound.loop('sound_game_loop', CHANNEL_MUSIC_2);

    this.bounds = { left: BORDER, top: BARRE_UP, right: WIDTH - BORDER, bottom: HEIGHT - BARRE_DOWN };
    const start = { x: BORDER + 50, y: BARRE_UP + 50 };
    this.snake = new Snake(start);
    this.snake.ang = Math.PI / 4;
    this.snakeView = new SnakeView(ctx.lib, this.snake, this.layers.snake, 1, ctx.skin);

    this.night = new NightMode(this.bounds);
    if (ctx.skin) this.night.lightColor = ctx.skin.light;
    // Mode nuit : difficulté « Difficile » d'un événement.
    this.night.visible = ctx.nightMode;
    this.difficultyFactor = ctx.nightMode ? (ctx.event?.hardScore ?? 1) : 1;
    this.layers.night.addChild(this.night.container);
    this.scares =
      ctx.event && ctx.event.scares.length > 0 && ctx.nightMode
        ? new Scares(ctx, this.layers.dummies, this.layers.night, this.layers.flyers, this.night, this.bounds, ctx.event.scares)
        : null;
    this.thunder = ctx.event?.thunder ? new Thunder(ctx, this.layers.dummies, this.night, ctx.event.thunder) : null;
    this.lightning =
      ctx.event?.lightning && ctx.nightMode
        ? new Thunder(ctx, this.layers.dummies, this.night, ctx.event.lightning, true)
        : null;
    // Le tonnerre fait trembler le sol (fruits et bonus) ; en Difficile, il fait aussi vaciller
    // la lumière.
    if (this.thunder) {
      this.thunder.onRumble = () => {
        this.quakeT = 0;
        this.quake = this.fruits.filter((f) => f.edible() && !f.moving).map((f) => ({ f, hopAt: 10 + random(16) }));
        if (ctx.nightMode) this.night.flicker();
      };
    }

    // Debug (dev uniquement) : #bats dans l'URL rend le serpent quasi invincible pour observer l'événement.
    if (import.meta.env.DEV && location.hash === '#bats') {
      this.snake.len = 18;
      this.snake.queueCollide = false;
      this.snake.wallRebonds = true;
    }

    // Le serpent sort d'un trou (clip « trou » + PopupFX).
    this.hole = ctx.lib.sprite('trou');
    this.hole.position.set(start.x, start.y);
    this.layers.fruitShade.addChild(this.hole);

    for (const [id, n] of Object.entries(ctx.save.fruits)) {
      if (n >= FRUIT_DEBLOK) this.fruitFlags.add(Number(id));
    }
  }

  /**
   * Secousse : tout ce qui est posé au sol tremble fort puis de moins en moins ; en cours de
   * tremblement, chaque fruit fait un petit saut dans une direction au hasard.
   */
  private updateQuake(tmod: number): void {
    if (this.quakeT < 0) return;
    this.quakeT += tmod;
    const k = Math.max(0, 1 - this.quakeT / QUAKE_LENGTH);
    for (const q of this.quake) {
      if (q.hopAt >= 0 && this.quakeT >= q.hopAt && q.f.edible() && !q.f.moving) {
        q.hopAt = -1;
        q.f.jumpNear(random(25) + 15, random(6) + 8, 0.07 + random(4) / 100, this.bounds);
      }
    }
    // Tremblement : décalage de l'affichage seulement (la position réelle ne change pas).
    const amp = QUAKE_AMPLITUDE * k;
    for (const m of [...this.fruits, ...this.bonuses]) {
      if (m.moving) continue;
      const dx = k > 0 ? (Math.random() * 2 - 1) * amp : 0;
      const dy = k > 0 ? (Math.random() * 2 - 1) * amp * 0.6 : 0;
      m.view.position.set(m.x + dx, m.y - m.z + dy);
    }
    if (k === 0) {
      this.quakeT = -1;
      this.quake = [];
    }
  }

  // ---------------------------------------------------------------- BonusHost

  setNightPhosphor(on: boolean): void {
    this.night.setPhosphor(on);
  }

  setHeadFrame(frame: number): void {
    this.snakeView.setHeadFrame(frame);
  }

  createSnakeView(snake: Snake, headFrame: number) {
    const view = new SnakeView(this.ctx.lib, snake, this.layers.snake, headFrame);
    return {
      draw: () => view.draw(this.ctx.clock.tmod),
      colRect: () => view.colRect(),
      destroy: () => view.destroy(),
    };
  }

  /** Game.gen_fruit + Level.generate_fruit (1 fruit sur 100 est pourri). */
  genFruit(): Fruit {
    let id = this.genFruitId();
    if (random(100) === 0) id = Math.trunc(((id - 1) * 22) / 300) + 321;
    const f = new Fruit(id, this.ctx.lib, (250 + random(125)) * this.fruitTimeFactor, this.layers.fruitShade);
    const pos = generatePos(f.width, f.height);
    f.centerOn(pos.x, pos.y);
    f.appear(APPEAR_FRUIT);
    // De nuit, quelques fruits sont lumineux (pas les pourris).
    if (this.night.visible && !isRotten(id) && random(LUMINOUS_CHANCE) === 0) f.luminous = true;
    this.layers.fruits.addChild(f.view);
    this.fruits.push(f);
    return f;
  }

  /** Game.gen_bonus + Level.generate_bonus ; de nuit, l'os phosphorescent s'y ajoute. */
  genBonus(): Bonus {
    const rng = this.bonusRng;
    if (!this.night.visible) return this.generateBonus(1 + randomProbas(this.bonusProbabilities, rng));
    const weights = [...this.bonusProbabilities, ...NIGHT_BONUSES.map(([, w]) => w)];
    const i = randomProbas(weights, rng);
    return this.generateBonus(i < PROBABILITIES.length ? i + 1 : NIGHT_BONUSES[i - PROBABILITIES.length]![0]);
  }

  /** Option tirée au hasard, ou posée par la carte de la clé (`at` : position et durée de vie). */
  private generateBonus(id: number, at?: MapEntry): Bonus {
    const rng = this.bonusRng;
    const custom = id === 39 ? { texture: boneFieldIcon(), box: NIGHT_ICON_BOX } : undefined;
    const b = new Bonus(id, this.ctx.lib, at ? at.life : 300 + random(150, rng), this.layers.fruitShade, custom);
    const pos = at ?? generatePos(b.width, b.height, rng);
    b.centerOn(pos.x, pos.y);
    b.appear(APPEAR_BONUS);
    this.layers.bonuses.addChild(b.view);
    this.bonuses.push(b);
    if (UNIQUE_BONUSES.includes(id)) this.bonusProbabilities[id - 1] = 0;
    return b;
  }

  eatFruit(f: Fruit): void {
    if (this.doCallOnEat) this.callOnEat(f);
    if (f.luminous && this.night.visible) {
      this.night.brighten();
      this.ctx.play('sound_option');
    }
    this.ctx.play(random(2) === 0 ? 'sound_glurps' : 'sound_glurps_2');
    // Version test (sans scores) : la partie ne rapporte pas de fruits à l'Encyclopéfruit.
    recordFruit(this.ctx.save, f.id, !import.meta.env.VITE_NO_SCORES);
    const points = f.points() * this.scoreFactor * this.difficultyFactor;
    this.score += points;
    const b = f.bounds();
    this.popup((b.left + b.right) / 2, (b.top + b.bottom) / 2, points);
    this.fbarre += FBARRE_EAT_FRUIT;
    this.removeFruit(f);
  }

  popup(x: number, y: number, points: number): void {
    const popup = new Popup(this.ctx.lib, x, y, points);
    this.layers.dummies.addChild(popup);
    const update = () => {
      popup.update(this.ctx.clock.deltaT);
      if (popup.done) this.updates.remove(update);
    };
    this.updates.push(update);
  }

  hitFruit(zone: Bounds): Fruit | null {
    const f = this.fruits.find((fr) => fr.state === 'alive' && overlaps(fr.bounds(), zone));
    if (f) this.fruits.splice(this.fruits.indexOf(f), 1);
    return f ?? null;
  }

  getFruit(zone: Bounds): Fruit | null {
    const f = this.fruits.find((fr) => fr.edible() && overlaps(fr.bounds(), zone));
    if (f) this.fruits.splice(this.fruits.indexOf(f), 1);
    return f ?? null;
  }

  pushFruit(f: Fruit): void {
    this.fruits.push(f);
  }

  private removeFruit(f: Fruit): void {
    const i = this.fruits.indexOf(f);
    if (i >= 0) this.fruits.splice(i, 1);
    f.state = 'dead';
    f.destroy();
  }

  /** Game.add_slot : une case activable passe en tête et devient la case active. */
  addSlot(s: Slot): void {
    if (s.activable()) {
      this.slots[0]?.activate(false);
      this.slots.unshift(s);
      this.slots.forEach((sl, i) => sl.updatePos(i));
      this.slots[0]!.activate(true);
    } else {
      s.updatePos(this.slots.length);
      this.slots.push(s);
    }
  }

  removeSlot(s: Slot): void {
    s.close();
    this.slots = this.slots.filter((x) => x !== s);
    this.slots.forEach((sl, i) => sl.updatePos(i));
    this.slots[0]?.activate(true);
  }

  /** Les bonus uniques s'alignent à droite du bandeau. */
  addUniqueSlot(s: Slot): void {
    this.uniqueSlots.unshift(s);
    this.uniqueSlots.forEach((sl, i) => sl.updatePos(9.5 - i, 0));
  }

  removeUniqueSlot(s: Slot): void {
    s.close();
    this.uniqueSlots = this.uniqueSlots.filter((x) => x !== s);
    this.uniqueSlots.forEach((sl, i) => sl.updatePos(9.5 - i, 0));
  }

  /** Snake.explode (partie visuelle) : 10 particules par tronçon perdu. */
  explode(snake: Snake, color: number): void {
    if (snake.len <= 0) return;
    const pos = snake.popTail();
    const parts: { g: Sprite; ang: number; speed: number }[] = [];
    for (let i = 0; i < 10; i++) {
      // Clip « qparticule » recoloré (Color.setRGB), ou particules du skin du serpent principal.
      const skin = snake === this.snake ? this.ctx.skin : null;
      const own = skin && skin.particles.length > 0;
      const g = own ? new Sprite(skin.particles[random(skin.particles.length)]!) : this.ctx.lib.sprite('qparticule');
      if (own) {
        g.anchor.set(0.5);
        g.scale.set(14 / skin.particles[0]!.height);
      } else g.tint = skin?.particleColor ?? color;
      g.position.set(pos.x, pos.y);
      this.layers.dummies.addChild(g);
      parts.push({ g, ang: random(180) / Math.PI, speed: 1 + random(100) / 100 });
    }
    const update = () => {
      for (const p of [...parts]) {
        const s = p.speed * this.ctx.clock.tmod;
        p.g.x += Math.cos(p.ang) * s;
        p.g.y += Math.sin(p.ang) * s;
        p.g.angle += s * 10;
        p.g.alpha -= (s * 10) / 100;
        if (p.g.alpha <= 0) {
          p.g.destroy();
          parts.splice(parts.indexOf(p), 1);
        }
      }
      if (parts.length === 0) this.updates.remove(update);
    };
    this.updates.push(update);
    this.ctx.play('sound_explose');
  }

  /** Game.game_over : fermeture des cases, fondu vers le canal 1 et jingle de fin. */
  gameOver(): void {
    this.scares?.stop();
    this.thunder?.stop();
    this.lightning?.stop();
    if (this.gameOverFlag) return;
    this.snake.eat = -1;
    this.slots[0]?.activate(false);
    for (const s of [...this.slots, ...this.uniqueSlots]) s.close();
    this.slots = [];
    this.uniqueSlots = [];
    this.gameOverFlag = true;
    this.ctx.shell.haptic('death');
    const { sound } = this.ctx;
    sound.setVolume(CHANNEL_MUSIC_1, 0);
    sound.fade(CHANNEL_MUSIC_2, CHANNEL_MUSIC_1, MUSIC_FADE_LENGTH);
    sound.playSound('sound_game_over', CHANNEL_MUSIC_1);
  }

  // ---------------------------------------------------------------- fin de partie

  /** Fin d'explosion : sauvegarde puis écran de score (Manager.saveScore → scoreSaved). */
  private showScore(): void {
    const screen = new TextScreen(this.ctx, this.layers.interface, SCREEN.connexion, TXT_SCORE_SAVING);
    this.gameOverText = screen;
    const r = saveScore(this.ctx.save, this.score);
    let text = TXT_VOTRE_SCORE(r.score) + '\n';
    if (r.score > r.oldRecord && r.oldRecord > 0) text += TXT_SCORE_BATTU + '\n';
    text += TXT_VOTRE_RECORD(r.record);
    if (this.key) {
      const k = saveKeyRecord(this.ctx.save, this.key, this.score);
      text += `\nClé de la partie : ${this.key} (record : ${k.record})`;
    }
    screen.setScreen(SCREEN.gameOver);
    screen.setText(text);
    this.applyEventPanel(screen);
    // Plateforme connectée : le score part au classement du jour, sans jamais retarder l'écran.
    // En entraînement, rien n'est envoyé : on le dit.
    let shown = true;
    if (import.meta.env.VITE_NO_SCORES) {
      // Build sans classement : rien n'est envoyé, on le rappelle sous le score.
      screen.setText(`${text}\n${TEST_NOTICE}`);
    } else if (this.ctx.frutiparc?.scores === false) {
      // Session ouverte sans scores : rien n'est envoyé.
    } else if (this.practice) {
      if (this.ctx.frutiparc) screen.setText(`${text}\nEntraînement : score non classé`);
    } else {
      void this.ctx.frutiparc?.submitScore(this.score).then((result) => {
        if (shown) screen.setText(`${text}\n${rankingLine(result, this.score)}`);
      });
    }
    // Une seule sortie : menu (clic sur le panneau, Entrée, Espace ou bouton « Menu ») ou partie rejouée.
    const leave = (then?: () => void) => {
      if (!shown) return;
      shown = false;
      this.replayButtons?.destroy();
      this.replayButtons = null;
      this.endGame(then);
    };
    screen.setPress(() => leave());
    // Partie à clé : la copier, la rejouer tout de suite, ou revenir au menu.
    const key = this.key;
    const replay = this.onReplay;
    if (key) {
      const copied = new Text({ text: '', style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 14, fill: 0xffffff, stroke: { color: 0x2f6a00, width: 4, join: 'round' } } });
      copied.anchor.set(0.5);
      copied.position.set(WIDTH / 2, HEIGHT - 92);
      const buttons: RowButton[] = [
        {
          label: 'Copier la clé',
          onTap: () => {
            void copyText(key).then((ok) => {
              if (copied.destroyed) return;
              copied.text = ok ? `Clé ${key} copiée` : `Recopie la clé : ${key}`;
            });
            this.ctx.play('sound_selmenu');
          },
        },
        { label: 'Menu', onTap: () => leave() },
      ];
      // L'action principale (jaune) à droite, comme dans les panneaux d'Entraînement.
      if (replay) {
        buttons.push({
          label: 'Rejouer',
          primary: true,
          onTap: () => {
            this.ctx.play('sound_selmenu');
            leave(() => replay(key));
          },
        });
      }
      this.replayButtons = new ButtonRow(buttons, HEIGHT - 52, this.layers.dummies);
      this.replayButtons.container.addChild(copied);
    }
  }

  /** Game.endGame : un écran par espèce nouvellement débloquée, puis retour au menu. */
  private endGame(then: () => void = this.onFinished): void {
    for (const [key, n] of Object.entries(this.ctx.save.fruits)) {
      const id = Number(key);
      if (n >= FRUIT_DEBLOK && !this.fruitFlags.has(id)) {
        this.fruitFlags.add(id);
        this.gameOverText?.close();
        const screen = new TextScreen(
          this.ctx,
          this.layers.interface,
          SCREEN.fruit,
          `Bravo ! Vous avez ramassé ${n} fruits « ${fruitName(id)} » !\nIl rejoint votre encyclopédie.`,
        );
        screen.setFruit(id);
        this.applyEventPanel(screen);
        screen.setPress(() => this.endGame(then));
        this.gameOverText = screen;
        return;
      }
    }
    then();
  }

  /** Événement : les panneaux verts de la partie prennent les couleurs du thème. */
  private applyEventPanel(screen: TextScreen): void {
    const matrix = this.ctx.event?.panelMatrix;
    if (!matrix) return;
    const f = new ColorMatrixFilter();
    f.matrix = matrix as ColorMatrix;
    screen.setPanelFilters([f]);
  }

  private togglePauseView(show: boolean): void {
    if (show) {
      const v = this.ctx.lib.sprite('screen_pause');
      v.position.set(WIDTH / 2, HEIGHT / 2);
      v.alpha = 0.85;
      this.layers.dummies.addChild(v);
      this.pauseView = v;
      if (this.ctx.touch.active) {
        this.pauseButtons = new ButtonRow(
          [{ label: 'Reprendre', onTap: () => this.ctx.keys.tap(Key.ESCAPE) }, handednessButton(this.ctx)],
          HEIGHT - 52,
          this.layers.dummies,
        );
      }
    } else {
      this.pauseView?.destroy();
      this.pauseView = null;
      this.pauseButtons?.destroy();
      this.pauseButtons = null;
    }
  }

  // ---------------------------------------------------------------- boucle

  /** Partie en cours de jeu (ni en pause, ni terminée) : les boutons du coin sont alors masqués. */
  get playing(): boolean {
    return !this.pause && !this.gameOverFlag;
  }

  /** Pilotage tactile : angle du serpent et bonus qui changent les commandes ; null hors jeu. */
  control(): ControlState | null {
    if (!this.playing) return null;
    return {
      heading: this.snake.ang,
      turnStep: this.snake.deltaAng * this.ctx.clock.tmod,
      fourWay: !this.enableSnakeKeys,
      canReverse: this.uniqueSlots.some((s) => s instanceof Inverseur),
    };
  }

  main(): void {
    const { clock, keys } = this.ctx;
    const tmod = clock.tmod;

    // Pause : Échap, ou perte de focus (forcePause envoyé par Frutiparc à l'époque).
    const esc = keys.isDown(Key.ESCAPE);
    const forcePause = document.hidden || this.blurred || this.ctx.shell.pause.interrupted;
    if (this.pause) {
      if (!forcePause && esc && !this.pauseFlag) {
        this.pause = false;
        this.togglePauseView(false);
      }
      this.pauseFlag = esc;
      return;
    }

    this.updates.main();
    if (this.score < 0) this.score = 0;
    this.hud.setScore(this.score);

    if (this.gameOverFlag) {
      if (this.snake.len > 0) {
        const len = this.snake.len;
        const timer = len > 100 ? 1 : len > 50 ? 2 : len > 10 ? 3 : 4;
        if (this.fcounter++ % Math.max(1, Math.trunc(timer / tmod)) === 0) this.explode(this.snake, this.snake.color);
        this.snakeView.draw(tmod);
      } else if (!this.gameOverText) {
        this.snakeView.head.visible = false;
        this.snakeView.hideBody();
        this.showScore();
      }
      this.gameOverText?.main();
      return;
    }

    // Le trou d'où sort le serpent se referme (asml.PopupFX).
    if (this.hole) {
      this.holeT += 0.02 * tmod;
      this.hole.scale.set(Math.max(0, 1 - this.holeT * this.holeT));
      if (this.hole.scale.x <= 0) {
        this.hole.destroy();
        this.hole = null;
      }
    }

    // Ajouts Frutiback (événements) : réglés sur la cadence du SWF, pas sur Std.tmod.
    this.scares?.update(clock.frames, this.snake.x, this.snake.y);
    this.thunder?.update(clock.frames);
    this.lightning?.update(clock.frames);
    this.updateQuake(clock.frames);

    this.fbarre = Math.min(FBARRE_MAX, Math.max(0, this.fbarre - FBARRE_PERMANENT_LOOSE * tmod));
    this.hud.setBar(fbarreWidth(this.fbarre, this.hud.barMax));

    if (random(Math.round((FRUITS_FREQ * this.fruits.length) / tmod)) === 0) this.genFruit();

    // Partie à clé : les options tombent selon la carte (les mêmes pour tous, au même instant).
    if (this.bonusMap) {
      this.mapTime += tmod;
      for (const e of this.bonusMap.until(this.mapTime)) this.generateBonus(e.id, e);
    }
    // Apparition des bonus : plus rare quand il y en a déjà, plus fréquente avec le temps.
    else if (this.slots.length + this.uniqueSlots.length + this.bonuses.length < BONUS_MAX) {
      const k = Math.round(((BONUS_FREQ + this.score / 500) * (this.bonuses.length + 1)) / tmod - this.bonusTime / 6);
      if (random(k) === 0) {
        this.bonusTime = 0;
        this.genBonus();
      } else this.bonusTime += tmod;
    }

    const [kLeft, kRight, kUp] = this.ctx.keyConfig;
    const s = this.snake;
    if (this.enableSnakeKeys) {
      if (keys.isDown(kLeft!)) s.ang -= s.deltaAng * tmod;
      if (keys.isDown(kRight!)) s.ang += s.deltaAng * tmod;
    }

    s.baseSpeed *= Math.pow(CHALLENGE_FRICTION, tmod);
    if (keys.isDown(kUp!)) s.baseSpeed = this.pieu ? 1 : CHALLENGE_SPEED_COEF;
    if (s.baseSpeed < 1) s.baseSpeed = this.pieu ? 0 : 1;

    // Espace : utilise la case active (ciseaux, langue, bombe…).
    if (keys.isDown(Key.SPACE)) {
      if (!this.spaceFlag) {
        this.spaceFlag = true;
        const active = this.slots[0];
        if (active?.use()) this.removeSlot(active);
      }
    } else this.spaceFlag = false;

    if (forcePause || esc) {
      if (!this.pauseFlag) {
        this.pause = true;
        this.togglePauseView(true);
      }
      this.pauseFlag = true;
    } else this.pauseFlag = false;

    const hit = s.move(this.bounds, tmod);
    this.snakeView.draw(tmod);
    if (this.night.visible) {
      const beacons = this.bonuses.filter((b) => b.id === 39 && !b.vanishing);
      this.night.update(s, this.fruits, clock.frames, clock.deltaT, beacons);
      this.snakeView.setPhosphor(this.night.phosphorLevel);
    }
    // Développement uniquement (absent de la version en ligne) : P bascule le serpent
    // phosphorescent, O fait apparaître un os phosphorescent sur le terrain, F des fantômes et
    // C une nuée de chauves-souris.
    if (import.meta.env.DEV && this.night.visible) {
      const p = keys.isDown(KEY_P);
      if (p && !this.phosphorKey) this.night.setPhosphor(!this.night.phosphorOn);
      this.phosphorKey = p;
      const o = keys.isDown(KEY_O);
      if (o && !this.boneKey) this.generateBonus(39);
      this.boneKey = o;
      const f = keys.isDown(KEY_F);
      if (f && !this.ghostKey) this.scares?.force('ghost');
      this.ghostKey = f;
      const c = keys.isDown(KEY_C);
      if (c && !this.batKey) this.scares?.force('bats');
      this.batKey = c;
    }

    this.slots[0]?.update();
    for (const sl of [...this.slots]) sl.permanent();
    for (const sl of [...this.uniqueSlots]) sl.permanent();
    if (this.gameOverFlag) return;

    if (hit) {
      this.gameOver();
      return;
    }

    // Level.update : expiration des fruits et des bonus.
    for (const f of [...this.fruits]) {
      if (f.state === 'alive' && !f.tick(tmod)) {
        f.state = 'vanishing';
        this.ctx.play('sound_fdisp');
        if (this.looseFrutibar && f.points() > 0) this.fbarre = Math.max(0, this.fbarre + FBARRE_FRUIT_TIMEOUT);
      }
      if (f.state === 'alive') f.animate(clock.frames);
      if (f.state === 'vanishing' && f.vanish(clock.frames)) this.removeFruit(f);
    }
    for (const b of [...this.bonuses]) {
      if (b.vanishing) {
        if (b.vanish(clock.frames)) {
          this.bonuses.splice(this.bonuses.indexOf(b), 1);
          b.destroy();
        }
        continue;
      }
      b.move(tmod);
      b.animate(clock.frames);
      // Bonus.update : +10° par image Flash (sans tmod), soit 400°/s quel que soit l'écran.
      // Le portage ajoutait 10° par rafraîchissement : 1,5× trop vite à 60 Hz, 3× à 120 Hz.
      if (b.id === 23) b.rotation += ((FLECHE_ROTATION_SPEED * Math.PI) / 180) * clock.frames;
      if (b.id === 24) b.rotation = s.ang;
      b.time -= tmod;
      if (b.time <= 0) {
        this.ctx.play('sound_fdisp');
        b.vanishing = true;
      }
    }

    // Level.get_fruit / get_bonus.
    const col = this.snakeView.colRect();
    const f = this.getFruit(col);
    if (f) this.eatFruit(f);
    const b = this.bonuses.find((bo) => !bo.vanishing && !bo.moving && overlaps(bo.bounds(), col));
    if (b) {
      this.bonuses.splice(this.bonuses.indexOf(b), 1);
      const sound = applyBonus(this, b);
      b.destroy();
      if (sound) this.ctx.play(sound);
      this.ctx.shell.haptic('bonus');
    }
  }

  close(): void {
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('focus', this.onFocus);
    this.updates.clear();
    this.container.destroy({ children: true });
  }
}
