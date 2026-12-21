'use strict';
/*
 * LA PÉPINIÈRE — les bugs, améliorations et idées que les frutiz
 * déposent, et sur lesquels ils votent (« Pertinent » / « Pas pertinent »).
 * Ici, les RÈGLES seules : ni base, ni réseau. Les routes sont dans server.js
 * (/api/pepins*), les requêtes dans db.js, la page dans public/pepins/.
 */

// LES PRIMES SONT ÉTEINTES pour l'instant : personne ne gagne de kikooz, et la
// page n'en parle pas. PEPINS_PRIMES=1 dans l'environnement les rallume (un
// pépin déjà réalisé entre-temps ne sera pas payé après coup).
const PRIMES_ACTIVES = process.env.PEPINS_PRIMES === '1';

// Ce que gagne l'AUTEUR quand son pépin est réalisé (les votants ne gagnent
// rien : payer un vote, c'est ne plus savoir s'il est sincère).
const PRIMES = Object.freeze({ bug: 10, amelioration: 15, idee: 20 });
const PRIME_MAX = 100;
const TYPES = Object.keys(PRIMES);

// Dépôts par joueur et par semaine (le lundi, heure de Paris). Le staff n'a
// pas de limite, et pas de prime.
const LIMITE_SEMAINE = 3;

// Un pépin est MÛR (il passe dans « À traiter ») à partir de là.
const MUR = Object.freeze({ votes: 15, part: 0.7 });

// nouveau → vu → encours → fait, ou refuse. `double` renvoie vers l'original,
// `retire` le cache à tous sauf aux gardiens.
const ETATS = ['nouveau', 'vu', 'encours', 'fait', 'refuse', 'double', 'retire'];
const OUVERTS = ['nouveau', 'vu', 'encours'];
const ouvert = (p) => OUVERTS.includes(p.etat);

// Ce que le pépin concerne. Les noms des jeux ne se traduisent pas.
const JEUX = {
  bkiwi: 'Burning Kiwi', corridor: 'Corridor', bandas: 'Frutibandas', snake3: 'Frutisnake', grapiz: 'Grapiz',
  jamajama: 'JamaJama', kaluga: 'Kaluga', minifever: 'Mini-Fever', minipixiz: 'Mini-Pixiz', miniwave: 'Mini-Wave',
  mb2: 'Motion Ball 2', swapou: 'Swapou', utopiz: 'Utopiz', zibal: 'Zibal',
};
const SUJETS = ['bureau', 'salons', 'forum', 'boutique', 'fiche', 'mobile', 'autre'].concat(Object.keys(JEUX));

const TITRE = { min: 5, max: 80 };
const TEXTE_MAX = 1000;
const REPONSE_MAX = 300;
// Un commentaire : un par frutiz et par pépin, 255 caractères au plus.
const AVIS_MAX = 255;

const ligne = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

// Un dépôt, remis au propre : { ok, type, sujet, titre, texte } ou { ok: false, code }.
function valider(b) {
  const type = String((b && b.type) || '');
  const sujet = String((b && b.sujet) || '');
  const titre = ligne(b && b.titre);
  const texte = String((b && b.texte) == null ? '' : b.texte).replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!TYPES.includes(type)) return { ok: false, code: 'type' };
  if (!SUJETS.includes(sujet)) return { ok: false, code: 'sujet' };
  if (titre.length < TITRE.min) return { ok: false, code: 'titreCourt' };
  if (titre.length > TITRE.max) return { ok: false, code: 'titreLong' };
  if (texte.length > TEXTE_MAX) return { ok: false, code: 'texteLong' };
  return { ok: true, type, sujet, titre, texte };
}

// Un commentaire remis au propre (les retours à la ligne gardés, mais pas
// plus d'un blanc de suite) : { ok, texte } ou { ok: false, code }.
function validerAvis(v) {
  const texte = String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
  if (!texte) return { ok: false, code: 'avisVide' };
  if ([...texte].length > AVIS_MAX) return { ok: false, code: 'avisLong' };
  return { ok: true, texte };
}

function mur(p) {
  const pour = Number(p.pour) || 0, total = pour + (Number(p.contre) || 0);
  return ouvert(p) && total >= MUR.votes && pour / total >= MUR.part;
}

// La prime d'un pépin : celle réglée par le gardien, sinon celle du type ;
// rien pour le staff.
function primeDe(p) {
  if (!PRIMES_ACTIVES || p.staff) return 0;
  return p.prime == null ? (PRIMES[p.type] || 0) : Number(p.prime) || 0;
}
// Une prime saisie : un entier de 0 à PRIME_MAX, ou null si elle ne vaut rien.
function lirePrime(v) {
  const n = Number(v);
  return v !== '' && v !== null && Number.isInteger(n) && n >= 0 && n <= PRIME_MAX ? n : null;
}

module.exports = {
  PRIMES_ACTIVES, PRIMES, PRIME_MAX, TYPES, LIMITE_SEMAINE, MUR, ETATS, OUVERTS, JEUX, SUJETS, TITRE, TEXTE_MAX, REPONSE_MAX, AVIS_MAX,
  ligne, valider, validerAvis, ouvert, mur, primeDe, lirePrime,
};
