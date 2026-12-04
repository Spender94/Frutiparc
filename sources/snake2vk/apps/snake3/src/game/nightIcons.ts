import { CanvasSource, ImageSource, Texture } from 'pixi.js';
import { assetUrl } from './assetUrl';

/**
 * Icônes du bonus de nuit (ajout Frutiback, sans graphisme d'origine) : l'os phosphorescent, en
 * bitmap. Sur le terrain, il est composé en Canvas 2D à 2× avec son auréole ; sa case d'inventaire
 * est une image toute prête.
 */
const RES = 2;

let boneImage: HTMLImageElement | null = null;
/** Case d'inventaire de l'os : losange d'origine (snake3.fla) et os, en ×4. */
let boneSlot: Texture | null = null;

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = assetUrl(url);
  await img.decode();
  return img;
}

/** Charge les dessins du bonus de nuit (à appeler au démarrage). */
export async function loadNightIcons(base: string): Promise<void> {
  boneImage = await loadImage(`${base}assets/bonus/os.png`);
  const slot = await loadImage(`${base}assets/bonus/os_slot.png`);
  boneSlot = new Texture({ source: new ImageSource({ resource: slot, resolution: 4 }) });
}

/** Os posé sur le terrain (64×64, dessin centré), auréolé de cyan. */
export function boneFieldIcon(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64 * RES;
  const ctx = c.getContext('2d')!;
  ctx.scale(RES, RES);
  ctx.translate(32, 32);
  if (boneImage) {
    const w = 32;
    const h = (w * boneImage.height) / boneImage.width;
    ctx.shadowColor = 'rgba(60, 240, 255, 0.6)';
    ctx.shadowBlur = 5;
    ctx.drawImage(boneImage, -w / 2, -h / 2, w, h);
    ctx.shadowBlur = 0;
    ctx.drawImage(boneImage, -w / 2, -h / 2, w, h);
  }
  return new Texture({ source: new CanvasSource({ resource: c, resolution: RES }) });
}

/** Case du bandeau (55×51), sur le losange vert des cases d'origine. */
export function boneSlotIcon(): Texture {
  return boneSlot ?? Texture.EMPTY;
}

/** Boîte du dessin sur le terrain, relative au centre (pour les collisions). */
export const NIGHT_ICON_BOX = { x: -20, y: -20, w: 40, h: 40 };
