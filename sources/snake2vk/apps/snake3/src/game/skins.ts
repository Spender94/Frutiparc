import { Assets, type Texture } from 'pixi.js';
import { assetUrl } from './assetUrl';

/**
 * Skins du serpent (ajout Frutiback). Chaque skin vit dans public/assets/skins/<id>/,
 * avec un manifeste skin.json produit par scripts/import_skin.py.
 */
interface SkinManifest {
  id: string;
  name: string;
  /** Sur-échantillonnage des images par rapport à leur taille en jeu. */
  res: number;
  head: { file: string; anchor: [number, number] };
  headEat: { file: string; anchor: [number, number] };
  /** Bande raccordable ; aspect = largeur / hauteur d'une période du motif. */
  body: { file: string; aspect: number };
  /** Bout de queue : `tube` = épaisseur du tube dans l'image, `overlap` = part posée sur le corps. */
  tail: { file: string; tube: number; height: number; overlap: number } | null;
  particles: string[];
  /** Sans images de particules : couleur des particules d'origine. */
  particleColor?: string;
  /** Couleur de la lanterne en mode nuit. */
  light: string;
  /** Opacité du serpent (skin translucide). */
  alpha?: number;
}

export interface Skin {
  id: string;
  name: string;
  res: number;
  head: Texture;
  headEat: Texture;
  headAnchor: [number, number];
  body: Texture;
  bodyAspect: number;
  /** Embout de queue (optionnel) ; sans embout, le corps se termine en pointe. */
  tail: Texture | null;
  tailTube: number;
  tailOverlap: number;
  particles: Texture[];
  /** Teinte des particules d'origine quand le skin n'en fournit pas. */
  particleColor: number | null;
  light: number;
  alpha: number;
}

export const SKIN_IDS = ['halloween', 'squelette', 'fantome'] as const;

export async function loadSkin(base: string, id: string): Promise<Skin | null> {
  if (!(SKIN_IDS as readonly string[]).includes(id)) return null;
  const dir = `${base}assets/skins/${id}/`;
  const m = (await (await fetch(assetUrl(`${dir}skin.json`))).json()) as SkinManifest;
  const load = (f: string) => Assets.load<Texture>({ src: assetUrl(dir + f), data: { autoGenerateMipmaps: true } });
  const [head, headEat, body, ...particles] = await Promise.all([
    load(m.head.file),
    load(m.headEat.file),
    load(m.body.file),
    ...m.particles.map(load),
  ]);
  const tail = m.tail ? await load(m.tail.file) : null;
  // Le motif du corps se répète le long du serpent.
  body!.source.style.addressMode = 'repeat';
  return {
    id: m.id,
    name: m.name,
    res: m.res,
    head: head!,
    headEat: headEat!,
    headAnchor: m.head.anchor,
    body: body!,
    bodyAspect: m.body.aspect,
    tail,
    tailTube: m.tail?.tube ?? 1,
    tailOverlap: m.tail?.overlap ?? 0,
    particles: particles as Texture[],
    particleColor: m.particleColor ? parseInt(m.particleColor.slice(1), 16) : null,
    light: parseInt(m.light.slice(1), 16),
    alpha: m.alpha ?? 1,
  };
}
