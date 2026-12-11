'use strict';
/*
 * LE ROULEMENT HEBDOMADAIRE DU CHALLENGE — les jeux « invités ».
 *
 * Le Challenge du jour a ses jeux d'époque (Frutisnake, Swapou, Kaluga…), qui
 * y sont tous les jours. Les jeux venus d'ailleurs — Mini-Fever, jamais sorti ;
 * Zibal, de Frutiparc 1 ; demain Corridor, Utopiz — forment un LOT À PART : s'ils
 * s'ajoutaient tous, le Challenge compterait trop de tableaux, trop de
 * médailles chaque nuit, et les joueurs se disperseraient. Ils se relaient
 * donc : chaque semaine, du lundi au dimanche (heure de Paris), `parSemaine`
 * jeux du lot sont EN CHALLENGE ; les autres sont AU REPOS — toujours jouables,
 * mais sans tableau du jour ni médailles — et reviennent à leur tour.
 *
 * LA RÈGLE, en cinq lignes :
 *
 *   · le tour va à celui qui n'a pas été en Challenge depuis le plus
 *     longtemps (à égalité : le plus récent du lot d'abord) ;
 *   · un jeu qui ENTRE dans le lot est en Challenge dès son arrivée, EN PLUS du
 *     jeu de la semaine, et il est le premier servi le lundi suivant : sa
 *     sortie dure donc la fin de sa semaine d'arrivée et toute la suivante ;
 *   · la toute première semaine (pas d'état gardé) est une semaine
 *     d'INSTALLATION : tout le lot est en Challenge, le roulement commence le
 *     lundi suivant — on ne retire pas un jeu du Challenge en pleine semaine ;
 *   · un lot qui ne dépasse pas `parSemaine` ne tourne pas : tout le monde est
 *     en Challenge (un seul invité : rien ne change) ;
 *   · l'admin peut FORCER les jeux d'une semaine ; le roulement reprend après,
 *     et ceux qu'il a forcés ont eu leur tour.
 *
 * Ce module ne fait que le calcul. Il ne lit ni l'horloge ni la base : on lui
 * donne le lot, l'état gardé d'un appel à l'autre et le jour (la clé de jour
 * de Paris, « 2026-12-14 ») ; il rend la semaine, et l'état à garder. Le même
 * état redonne toujours la même semaine : un redémarrage ne change pas le jeu
 * en cours.
 *
 * L'ÉTAT :
 *   { lundi:  le lundi de la semaine calculée,
 *     libre:  le choix du roulement pour cette semaine (hors force),
 *     bonus:  les jeux en plus cette semaine (arrivées, installation),
 *     vus:    { <jeu>: le dernier lundi, AVANT cette semaine, où il a eu son tour },
 *     connus: les jeux du lot déjà rencontrés (pour reconnaître une arrivée),
 *     force:  { lundi, actifs } posé par l'admin, pour cette semaine-là seulement }
 */

const JOUR_MS = 86400000;
const CLE = /^\d{4}-\d{2}-\d{2}$/;

// Une clé de jour est un jour CIVIL : on calcule en UTC, sans fuseau.
function enDate(jour) {
  if (!CLE.test(String(jour || ''))) throw new Error('jour invalide : ' + jour);
  const [a, m, j] = jour.split('-').map(Number);
  return Date.UTC(a, m - 1, j);
}
function enCle(ms) { return new Date(ms).toISOString().slice(0, 10); }
function ajouterJours(jour, n) { return enCle(enDate(jour) + n * JOUR_MS); }
/** Le lundi de la semaine d'un jour (lui-même si c'est un lundi). */
function lundiDe(jour) {
  const d = enDate(jour);
  const rang = (new Date(d).getUTCDay() + 6) % 7;      // lundi = 0 … dimanche = 6
  return enCle(d - rang * JOUR_MS);
}

// Le choix du roulement : `n` jeux du lot, le moins récemment servi d'abord ;
// à égalité (jamais servis, ou servis la même semaine), le plus récent du lot.
// Rendu dans l'ordre du lot.
function choisir(lot, vus, n) {
  return lot
    .map((id, rang) => ({ id, rang, vu: vus[id] || '' }))
    .sort((a, b) => (a.vu < b.vu ? -1 : a.vu > b.vu ? 1 : b.rang - a.rang))
    .slice(0, n)
    .sort((a, b) => a.rang - b.rang)
    .map((x) => x.id);
}

function copie(etat) {
  const e = etat && typeof etat === 'object' ? etat : {};
  const liste = (x) => (Array.isArray(x) ? x.map(String) : []);
  return {
    lundi: CLE.test(String(e.lundi || '')) ? e.lundi : '',
    libre: liste(e.libre),
    bonus: liste(e.bonus),
    vus: Object.assign({}, e.vus && typeof e.vus === 'object' ? e.vus : {}),
    connus: liste(e.connus),
    force: e.force && CLE.test(String(e.force.lundi || '')) && Array.isArray(e.force.actifs)
      ? { lundi: e.force.lundi, actifs: liste(e.force.actifs) } : null,
  };
}

