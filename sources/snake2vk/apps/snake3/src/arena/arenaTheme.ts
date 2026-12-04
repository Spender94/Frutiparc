import { Assets, type Texture } from 'pixi.js';
import type { GameEvent } from '../game/events';
import { assetUrl } from '../game/assetUrl';

/**
 * Habillage du sol de l'arène (ajout Frutiback), propre au mode : public/assets/arena/ pour le
 * jeu normal, public/assets/events/<id>/arena/ pendant un événement. Voir docs/arena-assets.md.
 */
interface ArenaManifest {
  /** Couleur du sol, utilisée seule tant qu'il n'y a pas de texture. */
  color: string;
  /** Texture de sol raccordable sur ses 4 bords, répétée sur toute l'arène. */
  ground?: string;
  /** Images de décor semées sur le sol. */
  decor?: string[];
  /** Décors par million de px² (2 par défaut : environ 70 sur l'arène de 6000 × 6000). */
  decorDensity?: number;
  /** Image de l'entrée « Arène » du menu principal, dessinée à 3× (voir docs/arena-assets.md). */
  menu?: string;
}

export interface ArenaTheme {
  color: number;
  ground: Texture | null;
  decor: Texture[];
  decorDensity: number;
}

/** Sol uni du terrain d'origine, si le thème est introuvable. */
const FALLBACK: ArenaTheme = { color: 0xd6f7b5, ground: null, decor: [], decorDensity: 0 };

/** Une image manquante ne doit pas empêcher de jouer : elle est simplement ignorée. */
async function texture(src: string): Promise<Texture | null> {
  return Assets.load<Texture>(assetUrl(src)).catch(() => null);
}

function themeDir(base: string, event: GameEvent | null): string {
  return event ? `${base}assets/events/${event.id}/arena/` : `${base}assets/arena/`;
}

async function manifest(dir: string): Promise<ArenaManifest | null> {
  return (await fetch(assetUrl(`${dir}arena.json`))
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)) as ArenaManifest | null;
}

/**
 * Image de l'entrée du menu : celle de l'événement s'il en déclare une, sinon celle du jeu normal,
 * sinon `null` (le menu garde son visuel provisoire).
 */
export async function loadArenaMenuImage(base: string, event: GameEvent | null): Promise<Texture | null> {
  for (const dir of event ? [themeDir(base, event), themeDir(base, null)] : [themeDir(base, null)]) {
    const m = await manifest(dir);
    if (m?.menu) return texture(dir + m.menu);
  }
  return null;
}

export async function loadArenaTheme(base: string, event: GameEvent | null): Promise<ArenaTheme> {
  const dir = themeDir(base, event);
  const m = await manifest(dir);
  if (!m) return FALLBACK;
  const [ground, ...decor] = await Promise.all([
    m.ground ? texture(dir + m.ground) : Promise.resolve(null),
    ...(m.decor ?? []).map((d) => texture(dir + d)),
  ]);
  return {
    color: parseInt(m.color.slice(1), 16),
    ground: ground ?? null,
    decor: decor.filter((t): t is Texture => t !== null),
    decorDensity: m.decorDensity ?? 2,
  };
}
