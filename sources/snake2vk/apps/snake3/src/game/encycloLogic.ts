import { FRUIT_MAX, FRUIT_NAME_LEARN, FRUIT_POURRIS_MAX } from './const';
import { FRUIT_NAMES } from './fruitNames';
import { fruitPoints } from './rules';

/**
 * Règles de l'Encyclopéfruit (Encyclo.as) : quelle image et quel contenu pour chaque page,
 * statistiques du sommaire, et mouvement du feuilletage. Sans affichage, donc testable.
 */

/** Nombre total de fruits de la collection : les 300 fruits puis les 22 pourris. */
export const COLLECTION = FRUIT_MAX + FRUIT_POURRIS_MAX;

export const TXT_NOM_INCONNU = ' Inconnu ';
export const TXT_NOM_EN_COURS = 'Analyse en cours...';
export const TXT_AUCUN = 'Aucun ';
export const TXT_VALEUR_INCONNUE = '? ';
export const TXT_VALEUR_SPECIALE = 'Devine ';

export type Side = 'left' | 'right';
/** Images du clip « page » : 1 gabarit gauche, 2 gabarit droit, 3 couverture, 4 sommaire, 5 papier vierge. */
export type PageImage = 1 | 2 | 3 | 4 | 5;

/** Image de la page numéro `cur` (0 = couverture, 1 = dos de couverture, 2 = sommaire, ensuite un fruit par page). */
export function pageImage(cur: number, side: Side): PageImage {
  if (cur === 0) return 3;
  if (cur === 1) return 5;
  if (cur === 2) return 4;
  return side === 'left' ? 1 : 2;
}

/** Identifiant de fruit d'une page de fruit : les pourris (ids 321..342) sautent 20 numéros. */
export function fruitIdOfPage(cur: number): number {
  const id = cur - 3;
  return id >= 300 ? id + 21 : id + 1;
}

export interface FruitPage {
  fid: number;
  /** Fruits de cette espèce ramassés. */
  total: number;
  name: string;
  count: string;
  value: string;
  folio: number;
  /** Espèce jamais ramassée : son image s'affiche en silhouette verte. */
  silhouette: boolean;
}

/** `rand1000` : tirage de 0 à 999, pour le clin d'œil « Devine » (1 chance sur 1000). */
export function fruitPage(cur: number, counts: Readonly<Record<number, number>>, rand1000: () => number): FruitPage {
  const fid = fruitIdOfPage(cur);
  const total = counts[fid] ?? 0;
  const known = total > FRUIT_NAME_LEARN - 1;
  const name = known ? (FRUIT_NAMES[cur - 3] ?? '?') : total > 0 ? TXT_NOM_EN_COURS : TXT_NOM_INCONNU;
  const seen = total > 0;
  return {
    fid,
    total,
    name,
    count: seen ? String(total) : TXT_AUCUN,
    value: seen ? String(fruitPoints(fid)) : rand1000() === 0 ? TXT_VALEUR_SPECIALE : TXT_VALEUR_INCONNUE,
    folio: cur - 3 + 1,
    silhouette: !seen,
  };
}

export interface EncycloStats {
  totalFruits: number;
  species: number;
  names: number;
  bestPoints: number;
}

export function encycloStats(counts: Readonly<Record<number, number>>): EncycloStats {
  let totalFruits = 0;
  let species = 0;
  let names = 0;
  let bestPoints = 0;
  for (const [key, n] of Object.entries(counts)) {
    if (!(n > 0)) continue;
    totalFruits += n;
    species++;
    if (n > FRUIT_NAME_LEARN - 1) names++;
    bestPoints = Math.max(bestPoints, fruitPoints(Number(key)));
  }
  return { totalFruits, species, names, bestPoints };
}

/** Texte de la page « sommaire » (la faute de « rammassé » est d'époque). */
export function summaryText(s: EncycloStats): string {
  return [
    `Vous avez rammassé ${s.totalFruits} fruits.`,
    '',
    `Vous avez ${s.species} fruits sur une collection`,
    `de ${COLLECTION} au total.`,
    '',
    'Vous avez découvert le nom',
    `de ${s.names} fruits (${Math.trunc((s.names * 100) / COLLECTION)}% découverts).`,
    '',
    'Votre plus gros fruit vous a',
    `rapporté ${s.bestPoints} points.`,
  ].join('\n');
}

const FLIP_SPEED = 1;
const FRICTION = 0.98;
/** Sous cet angle (degrés), la page tournante retombe à gauche toute seule ; au-dessus, à droite. */
const AUTOFALL_LIMIT = 20;

export interface FlipState {
  /** Page de droite posée (paire : 0, 2, 4…). */
  page: number;
  /** Angle de la page qui tourne : 90 = à plat à gauche… 0 = à plat à droite. */
  rotation: number;
  speed: number;
}

export const FLIP_START: FlipState = { page: 0, rotation: 90, speed: 0 };

/** Un pas de Encyclo.main : les touches (ou le doigt) donnent de l'élan, la page retombe seule sinon. */
export function stepFlip(s: FlipState, input: { left: boolean; right: boolean }, tmod: number): { state: FlipState; pageSound: boolean } {
  let { page, rotation, speed } = s;
  let moved = false;
  let pageSound = false;
  if (input.right) {
    if (page !== COLLECTION && Math.abs(speed) < 0.1) pageSound = true;
    speed -= FLIP_SPEED;
    moved = true;
  }
  if (input.left) {
    if (page !== 0 && Math.abs(speed) < 0.1) pageSound = true;
    speed += FLIP_SPEED;
    moved = true;
  }
  if (!moved) {
    if (rotation >= AUTOFALL_LIMIT) speed += FLIP_SPEED * 0.5;
    if (rotation < AUTOFALL_LIMIT) speed -= FLIP_SPEED * 0.5;
  }
  speed *= Math.pow(FRICTION, tmod);
  rotation += speed * tmod;

  if (speed > 0 && rotation > 90) {
    if (moved && page > 0) {
      rotation -= 90;
      page -= 2;
    } else {
      rotation = 90;
      speed = 0;
    }
  }
  if (speed < 0 && rotation < 0) {
    if (moved && page < COLLECTION) {
      rotation += 90;
      page += 2;
    } else {
      rotation = 0;
      speed = 0;
    }
  }
  return { state: { page, rotation, speed }, pageSound };
}
