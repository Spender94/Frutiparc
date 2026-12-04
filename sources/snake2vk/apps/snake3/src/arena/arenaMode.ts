import {
  ARENA_COLORS,
  arenaConfig,
  type ArenaBomb,
  type ArenaBonus,
  type ArenaEvent,
  type ArenaFruit,
  type ArenaInput,
  BLACK_BOMB_RADIUS,
  BONUS,
  fruitScale,
  mulberry32,
  TICKS_PER_SECOND,
} from '@frutiback/arena-core';
import { Key } from '@frutiback/mt-engine';
import { Container, Graphics, type Sprite, Text } from 'pixi.js';
import type { SoundName } from '../game/assets';
import { HEIGHT, WIDTH } from '../game/const';
import { APPEAR_BONUS, liquidAtlas, POTION_IDS } from '../game/entities';
import { CHANNEL_MUSIC_1, CHANNEL_MUSIC_2, FONT, MUSIC_FADE_LENGTH, type GameContext, type Mode } from '../game/context';
import { fruitImageIndex } from '../game/rules';
import { writeSave } from '../game/save';
import { Thunder } from '../game/scares';
import { SCREEN, TextScreen } from '../game/textScreen';
import { Popup } from '../game/views';
import { ArenaHud } from './arenaHud';
import { loadArenaTheme } from './arenaTheme';
import { ArenaSnakeView, BlackBombLayer, makeArenaGround, SpriteLayer } from './arenaViews';
import { Camera } from './camera';
import { ConnectScreen } from './connectScreen';
import { connectView } from './connectState';
import { LocalArenaSource } from './localSource';
import { NetArenaSource } from './netSource';
import { PauseControl } from './pauseControl';
import { accountPseudo } from './accountPseudo';
import { PseudoScreen } from './pseudoScreen';
import { GroundQuake } from './quake';
import { arenaServerUrl } from './serverUrl';
import type { ArenaSource } from './source';
import type { ControlState } from '../touch/steer';
import { hudPlacement } from './hudPlacement';
import { ButtonRow, handednessButton, type RowButton } from '../touch/buttonRow';

/** Grondement du tonnerre (événement) : durée en images et amplitude de départ du tremblement (px). */
const RUMBLE_LENGTH = 50;
const RUMBLE_AMPLITUDE = 12;
/** Tremblement après l'explosion d'une bombe noire : durée (images) et amplitude (px). */
const BOOM_RUMBLE_LENGTH = 45;
const BOOM_RUMBLE_AMPLITUDE = 16;
const KEY_P = 80;
/** Retour au menu depuis la pause : « Q » (la touche M coupe le son, voir SoundToggle). */
const KEY_MENU = 81;
const KEY_R = 82;
/** Virage d'un pas de l'arène (rad) : marge du pilotage tactile. */
const ARENA_TURN = arenaConfig({ colors: ARENA_COLORS }).turn;

function bonusSound(id: number): SoundName {
  switch (id) {
    case BONUS.COFFRE:
      return 'sound_coffre';
    case BONUS.DYNAMITE:
      return 'sound_dynamite';
    case BONUS.PILULE:
    case BONUS.POTION_BLEUE:
      return 'sound_potion';
    default:
      return 'sound_option';
  }
}

/**
 * Écran du mode Arène (ajout Frutiback) : lit une source d'arène (locale ou serveur).
 * À chaque image : clavier → ArenaInput, avance de la source, dessin.
 */
