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
 *   · on peut FORCER les jeux d'une période — la semaine en cours (l'admin),
 *     ou d'un jour à un autre (un lancement : « Zibal seul du samedi 12 au
 *     dimanche 20 ») ; le roulement reprend après, et ceux qui étaient forcés
 *     à la fin d'une semaine y ont eu leur tour.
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
 *     force:  { depuis, jusqua, actifs } : les jeux imposés, du jour `depuis`
 *             au jour `jusqua` compris (une semaine : son lundi, son dimanche) }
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
    force: lireForce(e.force),
  };
}
// Une force gardée : { depuis, jusqua, actifs }. L'ancienne forme, { lundi,
// actifs } (la semaine de ce lundi), se relit telle quelle.
function lireForce(f) {
  if (!f || typeof f !== 'object' || !Array.isArray(f.actifs) || !f.actifs.length) return null;
  const depuis = CLE.test(String(f.depuis || '')) ? f.depuis : (CLE.test(String(f.lundi || '')) ? f.lundi : '');
  if (!depuis) return null;
  const jusqua = CLE.test(String(f.jusqua || '')) && f.jusqua >= depuis ? f.jusqua : ajouterJours(lundiDe(depuis), 6);
  return { depuis, jusqua, actifs: f.actifs.map(String) };
}

// Le calcul d'UN jour : l'état d'après, et qui est en Challenge ce jour-là.
function calculer(jeux, etatGarde, jour, parSemaine) {
  const lundi = lundiDe(jour);
  const etat = copie(etatGarde);
  const dansLeLot = (id) => jeux.includes(id);
  const enOrdre = (ids) => jeux.filter((id) => ids.includes(id));
  const neuf = !etat.lundi;                             // aucun état gardé
  const tourne = jeux.length > parSemaine;

  // La semaine gardée est passée : ceux qui y ont eu leur tour s'en souviennent
  // (les forcés si la force courait encore le dimanche, sinon le choix du
  // roulement ; pas les bonus).
  if (!neuf && etat.lundi < lundi) {
    const dimanche = ajouterJours(etat.lundi, 6);
    const f = etat.force;
    const servis = f && f.depuis <= dimanche && dimanche <= f.jusqua ? f.actifs : etat.libre;
    for (const id of servis) etat.vus[id] = etat.lundi;
    etat.libre = []; etat.bonus = [];
  }
  if (etat.force && etat.force.jusqua < jour) etat.force = null;      // une force ne vaut que sa période
  // …et ne vaut plus rien quand aucun de ses jeux n'est encore dans le lot (un
  // jeu retiré du Challenge emporte la semaine qu'on lui avait réservée).
  if (etat.force && !etat.force.actifs.some(dansLeLot)) etat.force = null;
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

  const f = etat.force;
  const forces = f && f.depuis <= jour && jour <= f.jusqua ? enOrdre(f.actifs) : [];
  const force = tourne && forces.length > 0;
  const actifs = force ? forces : enOrdre(etat.libre.concat(etat.bonus));
  return { etat, lundi, tourne, force, actifs };
}

/**
 * La semaine du Challenge pour `jour`.
 *
 * @param {string[]} lot        les jeux invités, dans l'ordre où ils sont arrivés
 * @param {object}   etatGarde  l'état rendu par l'appel précédent (ou rien)
 * @param {string}   jour       la clé de jour de Paris
 * @param {object}   [opts]     { parSemaine = 1 }
 * @returns {{ etat, lundi, dimanche, tourne, force, programme, actifs, repos, retours }}
 *   `tourne`    : le lot est-il assez grand pour se relayer ?
 *   `force`     : les jeux du jour sont-ils imposés (admin, lancement) ?
 *   `programme` : la force gardée, en cours ou à venir — { depuis, jusqua, actifs } ;
 *   `retours`   : pour chaque jeu au repos, le JOUR où il revient en Challenge.
 */
function semaine(lot, etatGarde, jour, opts) {
  const parSemaine = Math.max(1, Math.floor(Number(opts && opts.parSemaine) || 1));
  const jeux = Array.from(new Set((lot || []).map(String)));
  const c = calculer(jeux, etatGarde, jour, parSemaine);
  const repos = jeux.filter((id) => !c.actifs.includes(id));

  // Quand revient chacun ? On déroule les jours à venir, exactement comme ils
  // se calculeront (l'état passe d'un jour au suivant) : la fin d'une force en
  // pleine semaine, un lancement programmé, le tour de chacun — tout y est.
  const retours = {};
  if (c.tourne && repos.length) {
    let etat = c.etat, j = jour;
    const horizon = 7 * (jeux.length + 3) + (c.etat.force ? Math.max(0, (enDate(c.etat.force.jusqua) - enDate(jour)) / JOUR_MS) : 0);
    for (let i = 0; i < horizon && Object.keys(retours).length < repos.length; i++) {
      j = ajouterJours(j, 1);
      const d = calculer(jeux, etat, j, parSemaine);
      etat = d.etat;
      for (const id of repos) if (!retours[id] && d.actifs.includes(id)) retours[id] = j;
    }
  }
  const f = c.etat.force;
  return {
    etat: c.etat, lundi: c.lundi, dimanche: ajouterJours(c.lundi, 6), tourne: c.tourne, force: c.force,
    programme: c.tourne && f ? { depuis: f.depuis, jusqua: f.jusqua, actifs: jeux.filter((id) => f.actifs.includes(id)) } : null,
    actifs: c.actifs, repos, retours,
  };
}

/**
 * L'état, avec des jeux FORCÉS — ou la force levée (`actifs` vide). Par défaut,
 * la semaine de `jour` (du lundi au dimanche : le choix de l'admin) ;
 * `opts.depuis` et `opts.jusqua` posent une autre période, jours compris (un
 * lancement). Le choix du roulement reste gardé dessous : lever la force y
 * revient.
 */
function forcer(etatGarde, jour, actifs, opts) {
  const etat = copie(etatGarde);
  const liste = Array.isArray(actifs) ? Array.from(new Set(actifs.map(String))) : [];
  const lundi = lundiDe(jour);
  etat.force = liste.length ? lireForce({
    depuis: (opts && opts.depuis) || lundi,
    jusqua: (opts && opts.jusqua) || ajouterJours(lundi, 6),
    actifs: liste,
  }) : null;
  return etat;
}

module.exports = { semaine, forcer, lundiDe, ajouterJours };
