import { Clock, Keyboard, SoundManager, UpdateList } from '@frutiback/mt-engine';
import { Application, Container, Filter, Graphics, Text } from 'pixi.js';
import { Library } from './game/assets';
import { warmUp } from './game/warmup';
import { HEIGHT, WIDTH } from './game/const';
import { CHANNEL_MUSIC_1, CHANNEL_MUSIC_2, type GameContext } from './game/context';
import { Manager } from './game/manager';
import { loadKeyConfig } from './game/keyConfig';
import { loadSave } from './game/save';
import { loadEvent } from './game/events';
import { loadNightIcons } from './game/nightIcons';
import { loadSkin } from './game/skins';
import { arenaHelp, touchHelp } from './arena/arenaHelp';
import { arenaServerUrl, wakeServer } from './arena/serverUrl';
import { HelpButton } from './game/help';
import { applySoundOptions } from './game/menuOptions';
import { SOUND_BUTTON, SoundToggle } from './game/soundToggle';
import { layoutFor, NO_INSETS, sceneView, toGame, type Insets, type Layout } from './touch/layout';
import { cssColor, inkFor, pageColor } from './touch/pageColor';
import { TouchControls } from './touch/controls';
import { Shell } from './touch/shell';
import { TouchMode } from './touch/touchMode';
import { isEmbedded } from './game/embed';
import { FrutiparcSession, pageSid, readSid } from './game/frutiparc';

/** Marges de sécurité CSS (encoche, barre d'accueil), en px. */
function readInsets(): Insets {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string) => parseFloat(s.getPropertyValue(name)) || 0;
  return { top: v('--sat'), right: v('--sar'), bottom: v('--sab'), left: v('--sal') };
}

/** Page plein écran (téléphone, tablette, ou dès qu'on a touché l'écran). */
function isMobileLayout(): boolean {
  return document.documentElement.classList.contains('mobile');
}