export class ArenaMode implements Mode {
  private readonly container = new Container();
  private readonly world = new Container();
  private readonly bodies = new Container();
  private readonly heads = new Container();
  /** Sol de l'arène, posé dès que le thème (images propres au mode) est chargé. */
  private readonly groundLayer = new Container();
  private readonly source: ArenaSource;
  private readonly camera = new Camera();
  private readonly views = new Map<number, ArenaSnakeView>();
  private readonly fruitLayer: SpriteLayer<ArenaFruit>;
  private readonly bonusLayer: SpriteLayer<ArenaBonus>;
  private readonly bombLayer: SpriteLayer<ArenaBomb>;
  private readonly blackBombLayer: BlackBombLayer;
  private readonly hud: ArenaHud;
  /** Éclairs, entre le monde et le HUD (repère de l'écran). */
  private readonly sky = new Container();
  /** Orage de l'événement (Halloween : `thunder` dans event.json) ; absent en jeu normal. */
  private readonly thunder: Thunder | null;
  /** Au coup de tonnerre, le sol tremble et les fruits proches de l'écran sautent (comme en solo). */
  private readonly groundQuake = new GroundQuake();
  private readonly seed = Date.now() >>> 0;
  private quitting = false;
  private escLatch = true;
  private pause = new PauseControl();
  private pauseView: Container | null = null;
  /** Boutons tactiles de l'écran affiché (pause ou fin), à la place des touches. */
  private buttons: ButtonRow | null = null;
  /** Vrai entre un `blur` et un `focus` de la fenêtre (comme Game). */
  private blurred = false;
  private readonly onBlur = () => (this.blurred = true);
  private readonly onFocus = () => (this.blurred = false);
  /** Panneau de fin de partie, affiché tant que le joueur est mort. */
  private panel: TextScreen | null = null;
  private overlay: PseudoScreen | null = null;
  /** Connecté à la plateforme : le pseudo est celui du compte, on ne le change pas. */
  private readonly pseudoLocked: boolean;
  private pLatch = true;
  private eatToggle = false;
  /**
   * Pose de bombe demandée et pas encore vue par la simulation : une image ne contient pas
   * toujours un pas (40 pas/s pour 60 images/s), un appui bref ne doit pas se perdre.
   */
  private dropQueued = false;
  /** Éliminations du joueur, relevées à chaque image (son serpent disparaît à sa mort). */
  private kills = 0;
  /** Points marqués dans la partie en cours (somme des fruits que j'ai mangés). */
  private score = 0;
  /** Records de la partie en cours, envoyés à la plateforme à la mort ou au départ (une seule fois). */
  /** Pas de simulation vécus dans la partie (40 par seconde, pause et menu exclus). */
  private aliveTicks = 0;
  private reported = true;

  /** Panneaux de connexion (en ligne seulement). */
  private connect: ConnectScreen | null = null;
  private latch = { enter: true, r: true, esc: true };

  constructor(
    private readonly ctx: GameContext,
    private pseudo: string,
    private readonly onQuit: () => void,
    /** `online` : arène du serveur (si VITE_ARENA_SERVER) ; `onFallback` : passer hors ligne. */
    private readonly opts: { online: boolean; onFallback: () => void } = { online: false, onFallback: () => undefined },
  ) {
    this.pseudoLocked = accountPseudo(ctx.frutiparc?.username) !== null;
    const url = arenaServerUrl();
    this.source = opts.online && url ? new NetArenaSource(url) : new LocalArenaSource(this.seed);
    const { lib } = ctx;
    this.fruitLayer = new SpriteLayer<ArenaFruit>(
      (f) => lib.sprite('fruit_type', fruitImageIndex(f.kind)),
      (f) => fruitScale(f),
    );
    // Potions (bleue, mélasse = potion verte) : le liquide ondule comme au Challenge.
    const liquid = lib.has('bonus_liquid1');
    this.bonusLayer = new SpriteLayer<ArenaBonus>(
      (b) => lib.sprite('bonus_type', b.id),
      () => 1,
      APPEAR_BONUS,
      (b, age) => (liquid && POTION_IDS.includes(b.id) ? lib.texture(liquidAtlas(age), b.id) : null),
    );
    this.bombLayer = new SpriteLayer<ArenaBomb>(() => lib.sprite('bonus_type', BONUS.BOMBE), () => 1.3, APPEAR_BONUS);
    this.world.addChild(
      this.groundLayer,
      this.fruitLayer.container,
      this.bonusLayer.container,
      this.bombLayer.container,
      this.bodies,
      this.heads,
    );
    // Au-dessus des serpents : la zone rouge les teinte, et le chrono reste lisible.
    this.blackBombLayer = new BlackBombLayer(lib, BLACK_BOMB_RADIUS);
    this.world.addChild(this.blackBombLayer.container);
    this.container.addChild(this.world, this.sky);
    this.thunder = ctx.event?.thunder ? new Thunder(ctx, this.sky, null, ctx.event.thunder, false, !this.source.online) : null;
    if (this.thunder) {
      this.thunder.onRumble = () => {
        this.camera.quake(RUMBLE_LENGTH, RUMBLE_AMPLITUDE);
        this.groundQuake.rumble();
        this.source.rumble();
      };
    }
    this.hud = new ArenaHud(lib);
    this.container.addChild(this.hud.container);
    if (this.source.online)
      this.connect = new ConnectScreen(this.container, () => this.ctx.touch.active, {
        menu: () => this.ctx.keys.tap(Key.ESCAPE),
        offline: () => this.ctx.keys.tap(Key.ENTER),
        retry: () => this.ctx.keys.tap(KEY_R),
      });
    ctx.root.addChild(this.container);
    this.loadGround();
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('focus', this.onFocus);
    this.startMusic();
    this.join();
    this.render();
  }