/**
 * La semaine du Challenge pour `jour`.
 *
 * @param {string[]} lot        les jeux invités, dans l'ordre où ils sont arrivés
 * @param {object}   etatGarde  l'état rendu par l'appel précédent (ou rien)
 * @param {string}   jour       la clé de jour de Paris
 * @param {object}   [opts]     { parSemaine = 1 }
 * @returns {{ etat, lundi, dimanche, tourne, force, actifs, repos, retours }}
 *   `tourne`  : le lot est-il assez grand pour se relayer ?
 *   `force`   : la semaine est-elle celle que l'admin a choisie ?
 *   `retours` : pour chaque jeu au repos, le lundi où son tour revient.
 */
function semaine(lot, etatGarde, jour, opts) {
  const parSemaine = Math.max(1, Math.floor(Number(opts && opts.parSemaine) || 1));
  const jeux = Array.from(new Set((lot || []).map(String)));
  const lundi = lundiDe(jour);
  const etat = copie(etatGarde);
  const dansLeLot = (id) => jeux.includes(id);
  const enOrdre = (ids) => jeux.filter((id) => ids.includes(id));
  const neuf = !etat.lundi;                             // aucun état gardé
  const tourne = jeux.length > parSemaine;

  // La semaine gardée est passée : ceux qui y ont eu leur tour s'en souviennent
  // (les forcés s'il y a eu force, sinon le choix du roulement ; pas les bonus).
  if (!neuf && etat.lundi < lundi) {
    const servis = etat.force && etat.force.lundi === etat.lundi ? etat.force.actifs : etat.libre;
    for (const id of servis) etat.vus[id] = etat.lundi;
    etat.libre = []; etat.bonus = [];
  }
  if (etat.force && etat.force.lundi < lundi) etat.force = null;      // une force ne vaut que sa semaine
  for (const id of Object.keys(etat.vus)) if (!dansLeLot(id)) delete etat.vus[id];

  // Les arrivées : des jeux du lot que l'état n'a jamais rencontrés.
  const arrivees = neuf ? [] : jeux.filter((id) => !etat.connus.includes(id));
  etat.connus = jeux.slice();

  if (!tourne) {
    // Pas plus de jeux que de places : tout le monde joue, et chacun a son tour
    // compté — le premier roulement saura qui a déjà été servi.
    etat.libre = jeux.slice(); etat.bonus = [];
  } else if (neuf) {
    // L'installation : tout le lot, sans compter de tour à personne.
    etat.libre = []; etat.bonus = jeux.slice();
  } else if (etat.lundi === lundi) {
    // La semaine est déjà faite. On n'y touche que pour retirer un jeu sorti du
    // lot et pour accueillir une arrivée — en plus, sans lui compter de tour.
    const installation = !etat.libre.length && etat.bonus.length > 0;
    etat.libre = etat.libre.filter(dansLeLot);
    etat.bonus = enOrdre(etat.bonus.filter(dansLeLot).concat(arrivees));
    if (!etat.libre.length && !installation) etat.libre = choisir(jeux.filter((id) => !arrivees.includes(id)), etat.vus, parSemaine);
  } else {
    // Une semaine neuve : le tour du roulement. Un jeu arrivé ce lundi-là n'a
    // jamais été servi : c'est lui que le roulement choisit.
    etat.libre = choisir(jeux, etat.vus, parSemaine);
    etat.bonus = [];
  }
  etat.lundi = lundi;

  const forces = etat.force && etat.force.lundi === lundi ? enOrdre(etat.force.actifs) : [];
  const force = tourne && forces.length > 0;
  const actifs = force ? forces : enOrdre(etat.libre.concat(etat.bonus));

  // Quand revient chacun ? On déroule le roulement des semaines à venir.
  const retours = {};
  if (tourne) {
    const vus = Object.assign({}, etat.vus);
    for (const id of (force ? forces : etat.libre)) vus[id] = lundi;
    let l = lundi;
    for (let i = 0; i <= jeux.length; i++) {
      l = ajouterJours(l, 7);
      for (const id of choisir(jeux, vus, parSemaine)) {
        vus[id] = l;
        if (!actifs.includes(id) && !retours[id]) retours[id] = l;
      }
    }
  }
  return {
    etat, lundi, dimanche: ajouterJours(lundi, 6), tourne, force,
    actifs, repos: jeux.filter((id) => !actifs.includes(id)), retours,
  };
}

/**
 * L'état, avec les jeux d'une semaine FORCÉS par l'admin — ou la force levée
 * (`actifs` vide). Le choix du roulement pour cette semaine reste gardé dessous :
 * lever la force y revient.
 */
function forcer(etatGarde, jour, actifs) {
  const etat = copie(etatGarde);
  const liste = Array.isArray(actifs) ? Array.from(new Set(actifs.map(String))) : [];
  etat.force = liste.length ? { lundi: lundiDe(jour), actifs: liste } : null;
  return etat;
}

module.exports = { semaine, forcer, lundiDe, ajouterJours };