async function boot(): Promise<void> {
  // Filtres (teintes de panneaux, nuit…) calculés à la résolution de l'écran, pas en ×1 :
  // sinon tout ce qui est filtré devient flou une fois le jeu agrandi.
  Filter.defaultOptions.resolution = 'inherit';
  const app = new Application();
  await app.init({ width: WIDTH, height: HEIGHT, background: 0x83ca22, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
  const holder = document.getElementById('game')!;
  holder.appendChild(app.canvas);

  // Le jeu garde ses coordonnées 700×480 dans `gameLayer`, agrandi et centré ; le canevas fait la
  // taille affichée (net une fois agrandi). Sur téléphone, l'écran est plus large que le terrain :
  // les modes qui le peuvent (Arène, fond du menu) s'étendent sur toute la zone visible.
  const gameLayer = new Container();
  app.stage.addChild(gameLayer);
  const screen: GameContext['screen'] = { view: { left: 0, top: 0, right: WIDTH, bottom: HEIGHT }, pause: null, full: false };
  const save = loadSave();
  let layout: Layout = layoutFor(WIDTH, HEIGHT, NO_INSETS, false);
  const onLayout: ((l: Layout) => void)[] = [];
  const fit = () => {
    const w = holder.clientWidth;
    const h = holder.clientHeight;
    // Hébergé par une plateforme, sur ordinateur : comme le Snake d'origine, seule la scène 700×480 est
    // dessinée, agrandie au maximum dans la fenêtre, sur le vert de la page (le décor ne se prolonge pas).
    const fixedField = isEmbedded() && !isMobileLayout();
    layout = layoutFor(w, h, isMobileLayout() ? readInsets() : NO_INSETS, save.leftHanded);
    app.renderer.resize(w, h, window.devicePixelRatio || 1);
    gameLayer.position.set(layout.game.x, layout.game.y);
    gameLayer.scale.set(layout.game.scale);
    screen.view = sceneView(layout, fixedField && !screen.full);
    screen.pause = isMobileLayout() ? toGame(layout, layout.pause) : null;
    for (const f of onLayout) f(layout);
  };
  new ResizeObserver(fit).observe(holder);
  fit();
  const touch = new TouchMode(window, (active) => {
    if (active) document.documentElement.classList.add('mobile');
    shell.refreshPortrait();
    fit();
  });
  const shell = new Shell(touch);

  const loading = new Container();
  const bar = new Graphics();
  const label = new Text({ text: 'Chargement…', style: { fontFamily: 'Verdana, "DejaVu Sans", sans-serif', fontWeight: 'bold', fontSize: 18, fill: 0xffffff } });
  label.anchor.set(0.5);
  label.position.set(WIDTH / 2, HEIGHT / 2 - 30);
  loading.addChild(label, bar);
  gameLayer.addChild(loading);

  // Manager.init : sons sur le canal 0, musiques à 50 % sur les canaux 1 et 2.
  const sound = new SoundManager(0);
  sound.setVolume(CHANNEL_MUSIC_1, 50);
  sound.setVolume(CHANNEL_MUSIC_2, 50);
  applySoundOptions(sound, save);

  const lib = await Library.load(import.meta.env.BASE_URL, (p) => {
    bar.clear().roundRect(WIDTH / 2 - 150, HEIGHT / 2, 300, 14, 7).fill({ color: 0x006c00, alpha: 0.3 });
    bar.roundRect(WIDTH / 2 - 150, HEIGHT / 2, 300 * p, 14, 7).fill(0xffffff);
  }, sound);
  // Événement saisonnier choisi dans .env (VITE_EVENT=halloween ; vide = jeu normal).
  const event = await loadEvent(import.meta.env.BASE_URL, import.meta.env.VITE_EVENT || null);
  // Couleur de la page autour du jeu (bandes, encoche, portrait), assortie au terrain de l'événement.
  // Hébergé sans événement : le vert de Frutiparc (#ADE76B), comme le Snake d'origine.
  const page = isEmbedded() && !event ? 0xade76b : pageColor(event);
  app.renderer.background.color = page;
  document.documentElement.style.setProperty('--page', cssColor(page));
  document.documentElement.style.setProperty('--page-ink', inkFor(page));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', cssColor(page));
  // Sons de l'événement : ils remplacent ceux du même nom (musique de partie, bruitages…). Ceux du
  // menu tout de suite ; les autres après ceux du jeu normal, encore en chargement derrière le menu
  // (sinon l'original, arrivé après, reprendrait sa place).
  const eventSounds = (menu: boolean) =>
    Promise.all((event?.sounds ?? []).filter(([name]) => Library.isMenuSound(name) === menu).map(([name, url]) => sound.load(name, url).catch(() => undefined)));
  await eventSounds(true);
  lib.background(lib.ready.then(() => eventSounds(false)));
  // Skin : celui imposé par l'événement (ex. squelette pour Halloween).
  const skinId = event?.skin ?? null;
  const skin = skinId ? await loadSkin(import.meta.env.BASE_URL, skinId) : null;
  // Dessins des bonus de nuit (mode Difficile d'un événement).
  if (event?.difficulty) await loadNightIcons(import.meta.env.BASE_URL);
  // Compte de la plateforme (?sid=) : sans lui, ou s'il est inconnu, le jeu reste hors ligne.
  const sid = pageSid() ?? readSid(location.search);
  const frutiparc = sid ? await FrutiparcSession.open(sid, undefined, '', !import.meta.env.VITE_NO_SCORES) : null;
  loading.destroy({ children: true });

  const root = new Container();
  gameLayer.addChild(root);

  const ctx: GameContext = {
    clock: new Clock(),
    keys: new Keyboard(),
    updates: new UpdateList(),
    root,
    lib,
    sound,
    play: (name) => sound.play(name),
    save,
    keyConfig: loadKeyConfig(save.keys),
    skin,
    event,
    frutiparc,
    nightMode: false,
    touch,
    shell,
    screen,
    relayout: fit,
  };
  // Arène en ligne : réveil anticipé du serveur (Render l'endort après 15 min sans joueur).
  const arenaUrl = arenaServerUrl();
  if (arenaUrl && import.meta.env.VITE_ARENA) wakeServer(arenaUrl);
  const manager = new Manager(ctx);
  // Boutons d'aide et de son, au-dessus de tous les écrans (hors de la racine masquée par les
  // transitions). Pendant un événement, l'aide se place en premier et le son juste à sa droite ;
  // sans événement, l'aide (Arène seulement) vient après le son, qui garde sa place dans les menus.
  const eventHelp = event?.help ? { name: event.name, help: event.help } : null;
  const online = arenaServerUrl() !== null;
  // Hébergé par une plateforme : pas de bouton son (les Options règlent musique et effets).
  const showSound = !isEmbedded();
  const help = new HelpButton(
    ctx,
    eventHelp || !showSound ? SOUND_BUTTON.x : SOUND_BUTTON.x + 32,
    eventHelp,
    arenaHelp(eventHelp, online),
    arenaHelp(eventHelp, online, true),
    touchHelp(),
  );
  const soundToggle = new SoundToggle(ctx, eventHelp ? SOUND_BUTTON.x + 32 : SOUND_BUTTON.x);
  help.view.alpha = help.available ? 1 : 0;
  gameLayer.addChild(help.overlay, help.view);
  if (showSound) gameLayer.addChild(soundToggle.view);
  // Touches choisies par le joueur (Options) : le navigateur n'en fait pas son effet (Tab, /…).
  ctx.keys.block(ctx.keyConfig);
  const controls = new TouchControls(ctx.keys, ctx.keyConfig, () => touch.active, () => shell.haptic('tap'));
  app.stage.addChild(controls.view);
  onLayout.push((l) => controls.setLayout(l));
  // Doigt annulé par le système (geste du bord, appel) : Pixi ne transmet pas `pointercancel`.
  window.addEventListener('pointercancel', (e) => controls.cancel(e.pointerId));
  window.addEventListener('blur', () => controls.cancelAll());
  document.addEventListener('visibilitychange', () => document.hidden && controls.cancelAll());
  controls.setLayout(layout);

  // Images du jeu envoyées à la carte graphique pendant le menu, pas à l'ouverture de la partie.
  void lib.ready.then(() => warmUp(app.renderer, app.ticker, lib.textureSources()));

  app.ticker.add((ticker) => {
    ctx.clock.update(ticker.deltaMS);
    help.arena = manager.inArena;
    help.update();
    // Aide ouverte : le jeu est figé.
    controls.update(help.blocking ? null : manager.control());
    if (!help.blocking) manager.main();
    shell.setAwake(manager.inGame);
    soundToggle.update();
    // En pleine partie, les boutons céderaient la place aux bonus ramassés (même coin) : on les
    // efface en fondu et ils reviennent en pause, au game over et dans les menus.
    const shown = !manager.playing || help.blocking;
    for (const [view, on] of [
      [help.view, shown && help.available],
      ...(showSound ? ([[soundToggle.view, shown]] as const) : []),
    ] as const) {
      view.alpha = Math.min(1, Math.max(0, view.alpha + (on ? 0.15 : -0.15) * ctx.clock.frames));
      view.visible = view.alpha > 0;
    }
    ctx.keys.endFrame();
    shell.endFrame();
  });
}

void boot();