  private loadGround(): void {
    const { width, height } = this.source;
    void loadArenaTheme(import.meta.env.BASE_URL, this.ctx.event).then((theme) => {
      // L'écran a pu être quitté pendant le chargement.
      if (this.groundLayer.destroyed) return;
      this.groundLayer.addChild(makeArenaGround(theme, this.ctx.event?.frame ?? null, width, height, mulberry32(this.seed)));
    });
  }

  private join(): void {
    this.source.join(this.pseudo, this.ctx.skin?.id ?? null);
    this.kills = 0;
    this.score = 0;
    this.aliveTicks = 0;
    this.reported = false;
    const id = this.source.playerId;
    const me = id !== null ? this.source.snakes.get(id) : undefined;
    if (me) {
      this.camera.x = me.x;
      this.camera.y = me.y;
    }
  }

  /** Musique de partie, comme Game (fondu du canal 1 vers le canal 2). */
  private startMusic(): void {
    const { sound } = this.ctx;
    sound.setVolume(CHANNEL_MUSIC_2, 0);
    sound.fade(CHANNEL_MUSIC_1, CHANNEL_MUSIC_2, MUSIC_FADE_LENGTH);
    sound.loop('sound_game_loop', CHANNEL_MUSIC_2);
  }

  /** Touches du joueur (← → ↑ par défaut, voir keyConfig). */
  private input(): ArenaInput {
    const [left, right, up] = this.ctx.keyConfig;
    const k = this.ctx.keys;
    const turn = (k.isDown(right!) ? 1 : 0) - (k.isDown(left!) ? 1 : 0);
    return { turn: turn as -1 | 0 | 1, boost: k.isDown(up!), drop: this.dropQueued };
  }

  /** Vrai en pleine partie (ni pause ni fin) : les boutons d'aide et de son s'effacent, comme en solo. */
  get playing(): boolean {
    return this.source.playerId !== null && !this.pause.paused;
  }

  /** Pilotage tactile : serpent du joueur (prédit en ligne) ; null hors partie, en pause ou pendant le pseudo. */
  control(): ControlState | null {
    const me = this.source.playerId;
    if (me === null || this.pause.paused || this.overlay || this.panel) return null;
    const s = this.source.snakes.get(me);
    return s ? { heading: s.ang, turnStep: ARENA_TURN, fourWay: false, canReverse: false } : null;
  }

  main(): void {
    if (this.quitting) return;
    if (this.source instanceof NetArenaSource && this.connect) {
      const now = performance.now();
      const v = connectView(this.source.status, this.source.statusSince, now);
      this.connect.show(v, now / 1000);
      if (v !== 'none') {
        const k = this.ctx.keys;
        const enter = k.isDown(Key.ENTER);
        const r = k.isDown(KEY_R);
        const esc = k.isDown(Key.ESCAPE);
        if (esc && !this.latch.esc) return this.quit();
        if (enter && !this.latch.enter && (v === 'failed' || v === 'lost')) {
          this.quitting = true;
          this.opts.onFallback();
          return;
        }
        if (r && !this.latch.r && v === 'lost') this.source.reconnect();
        this.latch = { enter, r, esc };
        // L'arène reçue continue de s'afficher derrière le panneau.
        this.render();
        return;
      }
      this.latch = { enter: true, r: true, esc: true };
    }
    this.hud.fadeLeft(this.playing);
    if (this.overlay) this.overlay.main();
    else if (this.source.playerId !== null) {
      // En partie : Échap (ou la perte de focus) met en pause ; Q quitte, depuis la pause seulement.
      const keys = this.ctx.keys;
      // En ligne, l'arène est partagée : ni la perte de focus ni Échap ne figent la partie.
      const online = this.source.online;
      const action = this.pause.update(keys.isDown(Key.ESCAPE), keys.isDown(KEY_MENU), !online && (document.hidden || this.blurred || this.ctx.shell.pause.interrupted));
      if (action === 'quit') {
        this.quit();
        return;
      }
      if (action === 'pause' || action === 'resume') this.togglePauseView(this.pause.paused);
      if (this.pause.paused && !online) return;
    } else {
      const esc = this.ctx.keys.isDown(Key.ESCAPE);
      if (esc && !this.escLatch) {
        this.quit();
        return;
      }
      this.escLatch = esc;
      if (this.panel) {
        this.panel.main();
        const p = this.ctx.keys.isDown(KEY_P);
        if (p && !this.pLatch && this.panel && !this.pseudoLocked) this.openPseudo();
        this.pLatch = p;
      }
    }
    // L'arène continue de vivre derrière le panneau de fin.
    this.thunder?.update(this.ctx.clock.frames);
    this.groundQuake.update(this.ctx.clock.frames);
    this.simulate();
    this.render();
  }

