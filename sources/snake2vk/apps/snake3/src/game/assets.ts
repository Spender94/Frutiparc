import type { SoundManager } from '@frutiback/mt-engine';
import { Assets, Container, Rectangle, Sprite, Texture, type TextureSource } from 'pixi.js';
import { assetUrl } from './assetUrl';

/**
 * Ressources d'origine (voir scripts/import_assets.py) : chaque symbole Flash est un atlas
 * de frames de taille fixe, ancrées au centre comme dans le .fla.
 */
interface AtlasMeta {
  w: number;
  h: number;
  cols: number;
  frames: number;
  /** Polices bitmap : [début, largeur] utiles des chiffres 0..9. */
  digits?: [number, number][];
  /** fruit_type, bonus_type : boîte [x, y, w, h] du dessin dans chaque case. */
  boxes?: [number, number, number, number][];
}

export const SOUND_NAMES = [
  'sound_menu_loop',
  'sound_game_loop',
  'sound_game_over',
  'sound_fapp',
  'sound_glurps',
  'sound_glurps_2',
  'sound_fdisp',
  'sound_option',
  'sound_oapp',
  'sound_potion',
  'sound_ciseaux',
  'sound_cloche',
  'sound_sonnette',
  'sound_coffre',
  'sound_dynamite',
  'sound_effect_end',
  'sound_langue',
  'sound_ressort',
  'sound_sabre',
  'sound_explose',
  'sound_page',
  'sound_retmenu',
  'sound_rotmenu',
  'sound_selmenu',
] as const;

export type SoundName = (typeof SOUND_NAMES)[number];

/** Symboles chargés au démarrage. */
const ATLASES = [
  'barreScore',
  'beurk',
  'bonus_type',
  'playField',
  'bout',
  'bout_droite',
  'fbarre',
  'fbarre_mid',
  'fleche',
  'fruit_type',
  'langue',
  'menu',
  'menuBackground',
  'police',
  'policePointRed',
  'policePointYellow',
  'qparticule',
  'screen_pause',
  'screens',
  'slot',
  'snakeMask',
  'sonnette',
  'tete',
  'title',
  'trou',
] as const;

/**
 * Ce que le menu affiche (et les panneaux qu'il ouvre) : chargé avant de l'afficher. Le reste
 * (fruits, bonus, terrain…) se charge derrière, pendant qu'on est sur le menu ; une transition
 * vers un autre écran l'attend (voir `Library.ready`, `Transition`).
 */
const MENU_ATLASES: readonly AtlasName[] = ['fleche', 'menu', 'menuBackground', 'screens', 'snakeMask', 'title'];
const MENU_SOUNDS: readonly SoundName[] = ['sound_menu_loop', 'sound_option', 'sound_page', 'sound_retmenu', 'sound_rotmenu', 'sound_selmenu'];

/**
 * Clips animés redessinés image par image depuis le SWF publié (scripts/swf/export_clips.py) :
 * bonus du terrain (ciseaux, liquide des potions, mèche de la bombe), bombe posée, boule de feu et
 * anneau de l'explosion. HD seulement ; absents, ces dessins restent fixes.
 */
export const CLIP_ATLASES = ['bonus_anim', 'bombe', 'bombe_fx'] as const;

/** `optionPanel` est un SVG (voir `Library.load`), net à toute taille ; les autres sont des atlas. */
export type AtlasName = (typeof ATLASES)[number] | (typeof CLIP_ATLASES)[number] | 'optionPanel';

/**
 * Atlas HD (ajout Frutiback) : images redessinées depuis les vecteurs du .fla
 * (scripts/fla, voir PORTAGE.md), rognées et empaquetées. Mêmes cases que l'atlas d'origine.
 */
interface HdAtlas {
  w: number;
  h: number;
  /** Échelle des pages par rapport au jeu. */
  res: number;
  pages: string[];
  /** Par image : [page, x, y, w, h] dans la page (px HD), [ox, oy] = rognage dans la case (px ×1). */
  frames: [number, number, number, number, number, number, number][];
}

/** Atlas HD : chaque image garde la taille de sa case d'origine (orig) avec le rognage (trim). */
export async function loadHdAtlas(dir: string, name: string): Promise<Texture[]> {
  const hd = (await (await fetch(assetUrl(`${dir}${name}.json`))).json()) as HdAtlas;
  const pages = await Promise.all(
    hd.pages.map((p) => Assets.load<Texture>({ src: assetUrl(dir + p), data: { resolution: hd.res, autoGenerateMipmaps: true } })),
  );
  const r = hd.res;
  return hd.frames.map(([page, x, y, w, h, ox, oy]) => {
    if (w === 0) return Texture.EMPTY;
    return new Texture({
      source: pages[page]!.source,
      frame: new Rectangle(x / r, y / r, w / r, h / r),
      orig: new Rectangle(0, 0, hd.w, hd.h),
      trim: new Rectangle(ox, oy, w / r, h / r),
    });
  });
}

