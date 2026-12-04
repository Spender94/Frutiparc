// Généré par scripts/swf/export_clips.py depuis snake3.swf : ne pas modifier à la main.

/** Bonus animés sur le terrain (atlas bonus_anim) : id → [première image, images, image de reprise de la boucle]. */
export const BONUS_ANIM: Readonly<Record<number, readonly [number, number, number]>> = {
  1: [1, 21, 1],
  2: [22, 21, 1],
  3: [43, 21, 1],
  6: [64, 15, 1],
  9: [79, 15, 1],
  10: [94, 15, 1],
  11: [109, 15, 1],
  15: [124, 15, 1],
  20: [139, 15, 1],
  25: [154, 15, 1],
  26: [169, 15, 1],
  37: [184, 15, 1],
  19: [199, 7, 2],
};

/** Bombe posée (atlas bombe) : 7 images, puis boucle sur 2 à 7 (étincelles de la mèche). */
export const BOMBE_IDLE: readonly [number, number] = [7, 2];

/** Rayon du disque de l'onde (px, à l'échelle 1). */
export const ONDE_RADIUS = 27.5;

/** Images 2 à 22 du clip « bombe » : onde [échelle, couleur, opacité], feu [échelle, opacité], anneau [échelle]. */
export interface ExplosionStep {
  onde?: readonly [number, number, number];
  feu?: readonly [number, number];
  anneau?: readonly [number];
}
export const EXPLOSION: readonly ExplosionStep[] = [
  {onde: [0.1, 14088117, 1.0], feu: [0.1, 1]},
  {onde: [2.0787, 15001719, 1.0], feu: [2.4125, 1]},
  {onde: [3.6976, 15719748, 1.0], feu: [4.0643, 1]},
  {onde: [4.9568, 16306972, 1.0], feu: [5.0553, 1], anneau: [1.0]},
  {onde: [5.8562, 16763904, 1.0], feu: [5.3857, 1], anneau: [1.3557]},
  {onde: [5.8545, 16763905, 1.0], feu: [5.3805, 0.996], anneau: [1.7113]},
  {onde: [5.8491, 16698627, 1.0], feu: [5.3642, 0.984], anneau: [2.067]},
  {onde: [5.8402, 16698886, 1.0], feu: [5.3372, 0.965], anneau: [2.4227]},
  {onde: [5.8278, 16567819, 1.0], feu: [5.2993, 0.938], anneau: [2.7784]},
  {onde: [5.8117, 16502802, 1.0], feu: [5.2507, 0.902], anneau: [3.134]},
  {onde: [5.7921, 16372249, 1.0], feu: [5.1912, 0.859], anneau: [3.4897]},
  {onde: [5.7689, 16241699, 1.0], feu: [5.1207, 0.809], anneau: [3.8454]},
  {onde: [5.7422, 16045869, 1.0], feu: [4.9959, 0.719]},
  {onde: [5.7119, 15915321, 1.0], feu: [4.8715, 0.629]},
  {onde: [5.678, 15719495, 1.0], feu: [4.7469, 0.539]},
  {onde: [5.6407, 15458646, 1.0], feu: [4.6225, 0.449]},
  {onde: [5.5997, 15262822, 1.0], feu: [4.4979, 0.359]},
  {onde: [5.5551, 15001719, 1.0], feu: [4.3734, 0.27]},
  {onde: [5.507, 14740875, 1.0], feu: [4.2489, 0.18]},
  {onde: [5.4552, 14414495, 1.0], feu: [4.1244, 0.09]},
  {onde: [5.4, 14088117, 1.0], feu: [4.0, 0]},
];

/** Image du clip où Flash appelait `bombe_explose` (le serpent saute), comptée depuis la première image d'explosion. */
export const EXPLOSION_HIT = 4;