  private simulate(): void {
    const k = this.ctx.keys;
    const me = this.source.playerId;
    if (me !== null && (k.isDown(Key.SPACE) || k.isDown(Key.DOWN))) this.dropQueued = true;
    if (me !== null) {
      const mine = this.source.snakes.get(me);
      this.kills = mine?.kills ?? this.kills;
    }
    const events = this.source.update(
      this.ctx.clock.deltaT,
      () => {
        const input = this.input();
        this.aliveTicks++;
        this.dropQueued = false;
        return input;
      },
      () => {
        for (const v of this.views.values()) v.savePrev();
      },
    );
    this.handle(events, me);
  }

  /** Points d'un fruit qui jaillissent dans le monde (le Popup du Challenge), jusqu'à ce qu'ils se rétractent. */
  private popup(x: number, y: number, points: number): void {
    const popup = new Popup(this.ctx.lib, x, y, points);
    this.world.addChild(popup);
    const update = () => {
      popup.update(this.ctx.clock.deltaT);
      if (popup.done) this.ctx.updates.remove(update);
    };
    this.ctx.updates.push(update);
  }

  /** `me` : serpent du joueur avant ces événements (il a pu mourir pendant). */
  private handle(events: ArenaEvent[], me: number | null): void {
    const view = this.camera.view();
    const near = (p: { x: number; y: number }) =>
      p.x > view.left && p.x < view.right && p.y > view.top && p.y < view.bottom;
    for (const e of events) {
      switch (e.type) {
        case 'eat':
          if (e.snake === me) {
            this.eatToggle = !this.eatToggle;
            this.ctx.play(this.eatToggle ? 'sound_glurps' : 'sound_glurps_2');
            // Les points du fruit jaillissent à l'endroit mangé, comme au Challenge.
            if (e.points > 0) {
              this.score += e.points;
              this.popup(e.x, e.y, e.points);
            }
          }
          break;
        case 'bonus':
          if (e.snake === me) {
            this.ctx.play(bonusSound(e.bonusId));
            this.ctx.shell.haptic('bonus');
          }
          break;
        case 'explosion':
          if (near(e)) {
            this.ctx.play('sound_explose');
            this.camera.shake = e.black ? 24 : 14;
          }
          if (e.black) this.blackBoom(e);
          break;
        case 'blackBombReady':
          if (e.snake === me) this.ctx.play('sound_oapp');
          break;
        case 'blackBombPlaced':
          if (near(e)) this.ctx.play('sound_option');
          break;
        case 'death':
          if (e.snake === me) this.die();
          else if (near(e)) this.ctx.play('sound_explose');
          break;
        case 'fruitHop': {
          const v = this.camera.view(400);
          if (e.x > v.left && e.x < v.right && e.y > v.top && e.y < v.bottom) {
            this.groundQuake.hop(e.uid, e.fromX, e.fromY, e.delay, e.blast);
          }
          break;
        }
        case 'thunder':
          this.thunder?.strike();
          break;
        case 'spawn':
          break;
      }
    }
  }