/** Images vectorielles de l'Encyclopéfruit (public/assets/encyclo), chargées à la première ouverture du livre. */
export const ENCYCLO_IMAGES = ['bookBase', 'bookHole', 'dropCorner', 'dropLarge', 'pageGrad', 'page1', 'page2', 'page3', 'page4', 'page5'] as const;
export type EncycloImage = (typeof ENCYCLO_IMAGES)[number];

export class Library {
  /** Tout est chargé (le menu n'attend que les siennes, voir `MENU_ATLASES`). */
  loaded = false;
  /** Une ressource n'a pas pu être chargée : les écrans de jeu ne s'ouvriront pas. */
  failed = false;
  /** Fin du chargement de fond (celui de `load` et ceux ajoutés par `background`). */
  ready: Promise<void> = Promise.resolve();
  private pending = 0;
  private base = '';

  /** Son chargé avant le menu (les autres arrivent derrière lui). */
  static isMenuSound(name: string): boolean {
    return (MENU_SOUNDS as readonly string[]).includes(name);
  }

  /** Ajoute `task` au chargement de fond : les écrans de jeu l'attendront aussi. */
  background(task: Promise<unknown>): void {
    this.pending++;
    this.loaded = false;
    const done = task.then(
      () => undefined,
      (err: unknown) => {
        this.failed = true;
        console.error('Chargement des ressources du jeu impossible', err);
      },
    );
    this.ready = Promise.all([this.ready, done]).then(() => {
      if (--this.pending === 0) this.loaded = !this.failed;
    });
  }
  private encycloImages: Promise<Record<EncycloImage, Texture>> | null = null;
  private readonly frames = new Map<string, Texture[]>();
  private readonly meta = new Map<string, AtlasMeta>();

  static async load(base: string, onProgress: (p: number) => void, sound: SoundManager): Promise<Library> {
    const lib = new Library();
    lib.base = base;
    const meta = (await (await fetch(assetUrl(`${base}assets/sprites.json`))).json()) as Record<string, AtlasMeta>;
    const fonts = Promise.all([
      new FontFace('DejaVu Sans', `url(${assetUrl(`${base}assets/fonts/DejaVuSans-Bold.woff`)})`, { weight: 'bold' }).load(),
      new FontFace('Alba', `url(${assetUrl(`${base}assets/fonts/ALBA____.TTF`)})`).load(),
      // Polices pixel du panneau d'options (celles du jeu d'origine).
      new FontFace('Verdana14St', `url(${assetUrl(`${base}assets/fonts/verdana14.woff`)})`).load(),
      new FontFace('Verdana12StB', `url(${assetUrl(`${base}assets/fonts/verdana12b.woff`)})`).load(),
    ]).then((faces) => faces.forEach((f) => document.fonts.add(f)));

    const hdNames = (await fetch(assetUrl(`${base}assets/hd/index.json`))
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => [])) as string[];

    const loadAtlas = async (name: (typeof ATLASES)[number]) => {
      if (hdNames.includes(name)) {
        await lib.loadHd(`${base}assets/hd/`, name, meta[name]!);
      } else {
        const tex = await Assets.load<Texture>(assetUrl(`${base}assets/sprites/${name}.png`));
        lib.slice(name, tex, meta[name]!);
      }
    };
    // Un son manquant ne doit pas empêcher de jouer.
    const loadSound = (name: SoundName) => sound.load(name, assetUrl(`${base}assets/sounds/${name}.m4a`)).catch(() => undefined);

    const first = ATLASES.filter((n) => MENU_ATLASES.includes(n));
    const firstSounds = SOUND_NAMES.filter((n) => MENU_SOUNDS.includes(n));
    let done = 0;
    const tick = () => onProgress(++done / (first.length + firstSounds.length));
    // Panneau d'options : le dessin vectoriel d'origine, rasterisé ×3 comme les grands décors.
    const optionPanel = Assets.load<Texture>({ src: assetUrl(`${base}assets/option/optionPanel.svg`), data: { resolution: 3 } }).then((tex) => {
      lib.frames.set('optionPanel', [tex]);
      lib.meta.set('optionPanel', { w: 460, h: 439.68, cols: 1, frames: 1 });
    });
    await Promise.all([
      fonts,
      optionPanel,
      ...first.map((n) => loadAtlas(n).then(tick)),
      ...firstSounds.map((n) => loadSound(n).then(tick)),
    ]);

