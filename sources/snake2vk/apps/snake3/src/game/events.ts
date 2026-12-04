import { Assets, type Texture } from 'pixi.js';
import { loadHdAtlas } from './assets';
import type { ScareKind } from './scares';
import { assetUrl } from './assetUrl';

/**
 * Événements saisonniers (ajout Frutiback) : un thème qui habille temporairement la scène de
 * jeu. Chaque événement vit dans public/assets/events/<id>/ avec un event.json ; tout ce qu'il
 * ne précise pas garde l'apparence d'origine de Frutisnake.
 *
 * Activation manuelle pour l'instant : `?event=halloween` dans l'adresse.
 */
interface EventManifest {
  id: string;
  name: string;
  /** Fond du terrain (remplace le clip `playField`). */
  playField?: string;
  colors?: {
    /** Cadre autour du terrain (vert #83CA22 d'origine). */
    frame?: string;
    /** Bandeau du score (blanc d'origine). */
    scoreBar?: string;
    /** Page autour du jeu sur téléphone (bandes, encoche) ; par défaut, la couleur du cadre. */
    page?: string;
  };
  /**
   * Matrice de couleurs 4×5 (20 valeurs, comme ColorMatrixFilter) appliquée au fond des panneaux
   * de la partie (Game over, nouveau fruit…) ; le texte n'est pas touché.
   */
  panelMatrix?: number[];
  /**
   * Atlas HD recolorés (scripts/fla/export_hd.py --event <id>), dans <id>/hd/ : ils remplacent
   * les atlas normaux sur la scène de jeu (ex. frutibarre aux couleurs de l'événement).
   */
  hd?: { atlases: string[]; recolor: unknown[] };
  /** Skin imposé pendant l'événement (ex. « squelette »). */
  skin?: string;
  /** Choix Facile / Difficile (mode nuit) au lancement d'une partie. */
  difficulty?: boolean;
  /** Texte de présentation du panneau de choix. */
  intro?: string;
  /** Multiplicateur des points des fruits en mode Difficile (ex. 2 = points doublés). */
  hardScore?: number;
  /** Sons remplacés pendant l'événement (fichiers <id>/sounds/<nom>.m4a). */
  sounds?: string[];
  /** Frissons du mode Difficile : orage, nuée de chauves-souris, fantôme (src/game/scares.ts). */
  scares?: ScareKind[];
  /** Orage de fond, dans les deux modes : un coup de tonnerre toutes les [min, max] secondes. */
  thunder?: [number, number];
  /** Éclairs silencieux du mode Difficile, pour revoir le terrain : un toutes les [min, max] s. */
  lightning?: [number, number];
  /** Aide de l'événement (bouton « ? ») : ce qui change, par mode. */
  help?: EventHelp;
}

export interface EventHelp {
  /** Sous-titre sous le nom de l'événement. */
  intro: string;
  /** Valable dans les deux modes. */
  common: string[];
  easy: string[];
  hard: string[];
  /** Ce que l'événement change dans le mode Arène (ajouté à l'aide de ce mode). */
  arena?: string[];
}

export interface GameEvent {
  id: string;
  name: string;
  playField: Texture | null;
  frame: number | null;
  scoreBar: number | null;
  /** Couleur de la page autour du jeu (null : celle du cadre). */
  page: number | null;
  panelMatrix: number[] | null;
  /** Atlas propres à l'événement, par nom d'atlas du jeu. */
  atlases: Map<string, Texture[]>;
  skin: string | null;
  difficulty: boolean;
  intro: string;
  hardScore: number;
  /** Sons à charger à la place de ceux du jeu : nom → adresse. */
  sounds: [string, string][];
  scares: ScareKind[];
  thunder: [number, number] | null;
  lightning: [number, number] | null;
  help: EventHelp | null;
}

export const EVENT_IDS = ['halloween'] as const;

const color = (c?: string) => (c ? parseInt(c.slice(1), 16) : null);

export async function loadEvent(base: string, id: string | null): Promise<GameEvent | null> {
  if (!id || !(EVENT_IDS as readonly string[]).includes(id)) return null;
  const dir = `${base}assets/events/${id}/`;
  const m = (await (await fetch(assetUrl(`${dir}event.json`))).json()) as EventManifest;
  const playField = m.playField ? await Assets.load<Texture>({ src: assetUrl(dir + m.playField), data: { autoGenerateMipmaps: true } }) : null;
  const atlases = new Map<string, Texture[]>();
  if (m.hd) {
    const names = (await (await fetch(assetUrl(`${dir}hd/index.json`))).json()) as string[];
    await Promise.all(names.map(async (n) => atlases.set(n, await loadHdAtlas(`${dir}hd/`, n))));
  }
  return {
    id: m.id,
    name: m.name,
    playField,
    frame: color(m.colors?.frame),
    scoreBar: color(m.colors?.scoreBar),
    page: color(m.colors?.page),
    panelMatrix: m.panelMatrix ?? null,
    atlases,
    skin: m.skin ?? null,
    difficulty: m.difficulty ?? false,
    intro: m.intro ?? '',
    hardScore: m.hardScore ?? 1,
    sounds: (m.sounds ?? []).map((n) => [n, assetUrl(`${dir}sounds/${n}.m4a`)] as [string, string]),
    scares: m.scares ?? [],
    thunder: m.thunder ?? null,
    lightning: m.lightning ?? null,
    help: m.help ?? null,
  };
}