  /** Bombe noire qui explose : souffle à l'écran et sol qui tremble (les fruits sautent via fruitHop). */
  private blackBoom(e: { x: number; y: number }): void {
    this.blackBombLayer.boom(e.x, e.y);
    const view = this.camera.view(BLACK_BOMB_RADIUS);
    if (e.x < view.left || e.x > view.right || e.y < view.top || e.y > view.bottom) return;
    this.camera.quake(BOOM_RUMBLE_LENGTH, BOOM_RUMBLE_AMPLITUDE);
    this.groundQuake.rumble(true);
  }

  /** Fin de partie : musique de game over et panneau « Score final ». */
  /** Envoie les records de la partie à Frutiparc (compte connecté), une fois par partie. */
  private reportRecords(): void {
    if (this.reported) return;
    this.reported = true;
    void this.ctx.frutiparc?.submitArena({
      score: this.score,
      kills: this.kills,
      survie: this.aliveTicks / TICKS_PER_SECOND,
    });
  }

  private die(): void {
    this.reportRecords();
    // En ligne, on peut mourir le panneau « La partie continue » ouvert : on le referme.
    this.togglePauseView(false);
    this.pause = new PauseControl();
    const { sound } = this.ctx;
    sound.setVolume(CHANNEL_MUSIC_1, 0);
    sound.fade(CHANNEL_MUSIC_2, CHANNEL_MUSIC_1, MUSIC_FADE_LENGTH);
    sound.playSound('sound_game_over', CHANNEL_MUSIC_1);
    this.ctx.play('sound_explose');
    this.ctx.shell.haptic('death');
    this.panel = new TextScreen(
      this.ctx,
      this.container,
      SCREEN.gameOver,
      this.ctx.touch.active
        ? `Score final : ${this.score}\nAdversaires éliminés : ${this.kills}`
        : `Score final : ${this.score}\nAdversaires éliminés : ${this.kills}\n\nEntrée : rejouer\n${this.pseudoLocked ? '' : 'P : changer de pseudo · '}Échap : menu`,
    );
    this.panel.setPress(() => this.replay());
    this.showButtons([
      { label: 'Rejouer', onTap: () => this.replay() },
      ...(this.pseudoLocked ? [] : [{ label: 'Pseudo', onTap: () => this.ctx.keys.tap(KEY_P) }]),
      { label: 'Menu', onTap: () => this.quit() },
      handednessButton(this.ctx),
    ]);
    this.pLatch = true;
  }

  private showButtons(list: RowButton[] | null): void {
    this.buttons?.destroy();
    this.buttons = list && this.ctx.touch.active ? new ButtonRow(list, HEIGHT - 52, this.container) : null;
  }

  private pauseButtons(): RowButton[] {
    return [
      { label: 'Reprendre', onTap: () => this.ctx.keys.tap(Key.ESCAPE) },
      { label: 'Menu', onTap: () => this.quit() },
      handednessButton(this.ctx),
    ];
  }