    // Le reste, derrière le menu. Les gros fichiers d'abord : les fruits avant tout.
    const rest = ATLASES.filter((n) => !first.includes(n)).sort((a, b) => Number(b === 'fruit_type') - Number(a === 'fruit_type'));
    lib.background(
      Promise.all([
        ...rest.map(loadAtlas),
        ...CLIP_ATLASES.filter((n) => hdNames.includes(n)).map((name) =>
          lib.loadHd(`${base}assets/hd/`, name, meta.bonus_type!).catch(() => undefined),
        ),
        ...SOUND_NAMES.filter((n) => !firstSounds.includes(n)).map(loadSound),
      ]),
    );
    return lib;
  }

  /** Les dessins du livre (SVG, rasterisés ×3 comme le panneau d'options) : chargés une seule fois, à la demande. */
  loadEncyclo(): Promise<Record<EncycloImage, Texture>> {
    this.encycloImages ??= Promise.all(
      ENCYCLO_IMAGES.map((n) => Assets.load<Texture>({ src: assetUrl(`${this.base}assets/encyclo/${n}.svg`), data: { resolution: 3 } })),
    ).then((list) => Object.fromEntries(ENCYCLO_IMAGES.map((n, i) => [n, list[i]!])) as Record<EncycloImage, Texture>);
    return this.encycloImages;
  }

  private slice(name: string, tex: Texture, m: AtlasMeta): void {
    const list: Texture[] = [];
    const rows = Math.floor(tex.height / m.h);
    for (let i = 0; i < Math.min(m.frames, rows * m.cols); i++) {
      const x = (i % m.cols) * m.w;
      const y = Math.floor(i / m.cols) * m.h;
      list.push(new Texture({ source: tex.source, frame: new Rectangle(x, y, m.w, m.h) }));
    }
    this.frames.set(name, list);
    this.meta.set(name, m);
  }

  private async loadHd(dir: string, name: string, m: AtlasMeta): Promise<void> {
    this.frames.set(name, await loadHdAtlas(dir, name));
    this.meta.set(name, m);
  }

  /** Texture d'une frame (numérotée à partir de 1 comme gotoAndStop). */
  texture(name: AtlasName, frame = 1): Texture {
    const list = this.frames.get(name)!;
    return list[Math.min(Math.max(frame, 1), list.length) - 1]!;
  }

  /** Images chargées (une par page d'atlas), pour les envoyer à la carte graphique à l'avance. */
  textureSources(): TextureSource[] {
    const set = new Set<TextureSource>();
    for (const list of this.frames.values()) for (const t of list) if (t !== Texture.EMPTY) set.add(t.source);
    return [...set];
  }

  has(name: AtlasName): boolean {
    return this.frames.has(name);
  }

  frameCount(name: AtlasName): number {
    return this.frames.get(name)?.length ?? 0;
  }

  /** attachMovie : sprite ancré au centre, positionné sur la frame demandée. */
  sprite(name: AtlasName, frame = 1): Sprite {
    const s = new Sprite(this.texture(name, frame));
    s.anchor.set(0.5);
    return s;
  }

  /** Boîte du dessin relative au centre de la frame (le point d'ancrage Flash). */
  box(name: AtlasName, frame: number): { x: number; y: number; w: number; h: number } {
    const m = this.meta.get(name)!;
    const b = m.boxes?.[frame - 1] ?? [0, 0, m.w, m.h];
    return { x: b[0] - m.w / 2, y: b[1] - m.h / 2, w: b[2], h: b[3] };
  }

  digits(name: 'police' | 'policePointRed' | 'policePointYellow'): [number, number][] {
    return this.meta.get(name)!.digits!;
  }
}

/**
 * Port de asml.NumberMC : nombre affiché avec une police bitmap (frames 1..10 = 0..9).
 * Aligné à droite par défaut, comme le score ; `center` pour les popups.
 */
export class NumberMC extends Container {
  private value = Number.NaN;
  /** Positions des chiffres, utilisées par Popup pour placer les « beurk ». */
  digitsBounds = { left: 0, right: 0, height: 0 };

  constructor(
    private readonly lib: Library,
    private readonly font: 'police' | 'policePointRed' | 'policePointYellow',
    private readonly align: 'right' | 'center' = 'right',
    private readonly spacing = 1,
  ) {
    super();
  }

  setVal(v: number): void {
    if (v === this.value) return;
    this.value = v;
    this.removeChildren().forEach((c) => c.destroy());
    const metrics = this.lib.digits(this.font);
    const chars = String(Math.trunc(Math.abs(v)));
    const total = [...chars].reduce((w, c) => w + metrics[Number(c)]![1] + this.spacing, -this.spacing);
    let x = this.align === 'right' ? -total : -total / 2;
    for (const c of chars) {
      const d = Number(c);
      const [start, width] = metrics[d]!;
      const s = new Sprite(this.lib.texture(this.font, d + 1));
      s.anchor.set(0, 0.5);
      s.x = x - start;
      this.addChild(s);
      x += width + this.spacing;
    }
    const h = this.children[0] ? (this.children[0] as Sprite).height : 0;
    this.digitsBounds = { left: this.align === 'right' ? -total : -total / 2, right: x - this.spacing, height: h };
  }
}