  /** Écran de pause du mode solo, avec les touches de l'arène. */
  private togglePauseView(show: boolean): void {
    this.pauseView?.destroy({ children: true });
    this.pauseView = null;
    this.showButtons(null);
    if (!show) return;
    const touch = this.ctx.touch.active;
    const v = new Container();
    if (this.source.online) {
      // En ligne, pas de vraie pause : un bandeau rappelle que la partie continue.
      const text = new Text({
        text: touch ? 'La partie continue !' : 'La partie continue !\nQ : quitter vers le menu · Échap : reprendre',
        style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 16, fill: 0xffffff, align: 'center', stroke: { color: 0x1f4a00, width: 3 } },
      });
      text.anchor.set(0.5);
      const band = new Graphics().rect(-WIDTH * 1.5, -text.height / 2 - 12, WIDTH * 3, text.height + 24).fill({ color: 0x000000, alpha: 0.45 });
      v.addChild(band, text);
      v.position.set(WIDTH / 2, HEIGHT / 2);
      this.container.addChild(v);
      this.pauseView = v;
      this.showButtons(this.pauseButtons());
      return;
    }
    const img: Sprite = this.ctx.lib.sprite('screen_pause');
    img.alpha = 0.85;
    // L'image (700×480) est agrandie pour couvrir toute la zone visible, pas seulement le terrain.
    const view = this.ctx.screen.view;
    const viewW = view.right - view.left;
    const viewH = view.bottom - view.top;
    img.scale.set(Math.max(viewW / img.texture.width, viewH / img.texture.height));
    const hint = new Text({
      text: 'Échap : reprendre · Q : menu',
      style: { fontFamily: FONT, fontWeight: 'bold', fontSize: 15, fill: 0xffffff, stroke: { color: 0x1f4a00, width: 3 } },
    });
    hint.anchor.set(0.5, 0);
    hint.y = viewH / 2 - 40;
    hint.visible = !touch;
    v.addChild(img, hint);
    v.position.set((view.left + view.right) / 2, (view.top + view.bottom) / 2);
    this.container.addChild(v);
    this.pauseView = v;
    this.showButtons(this.pauseButtons());
  }

  private replay(): void {
    this.showButtons(null);
    this.panel?.close();
    this.panel = null;
    this.pause = new PauseControl();
    this.startMusic();
    this.join();
  }

  private openPseudo(): void {
    if (this.panel) this.panel.container.visible = false;
    if (this.buttons) this.buttons.container.visible = false;
    this.overlay = new PseudoScreen(
      this.ctx,
      this.pseudo,
      (pseudo) => {
        this.pseudo = pseudo;
        this.ctx.save.pseudo = pseudo;
        writeSave(this.ctx.save);
        this.closePseudo();
      },
      () => this.closePseudo(),
      this.container,
    );
  }

  /** Retour au panneau de fin ; les touches tenues (Entrée, Échap) ne doivent rien redéclencher. */
  private closePseudo(): void {
    this.overlay?.close();
    this.overlay = null;
    this.escLatch = true;
    if (this.buttons) this.buttons.container.visible = true;
    if (this.panel) {
      this.panel.container.visible = true;
      this.panel.setPress(() => this.replay());
    }
  }

  private render(): void {
    // Toute la zone visible (plus large que le terrain sur téléphone) ; au toucher, le HUD évite
    // le bouton pause et laisse les coins du bas aux commandes.
    const screen = this.ctx.screen;
    this.camera.screen = screen.view;
    this.hud.touch = this.ctx.touch.active;
    this.hud.place(hudPlacement(screen.view, this.ctx.touch.active ? screen.pause : null));
    const alpha = this.source.alpha;
    const meId = this.source.playerId;
    for (const [id, v] of this.views) {
      if (!this.source.snakes.has(id)) {
        v.destroy();
        this.views.delete(id);
      }
    }
    for (const s of this.source.snakes.values()) {
      if (!this.views.has(s.id)) {
        const human = this.source.online && !s.isBot;
        const skin = s.isBot ? null : this.ctx.skin;
        this.views.set(s.id, new ArenaSnakeView(this.ctx.lib, s, this.bodies, this.heads, skin, s.id !== meId, human));
      }
    }
    const me = meId !== null ? this.views.get(meId) : undefined;
    if (me) {
      const h = me.headPos(alpha);
      this.camera.x = h.x;
      this.camera.y = h.y;
    }
    this.camera.apply(this.world);
    const view = this.camera.view();
    for (const v of this.views.values()) v.draw(alpha, view);
    const frames = this.ctx.clock.frames;
    this.fruitLayer.sync(this.source.fruits, view, (f) => this.groundQuake.fruitPos(f), frames);
    this.bonusLayer.sync(this.source.bonuses, view, (b) => this.groundQuake.shake(b), frames);
    this.bombLayer.sync(
      this.source.bombs.filter((b) => !b.black),
      view,
      undefined,
      frames,
    );
    // Bip à chaque seconde du chrono des bombes noires à l'écran.
    if (this.blackBombLayer.sync(this.source.bombs, view, TICKS_PER_SECOND, this.ctx.clock.frames).length > 0) {
      this.ctx.play('sound_cloche');
    }
    this.hud.update({
      me: meId !== null ? this.source.snakes.get(meId) : undefined,
      board: this.source.board,
      heat: this.source.heat,
      width: this.source.width,
      height: this.source.height,
      online: this.source.online,
    });
  }

  private quit(): void {
    this.showButtons(null);
    this.quitting = true;
    this.onQuit();
  }

  close(): void {
    this.reportRecords();
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('focus', this.onFocus);
    this.thunder?.stop();
    this.source.close();
    this.connect?.destroy();
    this.overlay?.close();
    this.overlay = null;
    this.container.destroy({ children: true });
  }
}
