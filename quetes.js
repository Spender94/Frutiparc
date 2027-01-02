'use strict';
/*
 * LES QUÊTES DE GROMELIN — le module pur.
 *
 * Chaque lundi à minuit (heure de Paris), Gromelin tire cinq quêtes dans un
 * catalogue : deux faciles, deux moyennes, une difficile. Les mêmes pour tout
 * le monde — on peut en parler entre Frutiz. Une quête faite rapporte des
 * kikooz selon sa difficulté (5, 10, 20 par défaut), versés sur-le-champ. Une
 * quête non finie le dimanche à minuit est perdue.
 *
 * Pas de base, pas d'horloge, pas d'utilisateurs ici : on décrit le catalogue,
 * on tire une semaine, on fait avancer une quête à partir d'un ÉVÉNEMENT, et
 * on dit où elle en est. server.js écoute le parc, range l'avancement en base
 * et paie.
 *
 * LES ÉVÉNEMENTS que le serveur pousse ici, tels qu'il les voit :
 *   { type: 'score',  rk, v, challenge }  un score classé (persistScore) ;
 *                                         `challenge` : un classement du jour
 *   { type: 'partie', jeu }               une partie classée (noterPartie)
 *   { type: 'action', action }            pari, chatMsg, forumPost, forumTopic,
 *                                         kiloute (la Question à 60 kikooz),
 *                                         quiz (un quiz de MikeHorny), medaille
 *   { type: 'mode',   jeu, mode, v, record }  un résultat de mode de jeu hors
 *                                         classement, déclaré par le jeu light
 *                                         (les épreuves de Kaluga)
 *
 * LES TYPES DE QUÊTE et ce qu'ils retiennent de la semaine (`etat`) :
 *   score   { rk, seuil, inverse }   m : le meilleur score de la semaine
 *   jours   { n }                    j : les jours joués au Challenge
 *   parties { jeu, n }               c : le nombre de parties
 *   action  { action, n }            c : le nombre d'actions
 *   mode    { jeu, mode, seuil }     m : le meilleur résultat de la semaine
 *   mode    { jeu, mode, n }         c : le nombre de résultats
 *   record  { jeu, mode }            c : 1 dès que le record est battu
 */

/*
 * LES LANGUES. Le module écrit ses textes (titres, lignes de détail, unités,
 * noms des niveaux et des paliers) dans la langue qu'on lui donne — le français
 * par défaut, tel qu'il est écrit ici ; l'anglais vient de
 * i18n-serveur/en/quetes.js, que server.js charge au démarrage dans le même
 * module public/js/i18n.js. Une définition de quête ne range PAS ses textes
 * rendus : ses paramètres suffisent (`rendu` dit quelle ligne de détail), et
 * l'on rend à chaque lecture, dans la langue du lecteur.
 */
const FPI18n = require('./public/js/i18n.js');
const enFrancais = (lang) => !lang || lang === 'fr';
const tr = (lang, cle, fr, p) => FPI18n.traduire(lang || 'fr', cle, fr, p);

const NIVEAUX = ['facile', 'moyenne', 'difficile'];
const NIVEAU_NOM = { facile: 'Facile', moyenne: 'Moyenne', difficile: 'Difficile' };
// Les paliers du parc (v2) : la part des meilleurs du jour du parc qui les
// atteint — Bronze, la moitié ; Légende, le centième.
const PALIERS = ['bronze', 'argent', 'or', 'platine', 'legende'];
const PALIER_NOM = { bronze: 'Bronze', argent: 'Argent', or: 'Or', platine: 'Platine', legende: 'Légende' };
const PALIER_PART = { bronze: 0.5, argent: 0.3, or: 0.15, platine: 0.05, legende: 0.01 };
// Une découverte se cale un peu sous le Bronze : six sur dix l'atteignent.
// (Le repère reste calculé ; la quête, elle, demande des parties.)
const DECOUVERTE_PART = 0.6;
const DECOUVERTE_PARTIES = 3;
const nombreEnLettres = (n, lang) => (enFrancais(lang)
  ? (['zéro', 'une', 'deux', 'trois', 'quatre', 'cinq'][n] || String(n))
  : tr(lang, 'quetes.lettres.' + n, String(n)));
// Le nom d'un niveau, d'un palier, d'une étiquette, dans une langue.
const nomNiveau = (niveau, lang) => (NIVEAU_NOM[niveau] ? tr(lang, 'quetes.niveau.' + niveau, NIVEAU_NOM[niveau]) : undefined);
const nomPalier = (palier, lang) => (PALIER_NOM[palier] ? tr(lang, 'quetes.palier.' + palier, PALIER_NOM[palier]) : undefined);

const REGLAGES_DEFAUT = Object.freeze({
  // 'ferme' : personne · 'testeurs' : les pseudos listés · 'tous' : tout le parc
  ouverture: 'ferme',
  testeurs: [],
  gains: { facile: 5, moyenne: 10, difficile: 20 },
  composition: { facile: 2, moyenne: 2, difficile: 1 },
  // Les retouches de l'admin, quête par quête : { id: { actif, niveau, seuil, n } }
  catalogue: {},
  // Quelles quêtes : 'individuelles' (taillées sur les scores de chacun, voir
  // proposerPerso), 'collectives' (le tirage commun du lundi), ou 'deux'.
  mode: 'individuelles',
  // Ce qu'on lit des scores de chacun : les N jours avant le lundi, et le
  // minimum de jours joués pour qu'un jeu compte.
  individuelles: { fenetre: 28, minJours: 3 },
  // Le contrat à signer (une proposition parmi trois), en plus — en réserve.
  contrat: { actif: false },
  // LE MODÈLE DES PALIERS (v2), pour les semaines à partir de `depuis` :
  // les cibles se calent sur des paliers communs à tout le parc, et la paie
  // suit le palier. Chacun reçoit des quêtes jusqu'à `budget` kikooz
  // possibles (au moins 3, au plus `maxQuetes`).
  paliers: {
    depuis: '2026-10-12',
    gains: { bronze: 5, argent: 8, or: 12, platine: 18, legende: 25 },
    budget: 50,
    maxQuetes: 7,
    decouverte: true,     // une quête dans un jeu pas joué depuis la fenêtre
    premiersPas: true,    // forum, Prunostic, trois jeux : une fois dans sa vie
    echange: true,        // changer une quête, une fois par semaine
    bonusXp: 25000,       // toutes les quêtes de la semaine faites
    // Les quêtes hors scores : la vie du parc (forum, salons, Prunostics…)
    // et les exploits (podium, Question à 60 kikooz, records de Kaluga).
    activites: 2,
    exploits: 1,
    // LES NIVEAUX DES QUÊTES, en part du parc : une facile vise le score
    // habituel qu'atteignent 55 % des joueurs, une moyenne 25 %, une difficile
    // 12,5 % (le milieu des fourchettes 50–60, 20–30 et 10–15 % demandées).
    parts: { facile: 0.55, moyenne: 0.25, difficile: 0.125 },
    // Le pas personnel, pour qui fait DÉJÀ mieux, d'habitude, que la cible du
    // parc : la quête vise alors son score habituel (facile), ×1,25 (moyenne),
    // ×1,5 (difficile) — les temps : ÷1,1 et ÷1,2 —, jamais au-delà du plafond
    // de la mesure (voir plafondDe).
    pas: { moyenne: 1.25, difficile: 1.5, moyenneTemps: 1.1, difficileTemps: 1.2 },
    // retouches de l'admin : { mesure: { bronze, …, legende, facile, moyenne, difficile } }
    seuils: {},
  },
  // LES MISES À PRIX : battre un record absolu du parc (le livre des records du
  // Club) sur un classement du Challenge. Une prime par classement et par
  // semaine, et seulement en détrônant quelqu'un d'autre.
  //
  // LA PRIME GROSSIT AVEC L'ÂGE DU RECORD. Tous les records ne se valent pas :
  // certains sont à portée de main, d'autres tiennent depuis des mois. Un
  // record neuf est mis à prix `gain` ; chaque semaine qu'il tient ajoute `pas`
  // kikooz, jusqu'au `plafond`. Un record battu (et payé) repart de `relance`,
  // et regrossit de `pas` par semaine. Ainsi le record facile, repris toutes
  // les semaines, ne rapporte plus grand-chose, et le record imprenable
  // finit par valoir une fortune.
  primes: { actif: true, gain: 500, relance: 100, pas: 50, plafond: 5000, classements: null },   // classements null : tous ceux des quêtes
  // LE DÉFI AU DOIGT (definitionDoigt) : chaque semaine, un circuit de Burning
  // Kiwi à boucler au doigt à moins de `ecart` secondes du record absolu du
  // parc, payé au `palier`.
  doigt: { actif: true, ecart: 15, palier: 'or' },
});

// La valeur d'une mise à prix : la base (gain d'un record neuf, ou relance
// après un record payé) plus le pas par semaine entière que le record tient,
// bornée au plafond. `depuis` et `lundi` sont des jours 'AAAA-MM-JJ'.
function primeValeur(reglagesPrimes, base, depuis, lundi) {
  const R = reglagesPrimes || {};
  let b = Number(base);
  if (!Number.isFinite(b)) b = Number(R.gain) || 0;
  let semaines = 0;
  if (depuis && lundi) {
    const d0 = Date.parse(lundiDe(String(depuis)) + 'T00:00:00Z'), d1 = Date.parse(String(lundi) + 'T00:00:00Z');
    if (Number.isFinite(d0) && Number.isFinite(d1)) semaines = Math.max(0, Math.floor((d1 - d0) / (7 * 86400000)));
  }
  const v = b + (Number(R.pas) || 0) * semaines;
  const plafond = Number(R.plafond);
  return Math.max(0, Math.round(plafond > 0 ? Math.min(plafond, v) : v));
}

// L'étiquette de couleur posée devant le titre.
const ETIQUETTES = {
  swapou2:    { nom: 'Swapou',      couleur: '#E2862A' },
  snake3:     { nom: 'Frutisnake',  couleur: '#4F9A2A' },
  kaluga:     { nom: 'Kaluga',      couleur: '#3E8FC4' },
  bkiwi:      { nom: 'Burning Kiwi', couleur: '#8C6BB8' },
  mb2:        { nom: 'MotionBall',  couleur: '#2E9E9A' },
  minifever:  { nom: 'Mini-Fever',  couleur: '#D9534F' },
  jamajama:   { nom: 'JamaJama',    couleur: '#C77B1E' },
  minipixiz:  { nom: 'Mini-Pixiz',   couleur: '#B04CB7' },
  miniwave:   { nom: 'Mini-Wave',    couleur: '#3C7DD9' },
  grapiz:     { nom: 'Grapiz',      couleur: '#7A9E1C' },
  bandas:     { nom: 'Frutibandas', couleur: '#C0392B' },
  challenge:  { nom: 'Challenge',   couleur: '#5E9E1C' },
  prunostics: { nom: 'Prunostics',  couleur: '#7E5AA8' },
  forum:      { nom: 'Forum',       couleur: '#D9822B' },
  salons:     { nom: 'Salons',      couleur: '#3E8FC4' },
  kiloute:    { nom: 'MikeHorny',   couleur: '#B04CB7' },
};
// L'étiquette dans une langue : les noms des jeux restent, « Salons » se traduit.
function etiquette(cle, lang) {
  const e = ETIQUETTES[cle];
  if (!e || enFrancais(lang)) return e || null;
  return Object.assign({}, e, { nom: tr(lang, 'quetes.etiquette.' + cle, e.nom) });
}

// Les épreuves de Kaluga, dans l'ordre de leur `trialId` (fruticard.js,
// KALUGA_EPREUVES) — le mode déclaré est `epreuve<trialId>`.
const KALUGA_EPREUVES = ['lancer de vers', 'dexteripomme', "lancer d'écureuil",
  'planter de vers', 'lancer de fourmi', 'plantapomme', 'course de grenouille'];
const KALUGA_NIVEAUX = ['facile', 'standard', 'difficile', 'infernal'];
const KALUGA_DEFIS = ['facile', 'moyen', 'difficile'];
const MB2_COURSES = ['jaune', 'verte', 'rouge', 'orange', 'bleue', 'métal', 'violette'];
const MB2_DONJONS = ['de l’eau', 'du feu', 'de l’air', 'de la terre', 'de la Tourneboule'];
const BKIWI_CIRCUITS = ['Green Hill', 'Banana Derby', 'Terre Grise', 'Solstice', 'Jupiter IV', 'Mistral Kiwi', 'Sirocco'];
const MINIFEVER_PALIERS = ['facile', 'normal', 'difficile', 'infernal'];
// Les épreuves à remporter pour finir chaque palier (public/minifever/engine.js,
// PALIERS[].lvl) : la partie s'arrête là, on ne peut pas en remporter plus.
const MINIFEVER_OBJECTIFS = [40, 80, 100, 100];
// Les niveaux du Challenge MiniWave (public/miniwave/challenge.js, NIVEAUX_PAR_JOUR).
const MINIWAVE_NIVEAUX = 40;
const JAMAJAMA_AUTEUR = [41, 95, 51, 188, 5, 5, 62];

/*
 * LES MESURES — ce que le parc sait mesurer d'une partie, et rien d'autre :
 * un résultat (points, temps, distance, salles…), jamais un volume.
 *
 * Deux sources :
 *   · `rk` : un score CLASSÉ, que le serveur a reçu et rangé (persistScore).
 *     Le plus sûr. `data` filtre ou `valeur(v, data)` transforme ce qui arrive ;
 *   · `mode` : un résultat de mode HORS classement, déclaré par le jeu light
 *     (POST /api/quetes/mode). Le navigateur le calcule : à récompenser
 *     modestement. `max` en est la borne de vraisemblance.
 *
 * `unite` : points, temps (en `base` : ms ou cs), cm, %, salles, épreuves,
 * victoires, coups, niveau, boss (oui/non). `inverse` : plus petit = meilleur.
 * `plafond` : le MAXIMUM THÉORIQUE d'une partie, quand le jeu en a un (cent
 * épreuves en arcade difficile de Mini-Fever, 100 % des salles, le quarantième
 * niveau de MiniWave, un boss vaincu) : aucune cible ne le dépasse. Sans lui,
 * c'est le record du parc qui borne (voir plafondDe). À ne pas confondre avec
 * `max`, la borne de vraisemblance d'une déclaration.
 * `titre` : la quête, `{seuil}` y est posé. `reperes` : les chiffres que le
 * JEU LUI-MÊME donne (objectifs de niveau, temps de l'ordinateur) — de quoi
 * régler un seuil sans statistiques. `carte(fiche)` : où lire le record du
 * joueur sur sa fruticard (slot 0), pour le calibrage de l'admin.
 */
const MESURES = {};
function mesure(cle, m) { MESURES[cle] = Object.assign({ cle }, m); }
const sec = (s) => s * 1000;          // ms
const mncs = (m, s) => (m * 60 + s) * 100;   // cs (MotionBall)

// ── Swapou ──
mesure('swapou-challenge', { jeu: 'swapou2', groupe: 'Swapou', nom: 'Challenge : points',
  source: { rk: 'swapou2_classic' }, unite: 'points',
  titre: 'Dépasse {seuil} à Swapou', detail: 'Au Challenge' });
mesure('swapou-classique', { jeu: 'swapou2', groupe: 'Swapou', nom: 'Classique : points',
  source: { mode: 'classique' }, unite: 'points', max: 1e8,
  titre: 'Fais {seuil} en Swapou classique', detail: 'Mode classique',
  carte: (c) => c.$classic_record });
// ── Frutisnake ──
mesure('snake-challenge', { jeu: 'snake3', groupe: 'Frutisnake', nom: 'Challenge : points',
  source: { rk: 'snake3_classic' }, unite: 'points',
  titre: 'Fais {seuil} à Frutisnake', detail: 'Au Challenge' });
// ── Kaluga ──
mesure('kaluga-grappe', { jeu: 'kaluga', groupe: 'Kaluga', nom: 'Challenge (grappe) : points',
  source: { rk: 'kaluga_classic' }, unite: 'points',
  titre: 'Fais {seuil} à Kaluga', detail: 'Au Challenge, avec une grappe de 8 fruits ou plus' });
mesure('kaluga-freestyle', { jeu: 'kaluga', groupe: 'Kaluga', nom: 'Challenge (freestyle) : points',
  source: { rk: 'kaluga_freestyle_classic' }, unite: 'points',
  titre: 'Fais {seuil} à Kaluga en freestyle', detail: 'Au Challenge, sans grande grappe' });
KALUGA_NIVEAUX.forEach((n, i) => {
  mesure('kaluga-chrono' + i, { jeu: 'kaluga', groupe: 'Kaluga', nom: `Chrono ${n} : temps`,
    source: { mode: 'chrono' + i }, unite: 'temps', base: 'ms', inverse: true, max: sec(1800),
    titre: `Finis le Chrono ${n} en moins de {seuil}`, detail: 'Kaluga, mode Olympique',
    reperes: [{ nom: 'Objectif du jeu', v: [60000, 50000, 45000, 42000][i] }],
    carte: (c) => { const l = c.$chrono && c.$chrono.$level && c.$chrono.$level[i]; return Array.isArray(l) && l.length ? l[l.length - 1] : null; } });
  mesure('kaluga-survie' + i, { jeu: 'kaluga', groupe: 'Kaluga', nom: `Survie ${n} : temps tenu`,
    source: { mode: 'survie' + i }, unite: 'temps', base: 'ms', max: sec(3600),
    titre: `Tiens {seuil} en Survie ${n}`, detail: 'Kaluga, mode Olympique',
    reperes: [{ nom: 'Objectif du jeu', v: [45000, 60000, 80000, 150000][i] }],
    carte: (c) => { const l = c.$survival && c.$survival.$level && c.$survival.$level[i]; return l ? l.$s : null; } });
  mesure('kaluga-invasion' + i, { jeu: 'kaluga', groupe: 'Kaluga', nom: `Invasion ${n} : temps tenu`,
    source: { mode: 'invasion' + i }, unite: 'temps', base: 'ms', max: sec(3600),
    titre: `Tiens {seuil} en Invasion ${n}`, detail: 'Kaluga, mode Olympique',
    reperes: [{ nom: 'Objectif du jeu', v: [90000, 120000, 150000, 180000][i] }],
    carte: (c) => { const l = c.$invasion && c.$invasion.$level && c.$invasion.$level[i]; return l ? l.$s : null; } });
  mesure('kaluga-piste' + i, { jeu: 'kaluga', groupe: 'Kaluga', nom: `Piste ${n} : temps`,
    source: { mode: 'piste' + i }, unite: 'temps', base: 'ms', inverse: true, max: sec(1800),
    titre: `Boucle la Piste ${n} en moins de {seuil}`, detail: 'Kaluga, mode Olympique',
    reperes: [{ nom: 'Objectif du jeu', v: [45000, 90000, 90000, 90000][i] }],
    carte: (c) => { const l = c.$ring && c.$ring.$level && c.$ring.$level[i]; return l && l.$s < 600000 ? l.$s : null; } });
});
KALUGA_DEFIS.forEach((n, i) => {
  mesure('kaluga-defi' + i, { jeu: 'kaluga', groupe: 'Kaluga', nom: `Épreuve ${n} : temps`,
    source: { mode: 'defi' + i }, unite: 'temps', base: 'ms', inverse: true, max: sec(600),
    titre: `Réussis l’épreuve ${n} en moins de {seuil}`, detail: 'Kaluga, mode Épreuves',
    reperes: [{ nom: 'Temps imparti', v: [60000, 90000, 110000][i] }],
    carte: (c) => { const l = c.$defiScore && c.$defiScore.$level && c.$defiScore.$level[i]; return l && l.$s ? l.$s : null; } });
});
KALUGA_EPREUVES.forEach((nom, i) => {
  mesure('kaluga-epreuve' + i, { jeu: 'kaluga', groupe: 'Kaluga', nom: `Olympique, ${nom} : distance`,
    source: { mode: 'epreuve' + i }, unite: 'cm', max: 1e6,
    titre: `Fais {seuil} au ${nom}`, detail: 'Kaluga, épreuve olympique',
    carte: (c) => { const t = c.$trial && c.$trial.$list && c.$trial.$list[i]; return t && t.$max > 0 ? t.$max : null; } });
});
mesure('kaluga-triathlon', { jeu: 'kaluga', groupe: 'Kaluga', nom: 'Triathlon : points',
  source: { mode: 'triathlon' }, unite: 'points', max: 1e7,
  titre: 'Fais {seuil} au triathlon', detail: 'Kaluga, mode Olympique',
  carte: (c) => (c.$trial && c.$trial.$tria ? c.$trial.$tria.$s : null) });
mesure('kaluga-heptathlon', { jeu: 'kaluga', groupe: 'Kaluga', nom: 'Heptathlon : points',
  source: { mode: 'heptathlon' }, unite: 'points', max: 1e7,
  titre: 'Fais {seuil} à l’heptathlon', detail: 'Kaluga, mode Olympique',
  carte: (c) => (c.$trial && c.$trial.$hept ? c.$trial.$hept.$s : null) });
// ── MotionBall ──
// Le score du Challenge empaquette deux choses (Game.calcScore) : la part des
// salles moins un, plus cent fois le temps SI le poulpe est vaincu. Au-delà de
// 100, ce n'est donc pas « tout exploré » : la part reste dans les deux derniers
// chiffres (15341 = poulpe vaincu, 42 % des salles).
mesure('mb2-challenge-salles', { jeu: 'mb2', groupe: 'MotionBall', nom: 'Challenge : salles explorées',
  source: { rk: 'mb2_classic' }, unite: '%', valeur: (v) => (v % 100) + 1, plafond: 100,
  titre: 'Explore {seuil} des salles du Challenge MotionBall', detail: 'Au Challenge du jour' });
mesure('mb2-challenge-boss', { jeu: 'mb2', groupe: 'MotionBall', nom: 'Challenge : poulpe vaincu',
  source: { rk: 'mb2_classic' }, unite: 'boss', valeur: (v) => (v >= 100 ? 1 : 0), plafond: 1,
  titre: 'Vaincs le poulpe au Challenge MotionBall', detail: 'Au Challenge du jour' });
mesure('mb2-classique', { jeu: 'mb2', groupe: 'MotionBall', nom: 'Classique : salle atteinte',
  source: { mode: 'classique' }, unite: 'salles', max: 1000,
  titre: 'Atteins la {seuil} en Classique MotionBall', detail: 'Mode classique',
  reperes: [{ nom: 'Titem du jeu', v: 40 }], carte: (c) => c.$classic_score });
MB2_COURSES.forEach((coul, i) => {
  const cpu = [[mncs(3, 0), mncs(3, 40), mncs(4, 20)], [mncs(4, 0), mncs(4, 40), mncs(5, 20)], [mncs(4, 30), mncs(5, 15), mncs(6, 0)],
    [mncs(2, 30), mncs(3, 0), mncs(3, 30)], [mncs(3, 0), mncs(3, 30), mncs(4, 0)], [mncs(4, 0), mncs(4, 40), mncs(5, 20)],
    [mncs(4, 0), mncs(4, 40), mncs(5, 20)]][i];
  mesure('mb2-course' + i, { jeu: 'mb2', groupe: 'MotionBall', nom: `Course ${coul} : temps`,
    source: { mode: 'course' + i }, unite: 'temps', base: 'cs', inverse: true, max: mncs(30, 0),
    titre: `Finis la course ${coul} en moins de {seuil}`, detail: 'MotionBall, mode Course (trois tours)',
    reperes: [{ nom: 'Or (ordinateur)', v: cpu[0] }, { nom: 'Argent', v: cpu[1] }, { nom: 'Bronze', v: cpu[2] }],
    carte: (c) => { const r = c.$records && c.$records[i]; const moi = Array.isArray(r) ? r.find((x) => x && !x.$c) : null; return moi ? moi.$t : null; } });
});
MB2_DONJONS.forEach((nom, i) => {
  mesure('mb2-donjon' + i, { jeu: 'mb2', groupe: 'MotionBall', nom: `Aventure : boss du donjon ${nom}`,
    source: { mode: 'aventure' + i }, unite: 'boss', valeur: (v) => (v >= 100 ? 1 : 0), max: 1e7, plafond: 1,
    titre: `Vaincs le boss du donjon ${nom}`, detail: 'MotionBall, mode Aventure',
    carte: (c) => (Array.isArray(c.$dungeons_done) ? (c.$dungeons_done[i] ? 1 : 0) : null) });
});
// ── Burning Kiwi ── (tous les modes de course rangent leur temps au record du circuit)
BKIWI_CIRCUITS.forEach((nom, i) => {
  mesure('bkiwi-circuit' + i, { jeu: 'bkiwi', groupe: 'Burning Kiwi', nom: `${nom} : temps de course`,
    source: { rk: `bkiwi_track${i}_classic` }, unite: 'temps', base: 'ms', inverse: true,
    titre: `Boucle ${nom} en moins de {seuil}`, detail: 'Burning Kiwi, n’importe quel mode de course', records: true });
});
// ── Burning Kiwi AU DOIGT ── Les mêmes temps, mais seulement ceux des courses
// pilotées au toucher de bout en bout (téléphone, tablette : le portage le
// déclare à l'arrivée, saveScore doigt=1). Ils arrivent en événements à part
// (type 'doigt'), jamais en 'score' : rien d'autre ne les compte deux fois.
BKIWI_CIRCUITS.forEach((nom, i) => {
  mesure('bkiwi-doigt' + i, { jeu: 'bkiwi', groupe: 'Burning Kiwi', nom: `${nom} au doigt : temps de course`,
    source: { rk: `bkiwi_track${i}_classic`, doigt: true }, unite: 'temps', base: 'ms', inverse: true,
    titre: `Boucle ${nom} au doigt en moins de {seuil}`, detail: 'Burning Kiwi au doigt, sur téléphone ou tablette' });
});
// ── Mini-Fever ──
MINIFEVER_PALIERS.forEach((nom, p) => {
  // (L'arcade FACILE a quitté le menu du jeu en décembre 2026 : sa mesure reste lisible — les
  // archives, une quête déjà faite — mais ne se propose plus ; voir MESURES_REMPLACEES.)
  mesure('minifever-arcade' + p, { jeu: 'minifever', groupe: 'Mini-Fever', nom: `Arcade ${nom} : épreuves remportées`,
    retiree: p === 0,
    // La donnée : « palier:épreuves » (barème de novembre 2026 : infernal ×6,
    // parties sans plafond), ou « palier » seul avant — les épreuves se
    // déduisaient alors du score (dix points × (1 + palier)).
    source: { rk: 'minifever_arcade', data: String(p) }, unite: 'épreuves',
    valeur: (v, d) => { const n = String(d == null ? '' : d).split(':')[1]; return n !== undefined ? Number(n) : v / (10 * (1 + p)); },
    plafond: MINIFEVER_OBJECTIFS[p],
    titre: `Remporte {seuil} en arcade ${nom}`, detail: 'Mini-Fever, mode arcade',
    reperes: [{ nom: 'Mode terminé', v: MINIFEVER_OBJECTIFS[p] }] });
});
mesure('minifever-fever', { jeu: 'minifever', groupe: 'Mini-Fever', nom: 'Fever : épreuves enchaînées',
  source: { mode: 'fever' }, unite: 'épreuves', max: 10000,
  titre: 'Enchaîne {seuil} en mode fever', detail: 'Mini-Fever, mode fever' });
// ── JamaJama ── (le tournoi : le niveau voyage dans la donnée du score)
JAMAJAMA_AUTEUR.forEach((auteur, k) => {
  mesure('jamajama-tournoi' + (k + 1), { jeu: 'jamajama', groupe: 'JamaJama', nom: `Tournoi, niveau ${k + 1} : coups`,
    source: { rk: 'jamajama_classic', data: String(200001 + k) }, unite: 'coups', inverse: true,
    titre: `Résous le niveau ${k + 1} du tournoi en {seuil} au plus`, detail: 'JamaJama, tournoi',
    reperes: [{ nom: 'Or (score de l’auteur)', v: auteur }] });
});
// ── MiniPixiz, MiniWave ──
mesure('minipixiz-arbre', { jeu: 'minipixiz', groupe: 'Mini-Pixiz', nom: 'Arbre creux : points',
  source: { rk: 'minipixiz_classic' }, unite: 'points',
  titre: 'Fais {seuil} dans l’arbre creux', detail: 'Mini-Pixiz, au Challenge' });
mesure('miniwave-challenge', { jeu: 'miniwave', groupe: 'Mini-Wave', nom: 'Challenge : points',
  source: { rk: 'miniwave_classic' }, unite: 'points',
  titre: 'Fais {seuil} au Challenge Mini-Wave', detail: 'Mini-Wave, au Challenge' });
mesure('miniwave-niveau', { jeu: 'miniwave', groupe: 'Mini-Wave', nom: 'Challenge : niveau atteint',
  source: { rk: 'miniwave_classic' }, unite: 'niveau', valeur: (v, d) => (Number(d) > 0 ? Number(d) : null), plafond: MINIWAVE_NIVEAUX,
  titre: 'Atteins le {seuil} au Challenge Mini-Wave', detail: 'Mini-Wave, au Challenge',
  reperes: [{ nom: 'Dernier niveau', v: MINIWAVE_NIVEAUX }] });
// ── Grapiz, Frutibandas ──
mesure('grapiz-serie', { jeu: 'grapiz', groupe: 'Grapiz', nom: 'Challenge : victoires d’affilée',
  source: { rk: 'grapiz_challenge' }, unite: 'victoires',
  titre: 'Enchaîne {seuil} d’affilée au Challenge Grapiz', detail: 'Grapiz, au Challenge' });
mesure('bandas-serie', { jeu: 'bandas', groupe: 'Frutibandas', nom: 'Challenge : victoires d’affilée',
  source: { rk: 'bandas_challenge' }, unite: 'victoires',
  titre: 'Enchaîne {seuil} d’affilée au Challenge Frutibandas', detail: 'Frutibandas, au Challenge' });
// ── Les jeux invités du Challenge : Zibal, MiniCorridor, Utopiz ──
// Venus après les quêtes de la semaine. MiniCorridor et Utopiz sont entrés
// dans MESURES_PERSO (décembre 2026) : quêtes taillées et découvertes, comme
// les jeux d'époque — mais pas de mise à prix (server.js, QUETES_PRIMES_EXCLUS),
// et pas de quête la semaine où leur tour au Challenge ne vient pas (server.js,
// quetesSansRepos). Tous deux se VISENT aussi à la main — une quête créée par
// l'admin, un défi de Gromelin (catalogueDefis) — comme tous les autres jeux
// du parc. MiniCorridor range des points, Utopiz les points de son défi du
// jour contre l'Architecte (seule une victoire en marque).
//
// « zibal-temps » est l'épreuve de L'ANCIEN ZIBAL (le défi du jour au chrono,
// retiré le 25 décembre 2026). Elle est RETIRÉE : aucun catalogue ne la
// propose plus et plus rien ne l'alimente (son classement n'existe plus). Sa
// définition reste, inerte, pour qu'un défi ou une quête déjà lancés avec
// elle se lisent encore au lieu de planter.
mesure('zibal-temps', { jeu: 'zibal', groupe: 'Zibal', nom: 'Challenge : temps de la traversée', retiree: true,
  source: { rk: 'zibal_classic' }, unite: 'temps', base: 'ms', inverse: true,
  titre: 'Traverse Zibal en moins de {seuil}', detail: 'Zibal, au Challenge' });
mesure('corridor-challenge', { jeu: 'corridor', groupe: 'Mini-Corridor', nom: 'Challenge : points',
  source: { rk: 'corridor_classic' }, unite: 'points',
  titre: 'Fais {seuil} à Mini-Corridor', detail: 'Mini-Corridor, au Challenge' });
mesure('utopiz-defi', { jeu: 'utopiz', groupe: 'Utopiz', nom: 'Défi du jour : points',
  source: { rk: 'utopiz_classic' }, unite: 'points',
  titre: 'Marque {seuil} au défi d’Utopiz', detail: 'Utopiz, le défi du jour contre l’Architecte' });

// Les résultats de mode que le serveur accepte (« jeu:mode »), avec leur borne.
const MODES = {};
for (const m of Object.values(MESURES)) {
  if (m.source.mode) MODES[m.jeu + ':' + m.source.mode] = { nom: m.nom, unite: m.unite, max: m.max || 1e7 };
}

// ── Écrire et lire une valeur, dans l'unité de sa mesure ──
// (`lang` : la langue du lecteur ; en français, l'écriture d'origine.)
function formater(m, v, lang) {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  if (!enFrancais(lang)) return formaterAutre(m, n, lang);
  switch (m && m.unite) {
    case 'temps': {
      const cs = Math.round(m.base === 'cs' ? n : n / 10);
      const min = Math.floor(cs / 6000), s = Math.floor(cs / 100) % 60, c = cs % 100;
      const cc = c ? ',' + String(c).padStart(2, '0') : '';
      return min ? `${min} min ${String(s).padStart(2, '0')}${c ? cc : ''} s`.replace(' 00 s', '') : `${s}${cc} s`;
    }
    case '%': return nombre(n) + ' %';
    case 'boss': return n >= 1 ? 'vaincu' : 'pas encore';
    case 'points': return nombre(n) + ' point' + (n > 1 ? 's' : '');
    case 'cm': return nombre(n) + ' cm';
    case 'salles': return 'salle ' + nombre(n);
    case 'niveau': return 'niveau ' + nombre(n);
    case 'coups': return nombre(n) + ' coup' + (n > 1 ? 's' : '');
    case 'victoires': return nombre(n) + ' victoire' + (n > 1 ? 's' : '');
    case 'épreuves': return nombre(n) + ' épreuve' + (n > 1 ? 's' : '');
    default: return nombre(n);
  }
}
// La même valeur dans une autre langue : les mots et le pluriel du
// dictionnaire (`quetes.unite.*` : `{v}` le nombre écrit, `{n}` sa valeur), la
// virgule décimale de la langue.
function formaterAutre(m, n, lang) {
  const v = nombre(n, lang);
  const mot = (u, fr) => FPI18n.pluriel(lang, 'quetes.unite.' + u, n, fr, { v });
  switch (m && m.unite) {
    case 'temps': {
      const cs = Math.round(m.base === 'cs' ? n : n / 10);
      const min = Math.floor(cs / 6000), s = Math.floor(cs / 100) % 60, c = cs % 100;
      const cc = c ? tr(lang, 'quetes.unite.virgule', ',') + String(c).padStart(2, '0') : '';
      return min ? `${min} min ${String(s).padStart(2, '0')}${c ? cc : ''} s`.replace(' 00 s', '') : `${s}${cc} s`;
    }
    case '%': return mot('pourcent', { one: '{v} %', other: '{v} %' });
    case 'boss': return n >= 1 ? tr(lang, 'quetes.unite.vaincu', 'vaincu') : tr(lang, 'quetes.unite.pasEncore', 'pas encore');
    case 'points': return mot('points', { one: '{v} point', other: '{v} points' });
    case 'cm': return mot('cm', { one: '{v} cm', other: '{v} cm' });
    case 'salles': return mot('salles', { one: 'salle {v}', other: 'salle {v}' });
    case 'niveau': return mot('niveau', { one: 'niveau {v}', other: 'niveau {v}' });
    case 'coups': return mot('coups', { one: '{v} coup', other: '{v} coups' });
    case 'victoires': return mot('victoires', { one: '{v} victoire', other: '{v} victoires' });
    case 'épreuves': return mot('epreuves', { one: '{v} épreuve', other: '{v} épreuves' });
    default: return v;
  }
}
/** Ce que l'admin tape (« 4:40 », « 4:40,50 », « 45 », « 45,5 s », « 25 000 ») → la valeur. */
function lireValeur(m, texte) {
  const t = String(texte == null ? '' : texte).trim().toLowerCase().replace(/\s| /g, '').replace(/(s|sec|secondes?|points?|pts|cm|%|coups?)$/, '');
  if (!t) return null;
  if (m && m.unite === 'temps') {
    const r = /^(?:(\d+)(?:min|:|'|m))?(\d+(?:[.,]\d+)?)?(?:")?$/.exec(t.replace(/min$/, 'min0'));
    if (!r || (r[1] === undefined && r[2] === undefined)) return null;
    const secondes = (Number(r[1]) || 0) * 60 + (Number(String(r[2] || '0').replace(',', '.')) || 0);
    if (!(secondes > 0)) return null;
    return m.base === 'cs' ? Math.round(secondes * 100) : Math.round(secondes * 1000);
  }
  const chiffres = /^(?:salle|niveau)?([\d]+(?:[.,]\d+)?)/.exec(t);
  const n = chiffres ? Number(chiffres[1].replace(',', '.')) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}
/** La valeur d'un événement pour une mesure, ou null s'il ne la concerne pas. */
function valeurDe(m, evt) {
  if (!m || !evt) return null;
  const s = m.source;
  let v;
  if (s.doigt) {
    if (evt.type !== 'doigt' || evt.rk !== s.rk) return null;
  } else if (s.rk) {
    if (evt.type !== 'score' || evt.rk !== s.rk) return null;
    // (une donnée « clé:suite » répond à sa clé : le palier de Mini-Fever, suivi des épreuves)
    const d = String(evt.data == null ? '' : evt.data);
    if (s.data !== undefined && d !== s.data && !d.startsWith(s.data + ':')) return null;
  } else if (s.mode) {
    if (evt.type !== 'mode' || evt.jeu !== m.jeu || evt.mode !== s.mode) return null;
  } else return null;
  v = Number(evt.v);
  if (!Number.isFinite(v)) return null;
  if (m.valeur) v = m.valeur(v, evt.data);
  return v == null || !Number.isFinite(Number(v)) ? null : Number(v);
}
const atteint = (m, v, seuil, strict) => (strict
  ? (m.inverse ? v < seuil : v > seuil)
  : (m.inverse ? v <= seuil : v >= seuil));
const mieux = (m, v, ancien) => ancien == null || (m.inverse ? v < ancien : v > ancien);

/*
 * LE CATALOGUE : des quêtes de RÉSULTAT, calées sur les repères que les jeux
 * donnent eux-mêmes (objectifs de niveau de Kaluga, temps de l'ordinateur à
 * MotionBall, fin d'un mode d'arcade). Tout le reste — un temps à Burning
 * Kiwi, un score de Frutisnake — l'admin le crée à partir d'une mesure, avec
 * son seuil (onglet Quêtes, « Créer une quête »).
 */
const q = (id, niveau, cle, seuil, extra) => Object.assign({ id, niveau, type: 'mesure', etiquette: MESURES[cle].jeu,
  famille: cle, params: { mesure: cle, seuil } }, extra || {});
const CATALOGUE = [
  // ── Faciles ──
  q('kaluga-chrono-facile', 'facile', 'kaluga-chrono0', 60000),
  q('kaluga-survie-facile', 'facile', 'kaluga-survie0', 45000),
  q('mb2-course-jaune-bronze', 'facile', 'mb2-course0', mncs(4, 20)),
  q('mb2-salles-50', 'facile', 'mb2-challenge-salles', 50),
  { id: 'vers-record', niveau: 'facile', type: 'record', etiquette: 'kaluga', famille: 'kaluga-epreuve0',
    params: { jeu: 'kaluga', mode: 'epreuve0' }, titre: 'Bats ton record au lancer de vers', detail: 'Kaluga, épreuve olympique' },
  // ── Moyennes ──
  q('swapou-15000', 'moyenne', 'swapou-challenge', 15000),
  q('kaluga-chrono-standard', 'moyenne', 'kaluga-chrono1', 50000),
  q('kaluga-invasion-facile', 'moyenne', 'kaluga-invasion0', 90000),
  q('mb2-course-verte-argent', 'moyenne', 'mb2-course1', mncs(4, 40)),
  q('kaluga-defi-facile', 'moyenne', 'kaluga-defi0', 60000),
  { id: 'grenouille-record', niveau: 'moyenne', type: 'record', etiquette: 'kaluga', famille: 'kaluga-epreuve6',
    params: { jeu: 'kaluga', mode: 'epreuve6' }, titre: 'Bats ton record à la course de grenouille', detail: 'Kaluga, épreuve olympique' },
  // ── Difficiles ──
  q('swapou-25000', 'difficile', 'swapou-challenge', 25000),
  q('kaluga-chrono-difficile', 'difficile', 'kaluga-chrono2', 45000),
  q('mb2-course-verte-or', 'difficile', 'mb2-course1', mncs(4, 0)),
  q('mb2-poulpe', 'difficile', 'mb2-challenge-boss', 1),
  q('minifever-arcade-normal', 'difficile', 'minifever-arcade1', 80),
  { id: 'kiloute', niveau: 'difficile', type: 'action', etiquette: 'kiloute', famille: 'kiloute',
    params: { action: 'kiloute', n: 1 }, titre: 'Remporte une Question à 60 kikooz', detail: 'Tous les soirs à 19 h, dans les salons' },
  { id: 'medaille', niveau: 'difficile', type: 'action', etiquette: 'challenge', famille: 'medaille',
    params: { action: 'medaille', n: 1 }, titre: 'Monte sur le podium d’un Challenge', detail: 'Médaille d’or, d’argent ou de bronze, versée au changement de jour' },
];

// ── Les nombres et les dates ─────────────────────────────────────────────────

const nombre = (n, lang) => (enFrancais(lang)
  ? String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  : FPI18n.nombre(lang, Math.round(Number(n) || 0)));

function jourPlus(jour, n) {
  const d = new Date(String(jour) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Le lundi de la semaine d'un jour (YYYY-MM-DD). */
function lundiDe(jour) {
  const d = new Date(String(jour) + 'T12:00:00Z');
  const dow = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (dow === 0 ? 6 : dow - 1));
  return d.toISOString().slice(0, 10);
}
// L'écart entre l'heure de Paris et l'UTC, à un instant donné.
function decalageParis(t) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(t));
  const g = (k) => Number(p.find((x) => x.type === k).value);
  return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - t;
}
/** L'instant (ms) de minuit à Paris, au début d'un jour. */
function minuitParis(jour) {
  const [y, m, d] = String(jour).split('-').map(Number);
  const base = Date.UTC(y, m - 1, d);
  let t = base;
  for (let i = 0; i < 3; i++) t = base - decalageParis(t);
  return t;
}
/** La fin d'une semaine : le lundi suivant, à minuit, heure de Paris. */
const finDeSemaine = (lundi) => minuitParis(jourPlus(lundi, 7));

function semaineLisible(lundi, lang) {
  const f = (j, o) => new Date(j + 'T12:00:00Z').toLocaleDateString('fr-FR', Object.assign({ timeZone: 'UTC' }, o));
  const dim = jourPlus(lundi, 6);
  const memeMois = lundi.slice(0, 7) === dim.slice(0, 7);
  if (!enFrancais(lang)) {
    // « of November 23 to 29 », « of November 30 to December 6 » (« Week {semaine} »).
    const e = (j, o) => new Date(j + 'T12:00:00Z').toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC' }, o));
    return tr(lang, 'quetes.semaine', 'du {du} au {au}', {
      du: e(lundi, { day: 'numeric', month: 'long' }),
      au: memeMois ? e(dim, { day: 'numeric' }) : e(dim, { day: 'numeric', month: 'long' }),
    });
  }
  return memeMois
    ? `du ${f(lundi, { day: 'numeric' })} au ${f(dim, { day: 'numeric', month: 'long' })}`
    : `du ${f(lundi, { day: 'numeric', month: 'long' })} au ${f(dim, { day: 'numeric', month: 'long' })}`;
}

// ── Le catalogue, retouché par l'admin ───────────────────────────────────────

// Le pas personnel : des coefficients entre 1 (le score habituel) et 3.
function pasNormalises(brut, defaut) {
  const out = {};
  for (const k of Object.keys(defaut)) {
    const v = Number(brut && brut[k]);
    out[k] = Number.isFinite(v) && v >= 1 && v <= 3 ? Math.round(v * 100) / 100 : defaut[k];
  }
  return out;
}
// Les parts du parc des trois niveaux : entre 1 % et 95 %, la facile la plus
// large, la difficile la plus étroite — sinon celles par défaut.
function partsNormalisees(brut, defaut) {
  const out = {};
  for (const k of NIVEAUX) {
    const v = Number(brut && brut[k]);
    out[k] = Number.isFinite(v) && v >= 0.01 && v <= 0.95 ? Math.round(v * 1000) / 1000 : defaut[k];
  }
  return out.facile > out.moyenne && out.moyenne > out.difficile ? out : Object.assign({}, defaut);
}
function reglagesNormalises(brut) {
  const R = Object.assign({}, REGLAGES_DEFAUT, brut || {});
  R.ouverture = ['ferme', 'testeurs', 'tous'].includes(R.ouverture) ? R.ouverture : 'ferme';
  R.testeurs = Array.from(new Set((Array.isArray(R.testeurs) ? R.testeurs : [])
    .map((u) => String(u || '').trim().toLowerCase()).filter(Boolean)));
  const gains = {}, compo = {};
  for (const n of NIVEAUX) {
    const g = Math.floor(Number((R.gains || {})[n]));
    gains[n] = Number.isFinite(g) && g >= 0 && g <= 1000 ? g : REGLAGES_DEFAUT.gains[n];
    const c = Math.floor(Number((R.composition || {})[n]));
    compo[n] = Number.isFinite(c) && c >= 0 && c <= 10 ? c : REGLAGES_DEFAUT.composition[n];
  }
  R.gains = gains;
  R.composition = compo;
  R.catalogue = (R.catalogue && typeof R.catalogue === 'object') ? R.catalogue : {};
  R.mode = ['individuelles', 'collectives', 'deux'].includes(R.mode) ? R.mode : REGLAGES_DEFAUT.mode;
  const I = Object.assign({}, REGLAGES_DEFAUT.individuelles, (R.individuelles && typeof R.individuelles === 'object') ? R.individuelles : {});
  R.individuelles = {
    fenetre: Math.max(7, Math.min(90, Math.floor(Number(I.fenetre)) || 28)),
    minJours: Math.max(1, Math.min(20, Math.floor(Number(I.minJours)) || 3)),
  };
  R.contrat = { actif: !!(R.contrat && typeof R.contrat === 'object' && R.contrat.actif === true) };
  const P0 = REGLAGES_DEFAUT.paliers;
  const P = Object.assign({}, P0, (R.paliers && typeof R.paliers === 'object') ? R.paliers : {});
  const borne = (v, min, max, def) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : def; };
  const gp = {};
  for (const k of PALIERS) gp[k] = borne((P.gains || {})[k], 0, 1000, P0.gains[k]);
  const seuils = {};
  for (const [cle, x] of Object.entries((P.seuils && typeof P.seuils === 'object') ? P.seuils : {})) {
    if (!MESURES[cle] || !x || typeof x !== 'object') continue;
    const o = {};
    for (const k of PALIERS.concat(NIVEAUX)) if (Number(x[k]) > 0) o[k] = Number(x[k]);
    if (Object.keys(o).length) seuils[cle] = o;
  }
  R.paliers = {
    depuis: /^\d{4}-\d{2}-\d{2}$/.test(String(P.depuis)) ? String(P.depuis) : P0.depuis,
    gains: gp,
    budget: borne(P.budget, 5, 2000, P0.budget),
    maxQuetes: borne(P.maxQuetes, 3, 10, P0.maxQuetes),
    decouverte: P.decouverte !== false,
    premiersPas: P.premiersPas !== false,
    echange: P.echange !== false,
    bonusXp: borne(P.bonusXp, 0, 1000000, P0.bonusXp),
    activites: borne(P.activites, 0, 4, P0.activites),
    exploits: borne(P.exploits, 0, 2, P0.exploits),
    pas: pasNormalises(P.pas, P0.pas),
    parts: partsNormalisees(P.parts, P0.parts),
    seuils,
  };
  const PR = Object.assign({}, REGLAGES_DEFAUT.primes, (R.primes && typeof R.primes === 'object') ? R.primes : {});
  R.primes = {
    actif: PR.actif !== false,
    gain: borne(PR.gain, 0, 100000, REGLAGES_DEFAUT.primes.gain),
    relance: borne(PR.relance, 0, 100000, REGLAGES_DEFAUT.primes.relance),
    pas: borne(PR.pas, 0, 100000, REGLAGES_DEFAUT.primes.pas),
    plafond: borne(PR.plafond, 0, 10000000, REGLAGES_DEFAUT.primes.plafond),
    classements: Array.isArray(PR.classements) ? PR.classements.map(String) : null,
  };
  const D = Object.assign({}, REGLAGES_DEFAUT.doigt, (R.doigt && typeof R.doigt === 'object') ? R.doigt : {});
  R.doigt = { actif: D.actif !== false, ecart: borne(D.ecart, 1, 300, REGLAGES_DEFAUT.doigt.ecart),
    palier: PALIERS.includes(D.palier) ? D.palier : REGLAGES_DEFAUT.doigt.palier };
  // Les quêtes créées par l'admin : une mesure, un seuil, un niveau.
  R.perso = (Array.isArray(R.perso) ? R.perso : []).filter((x) => x && /^perso-\d+$/.test(String(x.id))
    && MESURES[x.mesure] && NIVEAUX.includes(x.niveau) && Number(x.seuil) > 0)
    .map((x) => ({ id: String(x.id), mesure: MESURES_REMPLACEES[x.mesure] || x.mesure, seuil: Number(x.seuil), niveau: x.niveau,
      titre: x.titre ? String(x.titre).slice(0, 120) : '', actif: x.actif !== false }));
  return R;
}

/** La quête du catalogue, avec les retouches de l'admin. */
function definition(id, reglages) {
  const perso = (((reglages || {}).perso) || []).find((x) => x.id === id);
  if (perso) {
    return { id: perso.id, niveau: perso.niveau, type: 'mesure', etiquette: MESURES[perso.mesure].jeu,
      famille: perso.mesure, params: { mesure: perso.mesure, seuil: perso.seuil },
      titre: perso.titre || undefined, actif: perso.actif, perso: true };
  }
  const base = CATALOGUE.find((x) => x.id === id);
  if (!base) return null;
  const r = ((reglages || {}).catalogue || {})[id] || {};
  const def = JSON.parse(JSON.stringify(base));
  def.actif = r.actif !== undefined ? !!r.actif : base.actif !== false;
  if (NIVEAUX.includes(r.niveau)) def.niveau = r.niveau;
  if (def.params.seuil !== undefined && Number(r.seuil) > 0) def.params.seuil = Number(r.seuil);
  if (def.params.n !== undefined && Number(r.n) >= 1) def.params.n = Math.floor(Number(r.n));
  return def;
}
function catalogue(reglages) {
  return CATALOGUE.map((x) => definition(x.id, reglages))
    .concat((((reglages || {}).perso) || []).map((x) => definition(x.id, reglages)));
}

/*
 * LES TEXTES D'UNE QUÊTE SE RENDENT À LA LECTURE. Une définition porte ses
 * paramètres (la mesure, le seuil, `rendu` pour la ligne de détail) ; le
 * titre et la ligne se refont à chaque fois, dans la langue de qui lit. Seul
 * un titre tapé par l'admin (un texte d'humain) est rangé tel quel.
 *
 * Les définitions rangées AVANT (une semaine en cours) portent encore leurs
 * textes français : un texte qui est exactement celui que le code écrirait se
 * refait dans la langue du lecteur, le reste se lit tel quel (voir
 * texteDuCode, renduDepuisDetail).
 */
const nomMesure = (m, lang) => (m ? tr(lang, 'quetes.mesure.' + m.cle + '.nom', m.nom) : '');
// Le modèle du « bats ton record » d'une quête taillée stricte.
const modeleRecord = (m, lang) => tr(lang, m.inverse ? 'quetes.titre.recordMoins' : 'quetes.titre.recordPlus',
  m.inverse ? 'Bats ton record à {groupe} : moins de {seuil}' : 'Bats ton record à {groupe} : plus de {seuil}',
  { groupe: m.groupe, seuil: '{seuil}' });
// Les quêtes dont les textes viennent du CODE (une bricole, la vie du parc,
// un premier pas, une quête du catalogue hors mesure) : leur clé et leurs
// textes français. null pour le reste.
function texteDuCode(def) {
  if (!def) return null;
  if (def.gromelin && GROMELIN[def.gromelin.cle]) return { cle: 'quetes.gromelin.' + def.gromelin.cle, x: GROMELIN[def.gromelin.cle] };
  if (def.parc && PARC[def.famille]) return { cle: 'quetes.parc.' + def.famille, x: PARC[def.famille] };
  if (def.premiersPas && PREMIERS_PAS_TEXTES[def.famille]) return { cle: 'quetes.pas.' + def.famille, x: PREMIERS_PAS_TEXTES[def.famille] };
  if (def.decouverte && def.type === 'parties') return { cle: 'quetes.decouverte', x: DECOUVERTE_TEXTES };
  const base = CATALOGUE.find((c) => c.id === def.id && c.type !== 'mesure');
  return base && base.titre ? { cle: 'quetes.catalogue.' + base.id, x: base } : null;
}
// Les paramètres des textes du code : la mise d'un premier Prunostic, le jeu
// et le nombre de parties d'une découverte.
function parametresDuCode(def, lang) {
  const p = def.params || {};
  const m = MESURES[def.famille];
  return { mise: nombre(p.mise, lang), groupe: m ? m.groupe : '', nombre: nombreEnLettres(Number(p.n), lang) };
}
// Un texte du code (titre ou détail), si la définition ne porte pas un autre.
function texteCode(def, champ, lang) {
  const src = texteDuCode(def);
  if (!src || src.x[champ] == null) return null;
  const rangee = def[champ];
  if (rangee != null && rangee !== tr('fr', src.cle + '.' + champ, src.x[champ], parametresDuCode(def, 'fr'))) return null;
  return tr(lang, src.cle + '.' + champ, src.x[champ], parametresDuCode(def, lang));
}

/** Le titre d'une quête, ses nombres posés, dans la langue `lang`. */
function titre(def, lang) {
  const p = def.params || {};
  if (def.type === 'mesure') {
    const m = MESURES[p.mesure];
    // Une quête taillée stricte se lit « bats ton record » ; elle rangeait
    // autrefois ce modèle comme titre — reconnu, il se refait.
    const strict = !!(m && def.taillee && p.strict && (def.titre == null || def.titre === modeleRecord(m, 'fr')));
    const modele = strict ? modeleRecord(m, lang)
      : def.titre || (m ? tr(lang, 'quetes.mesure.' + m.cle + '.titre', m.titre) : '');
    return String(modele).replace('{seuil}', formater(m, p.seuil, lang));
  }
  const code = texteCode(def, 'titre', lang);
  return String(code != null ? code : def.titre).replace('{seuil}', nombre(p.seuil, lang)).replace('{n}', nombre(p.n, lang));
}
/** La ligne sous le titre, dans la langue `lang`. */
function detail(def, lang) {
  if (def.type === 'mesure') {
    const m = MESURES[(def.params || {}).mesure];
    let r = def.rendu;
    if (!r && def.detail) {
      if (enFrancais(lang)) return def.detail;            // rangée en français : telle quelle
      r = renduDepuisDetail(def, m);
      if (!r) return def.detail;
    }
    if (r) return detailRendu(def, m, r, lang);
    return m ? tr(lang, 'quetes.mesure.' + m.cle + '.detail', m.detail) : '';
  }
  const code = texteCode(def, 'detail', lang);
  return code != null ? code : (def.detail || '');
}
// (« 12,5 % » ; « 12.5% » en anglais.)
const pourcent = (x, lang) => (enFrancais(lang) ? String(Math.round(x * 1000) / 10).replace('.', ',') + ' %'
  : tr(lang, 'quetes.unite.part', '{v} %', { v: String(Math.round(x * 1000) / 10) }));
/*
 * LA LIGNE DE DÉTAIL D'UNE QUÊTE TAILLÉE, d'après son `rendu` :
 *   perso     { niveau, jours, mediane }  la cible d'un joueur (definitionPerso)
 *   part      { part }                    la part du parc qui l'atteint (v2)
 *   niveau    { niveau }                  son score habituel, ses bons jours…
 *   borne     { borne }                   le maximum d'une partie, le record du parc
 *   corrigee  { borne }                   la même, ramenée après coup (rattraper)
 *   doigt     { tenant }                  le défi au doigt (le record : def.record)
 *   defi      {}                          une quête ajoutée par l'admin
 */
function detailRendu(def, m, r, lang) {
  const D = (k, fr, p) => tr(lang, 'quetes.detail.' + k, fr, Object.assign({ nom: nomMesure(m, lang) }, p));
  const borne = BORNE_TEXTE[r.borne] ? r.borne : 'record';
  switch (r.forme) {
    case 'perso':
      if (r.niveau === 'facile') return D('persoFacile', '{nom} · ton niveau habituel ({jours} jours de jeu)', { jours: r.jours });
      if (r.niveau === 'moyenne') return D('persoMoyenne', '{nom} · tes bons jours (médiane : {mediane})', { mediane: formater(m, r.mediane, lang) });
      return D('persoDifficile', '{nom} · ton record des dernières semaines');
    case 'part': return D('part', '{nom} · atteint par {part} du parc', { part: pourcent(r.part, lang) });
    case 'niveau':
      if (r.niveau === 'facile') return D('niveauFacile', '{nom} · ton score habituel');
      if (r.niveau === 'moyenne') return D('niveauMoyenne', '{nom} · tes bons jours');
      return D('niveauDifficile', '{nom} · à hauteur de tes meilleurs jours');
    case 'borne': return D('borne.' + borne, '{nom} · ' + BORNE_TEXTE[borne]);
    case 'corrigee': return D('corrigee.' + borne, '{nom} · ' + BORNE_TEXTE[borne] + ' (cible corrigée)');
    case 'doigt': return r.tenant
      ? D('doigtTenant', 'Défi au doigt · sur téléphone ou tablette — le record du parc est à {record} ({tenant})',
        { record: formater(m, def.record, lang), tenant: r.tenant })
      : D('doigt', 'Défi au doigt · sur téléphone ou tablette — le record du parc est à {record}', { record: formater(m, def.record, lang) });
    case 'defi': return D('defi', '{nom} · un défi de Gromelin');
    default: return def.detail || (m && m.detail) || '';
  }
}
// Le `rendu` d'une ligne de détail rangée en toutes lettres (une semaine
// commencée avant que les quêtes ne rangent leurs paramètres) ; null si la
// ligne n'est pas de celles que le code écrit.
function renduDepuisDetail(def, m) {
  const d = String(def.detail || '');
  if (def.doigt) {
    if (!d.startsWith('Défi au doigt · ')) return null;
    const t = /\(([^()]*)\)$/.exec(d);
    return { forme: 'doigt', tenant: t ? t[1] : '' };
  }
  if (!m || !d.startsWith(m.nom + ' · ')) return null;
  const reste = d.slice(m.nom.length + 3);
  let x;
  if ((x = /^ton niveau habituel \((\d+) jours de jeu\)$/.exec(reste))) return { forme: 'perso', niveau: 'facile', jours: Number(x[1]) };
  if ((x = /^tes bons jours \(médiane : (.+)\)$/.exec(reste))) {
    const v = lireValeur(m, x[1]);
    return v == null ? null : { forme: 'perso', niveau: 'moyenne', mediane: v };
  }
  if (reste === 'ton record des dernières semaines') return { forme: 'perso', niveau: 'difficile' };
  for (const b of Object.keys(BORNE_TEXTE)) {
    if (reste === BORNE_TEXTE[b] + ' (cible corrigée)') return { forme: 'corrigee', borne: b };
    if (reste === BORNE_TEXTE[b]) return { forme: 'borne', borne: b };
  }
  if ((x = /^atteint par (\d+(?:,\d+)?) % du parc$/.exec(reste))) return { forme: 'part', part: Number(x[1].replace(',', '.')) / 100 };
  const niveaux = { 'ton score habituel': 'facile', 'tes bons jours': 'moyenne', 'à hauteur de tes meilleurs jours': 'difficile' };
  if (niveaux[reste]) return { forme: 'niveau', niveau: niveaux[reste] };
  if (reste === 'un défi de Gromelin') return { forme: 'defi' };
  return null;
}

// ── Le tirage du lundi ───────────────────────────────────────────────────────

function aleaSeme(graine) {
  let a = 0;
  for (const ch of String(graine)) a = (Math.imul(a ^ ch.charCodeAt(0), 2654435761) + 0x9E3779B9) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Les quêtes de la semaine : `composition` par niveau, tirées parmi les quêtes
 * actives, jamais deux de la même famille (deux seuils de Swapou, deux
 * lancers de vers) tant qu'il en reste d'autres. Reproductible : même graine,
 * même tirage. Rend des DÉFINITIONS complètes (figées pour la semaine).
 */
function tirer(reglages, graine, exclues) {
  const R = reglagesNormalises(reglages);
  const alea = aleaSeme(graine);
  const sauf = new Set(exclues || []);
  const choisies = [];
  const familles = new Set();
  const jeux = new Set();
  for (const niveau of NIVEAUX) {
    const pool = catalogue(R).filter((q) => q.actif && q.niveau === niveau && !sauf.has(q.id));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(alea() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const voulu = R.composition[niveau];
    let pris = 0;
    // D'abord des jeux différents, puis des familles différentes, puis ce qui reste.
    const passes = [
      (x) => !familles.has(x.famille) && !jeux.has(x.etiquette),
      (x) => !familles.has(x.famille),
      () => true,
    ];
    for (const ok of passes) {
      for (const x of pool) {
        if (pris >= voulu) break;
        if (choisies.includes(x) || !ok(x)) continue;
        choisies.push(x); familles.add(x.famille); jeux.add(x.etiquette); pris++;
      }
    }
  }
  return choisies;
}

// ── L'avancement ─────────────────────────────────────────────────────────────

/** La quête est-elle accomplie, vu son état ? */
function estFaite(def, etat) {
  const p = def.params || {}, e = etat || {};
  switch (def.type) {
    case 'mesure': {
      const m = MESURES[p.mesure];
      return !!m && e.m != null && atteint(m, Number(e.m), Number(p.seuil), !!p.strict);
    }
    case 'score':
    case 'mode':
      if (p.seuil !== undefined) {
        if (e.m == null) return false;
        return p.inverse ? Number(e.m) <= p.seuil : Number(e.m) >= p.seuil;
      }
      return (Number(e.c) || 0) >= p.n;
    case 'jours': return (Array.isArray(e.j) ? e.j.length : 0) >= p.n;
    case 'parties':
    case 'action': return (Number(e.c) || 0) >= p.n;
    case 'record': return (Number(e.c) || 0) >= 1;
    case 'pari': return (Number(e.c) || 0) >= 1;
    case 'jeux': return (Array.isArray(e.g) ? e.g.length : 0) >= p.n;
    default: return false;
  }
}

/**
 * Un événement fait-il avancer cette quête ? Rend le NOUVEL état, ou null si
 * l'événement ne la concerne pas (ou ne change rien). `jour` : le jour de Paris.
 */
function appliquer(def, etat, evt, jour) {
  const p = def.params || {};
  const e = Object.assign({}, etat || {});
  if (!evt || !evt.type) return null;
  switch (def.type) {
    case 'mesure': {
      const m = MESURES[p.mesure];
      const v = valeurDe(m, evt);
      if (v == null || !mieux(m, v, e.m)) return null;
      e.m = v;
      return e;
    }
    case 'score': {
      if (evt.type !== 'score' || evt.rk !== p.rk) return null;
      const v = Number(evt.v);
      if (!Number.isFinite(v)) return null;
      const mieux = e.m == null || (p.inverse ? v < e.m : v > e.m);
      if (!mieux) return null;
      e.m = v;
      return e;
    }
    case 'jours': {
      if (evt.type !== 'score' || !evt.challenge || !jour) return null;
      const j = Array.isArray(e.j) ? e.j.slice() : [];
      if (j.includes(jour)) return null;
      j.push(jour);
      e.j = j;
      return e;
    }
    case 'parties': {
      if (evt.type !== 'partie' || evt.jeu !== p.jeu) return null;
      e.c = (Number(e.c) || 0) + 1;
      return e;
    }
    case 'action': {
      if (evt.type !== 'action' || !(evt.action === p.action || (p.actions || []).includes(evt.action))) return null;
      e.c = (Number(e.c) || 0) + 1;
      return e;
    }
    case 'pari': {
      // Un Prunostic d'au moins `mise` kikooz (la mise totale de ce pari).
      if (evt.type !== 'pari' || !(Number(evt.mise) >= Number(p.mise)) || (Number(e.c) || 0) >= 1) return null;
      e.c = 1;
      return e;
    }
    case 'jeux': {
      // Des jeux différents au Challenge.
      if (evt.type !== 'score' || !evt.challenge || !evt.jeu) return null;
      const g = Array.isArray(e.g) ? e.g.slice() : [];
      if (g.includes(evt.jeu)) return null;
      g.push(evt.jeu);
      e.g = g;
      return e;
    }
    case 'mode': {
      if (evt.type !== 'mode' || evt.jeu !== p.jeu || evt.mode !== p.mode) return null;
      if (p.seuil !== undefined) {
        const v = Number(evt.v);
        if (!Number.isFinite(v) || (e.m != null && v <= e.m)) return null;
        e.m = v;
        return e;
      }
      e.c = (Number(e.c) || 0) + 1;
      return e;
    }
    case 'record': {
      if (evt.type !== 'mode' || evt.jeu !== p.jeu || evt.mode !== p.mode || !evt.record) return null;
      if ((Number(e.c) || 0) >= 1) return null;
      e.c = 1;
      e.m = Number(evt.v) || 0;
      return e;
    }
    default: return null;
  }
}

/**
 * Où en est la quête, pour l'affichage : la ligne de détail, la part faite
 * (0..1) et le compte « valeur / cible ».
 */
// `lang` : la langue de la ligne ; `periode` : 'signature' pour un contrat, qui
// ne compte que depuis qu'il est signé (« ton meilleur depuis la signature »).
function avancement(def, etat, lang, periode) {
  const p = def.params || {}, e = etat || {};
  const fait = estFaite(def, e);
  let valeur = 0, cible = 1, ligne = '';
  const unite = p.unite || ((def.type === 'mode' || def.type === 'record') ? (MODES[p.jeu + ':' + p.mode] || {}).unite : '') || 'points';
  const motUnite = tr(lang, 'quetes.uniteMot.' + unite, unite);
  // Les phrases « … cette semaine » ont leur pendant « … depuis la signature »
  // (le contrat), et « … depuis le défi » (un défi de Gromelin : DEFI_LIGNES).
  const sig = periode === 'signature', defi = periode === 'defi';
  const dit = (k, fr, frSig, prm) => (defi ? tr(lang, 'quetes.ligne.' + k + 'Defi', DEFI_LIGNES[k], prm)
    : tr(lang, 'quetes.ligne.' + k + (sig ? 'Signature' : ''), sig ? frSig : fr, prm));
  switch (def.type) {
    case 'mesure': {
      const m = MESURES[p.mesure];
      if (!m) break;
      cible = Number(p.seuil);
      valeur = e.m == null ? 0 : Number(e.m);
      if (m.unite === 'boss') {
        ligne = fait ? tr(lang, 'quetes.ligne.vaincu', 'vaincu')
          : dit('pasVaincu', 'pas encore vaincu cette semaine', 'pas encore vaincu depuis la signature');
        return { fait, valeur, cible, ligne, pc: fait ? 1 : 0 };
      }
      ligne = e.m == null ? dit('pasDeResultat', 'pas encore de résultat cette semaine', 'pas encore de résultat depuis la signature')
        : dit('meilleur', 'ton meilleur cette semaine : {v}', 'ton meilleur depuis la signature : {v}', { v: formater(m, e.m, lang) });
      const pc = e.m == null ? 0 : (m.inverse ? (e.m > 0 ? cible / e.m : 0) : e.m / cible);
      return { fait, valeur, cible, ligne, pc: fait ? 1 : Math.max(0, Math.min(0.99, pc)) };
    }
    case 'score':
    case 'mode':
      if (p.seuil !== undefined) {
        cible = p.seuil;
        valeur = e.m == null ? 0 : Number(e.m);
        ligne = e.m == null ? dit('pasDeResultat', 'pas encore de résultat cette semaine', 'pas encore de résultat depuis la signature')
          : dit('meilleurUnite', 'ton meilleur cette semaine : {v} {unite}', 'ton meilleur depuis la signature : {v} {unite}',
            { v: nombre(e.m, lang), unite: motUnite });
        const pc = e.m == null ? 0 : (p.inverse ? (e.m > 0 ? p.seuil / e.m : 0) : e.m / p.seuil);
        return { fait, valeur, cible, ligne, pc: fait ? 1 : Math.max(0, Math.min(0.99, pc)) };
      }
      cible = p.n; valeur = Math.min(p.n, Number(e.c) || 0);
      ligne = `${valeur} / ${cible}`;
      break;
    case 'jours':
      cible = p.n; valeur = Math.min(p.n, Array.isArray(e.j) ? e.j.length : 0);
      ligne = enFrancais(lang) ? `${valeur} / ${cible} jour${cible > 1 ? 's' : ''}`
        : FPI18n.pluriel(lang, 'quetes.ligne.jours', cible, { one: '{valeur} / {n} jour', other: '{valeur} / {n} jours' }, { valeur });
      break;
    case 'parties':
    case 'action':
      cible = p.n; valeur = Math.min(p.n, Number(e.c) || 0);
      ligne = `${valeur} / ${cible}`;
      break;
    case 'record':
      cible = 1; valeur = (Number(e.c) || 0) >= 1 ? 1 : 0;
      ligne = valeur ? tr(lang, 'quetes.ligne.recordBattu', 'record battu : {v} {unite}', { v: nombre(e.m, lang), unite: motUnite })
        : dit('pasBattu', 'pas encore battu cette semaine', 'pas encore battu depuis la signature');
      break;
    case 'pari':
      cible = 1; valeur = (Number(e.c) || 0) >= 1 ? 1 : 0;
      ligne = valeur ? tr(lang, 'quetes.ligne.pariPlace', 'Prunostic placé') : tr(lang, 'quetes.ligne.pasDePari', 'pas encore de Prunostic');
      break;
    case 'jeux':
      cible = p.n; valeur = Math.min(p.n, Array.isArray(e.g) ? e.g.length : 0);
      ligne = tr(lang, 'quetes.ligne.jeux', '{valeur} / {cible} jeux', { valeur, cible });
      break;
    default: break;
  }
  return { fait, valeur, cible, ligne, pc: fait ? 1 : Math.max(0, Math.min(0.99, valeur / cible)) };
}

/** Une déclaration de mode est-elle recevable ? Rend { jeu, mode, v } ou null. */
function modeRecevable(jeu, mode, v) {
  const def = MODES[String(jeu) + ':' + String(mode)];
  const n = Number(v);
  if (!def || !Number.isFinite(n) || n < 0 || n > def.max) return null;
  return { jeu: String(jeu), mode: String(mode), v: n };
}

/** Les repères d'une mesure, mis en forme pour l'admin. */
function reperes(m) {
  return ((m && m.reperes) || []).map((r) => ({ nom: r.nom, v: r.v, texte: formater(m, r.v) }));
}
/**
 * Le calibrage : les meilleurs résultats de chaque joueur (une valeur par
 * joueur), et un seuil — combien l'atteignent, et où il se situe.
 */
function calibrer(m, valeurs, seuil) {
  const v = (valeurs || []).map(Number).filter(Number.isFinite).sort((a, b) => (m.inverse ? a - b : b - a));
  if (!v.length) return { joueurs: 0, texte: 'Aucun résultat connu pour cette mesure.' };
  const rang = (q) => v[Math.min(v.length - 1, Math.floor(q * v.length))];
  const res = { joueurs: v.length, meilleur: v[0], top10: rang(0.1), top25: rang(0.25), mediane: rang(0.5) };
  const f = (x) => formater(m, x);
  let texte = `${v.length} joueur(s) · meilleur ${f(res.meilleur)} · top 10 % ${f(res.top10)} · top 25 % ${f(res.top25)} · médiane ${f(res.mediane)}`;
  if (Number(seuil) > 0) {
    res.atteint = v.filter((x) => atteint(m, x, Number(seuil))).length;
    texte += ` — ${f(seuil)} : atteint par ${res.atteint} (${Math.round(100 * res.atteint / v.length)} %)`;
  }
  res.texte = texte;
  return res;
}

// ── Gromelin parle ───────────────────────────────────────────────────────────
// Ses répliques, choisies au hasard (le serveur passe son tirage). Le texte est
// du HTML simple : `<em>` pour ce qui compte ; tout ce qui vient d'ailleurs
// (titres, nombres) est échappé par l'appelant.
//
// DANS LA LANGUE DU JOUEUR : le français est ici ; une autre langue a, pour
// chaque réplique, celle du même rang dans son dictionnaire
// (`gromelin.parole.<clé>.<rang>`, i18n-serveur/en/gromelin.js — même ton
// bougon, pas du mot à mot). Le tirage est le même dans toutes les langues ;
// une réplique sans traduction reste en français.

const PAROLES = {
  semaine: [
    '<em>Grumpf.</em> Encore toi ? Bon. Nouvelle semaine, nouvelles quêtes : {n}, pas une de plus. Et que ça saute.',
    'Lundi. Je déteste les lundis. Tiens, voilà tes {n} quêtes de la semaine. Ne traîne pas.',
    '<em>Grumpf.</em> T’as l’air reposé, ça ne va pas durer : {n} quêtes t’attendent. Dimanche minuit, dernier délai.',
  ],
  faite: [
    '« {titre} » : c’est fait. Pas mal, pour un Frutiz. <em>{gain} kikooz</em>, comme convenu.',
    '« {titre} » ? Fait. J’aurais fait mieux, mais bon. <em>{gain} kikooz</em> pour toi.',
    'Bon. « {titre} », c’est réglé. Voilà tes <em>{gain} kikooz</em>. Ne les dépense pas tous au même endroit.',
  ],
  reste: [
    'Il te reste {reste} quête{s}. <em>Dimanche minuit</em>, pas une minute de plus.',
    '{reste} quête{s} à faire. Qu’est-ce que tu attends ? Que je les fasse à ta place ?',
    '<em>Grumpf.</em> Encore {reste} quête{s}. Le temps file, et moi je n’ai pas que ça à faire.',
  ],
  fini: [
    'Tout est fait. Je n’ai plus rien pour toi. <em>Reviens lundi.</em> Grumpf.',
    'Tout est coché. Ne crois pas que je sois impressionné. <em>Reviens lundi.</em>',
  ],
  rien: [
    'Pas de quêtes cette semaine. Profites-en, ça ne durera pas.',
  ],
  // Une semaine neuve, des quêtes taillées sur ses scores.
  semainePerso: [
    'Lundi. J’ai épluché tes scores, <em>grumpf</em>. Voilà {n} quêtes taillées pour toi : ni trop dures, ni trop faciles. Au travail.',
    '<em>Grumpf.</em> J’ai regardé ce que tu vaux vraiment. {n} quêtes à ta mesure cette semaine. Pas d’excuse.',
    'Nouvelle semaine. {n} quêtes, faites sur mesure d’après tes propres scores. Ne me déçois pas.',
  ],
  // Pas assez joué pour qu'on le connaisse : des quêtes faciles, pour commencer.
  inconnu: [
    'Je ne te connais pas encore. Joue au <em>Challenge</em> quelques jours, et lundi prochain je taillerai tes quêtes sur tes propres scores.',
  ],
  // L'échange de la semaine.
  echange: [
    'Bon. Puisque tu insistes : « {titre} » à la place. Et c’est la dernière fois cette semaine.',
    '<em>Grumpf.</em> Changée. « {titre} », et pas de réclamation.',
  ],
  // Une mise à prix ouverte dans un jeu où il excelle.
  prime: [
    'Toi qui joues si bien : le record de <em>{nom}</em> est à {tenant}. Bats-le, et je te verse <em>{gain} kikooz</em>.',
  ],
  // Une bricole confiée au salon, pas encore faite.
  bricole: [
    'Au salon, je t’ai confié une bricole : « {titre} ». <em>{gain} kikooz</em> si c’est fait avant dimanche minuit. Ne traîne pas.',
    '<em>Grumpf.</em> Tu te souviens de la bricole ? « {titre} ». <em>{gain} kikooz</em>, dimanche minuit dernier délai.',
  ],
  // Le contrat de la semaine, proposé et pas encore signé.
  contrat: [
    'Et pour toi, j’ai préparé un <em>contrat</em>. Taillé sur tes propres scores, pas sur ceux des autres. Choisis-en un, signe, et au travail.',
    'J’ai regardé tes scores. <em>Grumpf.</em> Je t’ai préparé trois contrats à ta mesure. Un seul, tu signes, et après on n’en parle plus.',
  ],
  contratSigne: [
    'Signé. Je garde ça au chaud. Seuls les résultats <em>à partir de maintenant</em> comptent, alors file.',
  ],
  // Un défi lancé depuis la loge (catalogueDefis), pas encore vu.
  defi: [
    'J’ai un défi pour toi, rien que pour toi : « {titre} », jusqu’au {jour} inclus. <em>{gain} kikooz</em> si tu y arrives. Seuls tes résultats <em>à partir de maintenant</em> comptent.',
    '<em>Grumpf.</em> Je t’ai lancé un défi : « {titre} ». Tu as jusqu’au {jour}. <em>{gain} kikooz</em> à la clé — ne me fais pas regretter.',
  ],
  defiReussi: [
    'Défi relevé : « {titre} ». Je n’y croyais pas. <em>{gain} kikooz</em>, comme promis.',
    '« {titre} » ? Relevé. <em>Grumpf.</em> Voilà tes <em>{gain} kikooz</em>. Ne t’habitue pas.',
  ],
  defiRate: [
    '« {titre} » : le temps est passé. Tant pis. Je t’en lancerai peut-être un autre… si je suis de bonne humeur.',
  ],
  defiRetire: [
    'J’ai retiré mon défi « {titre} ». Ne me demande pas pourquoi. <em>Grumpf.</em>',
  ],
};
function parole(cle, vars, alea, lang) {
  const l = PAROLES[cle] || [''];
  const i = Math.floor((alea || Math.random)() * l.length) % l.length;
  const t = l[i];
  const k = `gromelin.parole.${cle}.${i}`;
  if (lang && lang !== 'fr' && FPI18n.possede(lang, k)) return FPI18n.traduire(lang, k, t, vars || {});
  return t.replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] !== undefined ? String(vars[k]) : ''));
}

// ── Les quêtes individuelles : taillées sur les scores de chacun ─────────────
/*
 * Chaque lundi, Gromelin taille pour chaque joueur SES quêtes de la semaine,
 * calées sur ses propres résultats des semaines passées (le meilleur de
 * chaque jour, au Challenge, tel que le serveur l'a archivé), dans les jeux
 * qu'il pratique vraiment :
 *
 *   facile    : son niveau habituel   — la médiane de ses meilleurs du jour ;
 *   moyenne   : ses bons jours        — le meilleur quart ;
 *   difficile : battre son record de la période (strictement).
 *
 * Seuls les jeux joués au moins `minJours` jours sur la fenêtre comptent : sur
 * deux parties, on ne sait rien de quelqu'un. Les cibles s'arrondissent dans
 * le sens du joueur (vers le bas pour un score, vers le haut pour un temps).
 * La même lecture sert au CONTRAT (trois propositions, une à signer), gardé
 * en réserve.
 */
const MESURES_PERSO = ['swapou-challenge', 'snake-challenge', 'kaluga-grappe', 'kaluga-freestyle', 'mb2-challenge-salles',
  'minipixiz-arbre', 'miniwave-challenge', 'minifever-arcade1', 'minifever-arcade2', 'minifever-arcade3',
  'corridor-challenge', 'utopiz-defi'];
for (const k of MESURES_PERSO) MESURES[k].perso = true;

function pas(v) { const a = Math.abs(v); return a >= 10000 ? 100 : a >= 1000 ? 50 : a >= 100 ? 10 : 1; }
/** Une cible ronde, arrondie dans le sens du joueur. */
function arrondir(m, v) {
  if (m.unite === 'temps') { const q = m.base === 'cs' ? 50 : 500; return Math.ceil(v / q) * q; }
  const p = m.unite === 'points' ? pas(v) : 1;
  return m.inverse ? Math.ceil(v / p) * p : Math.max(p, Math.floor(v / p) * p);
}
function quantile(tries, q) { return tries[Math.min(tries.length - 1, Math.floor(q * tries.length))]; }
/** Le cran d'une cible : le pas de son arrondi (cf. arrondir). */
function pasCible(m, v) {
  if (m.unite === 'temps') return m.base === 'cs' ? 50 : 500;
  return m.unite === 'points' ? pas(v) : 1;
}

// Les mesures assez jouées, des plus pratiquées aux moins pratiquées.
function candidats(historique, rnd, minJours) {
  const cands = [];
  for (const [cle, valeurs] of Object.entries(historique || {})) {
    const m = MESURES[cle];
    const v = (valeurs || []).map(Number).filter(Number.isFinite);
    if (!m || !m.perso || v.length < minJours) continue;
    // du meilleur au moins bon
    const tries = v.slice().sort((a, b) => (m.inverse ? a - b : b - a));
    cands.push({ m, jours: v.length, tries, tirage: rnd() });
  }
  return cands.sort((a, b) => b.jours - a.jours || a.tirage - b.tirage);
}
// La cible d'une mesure à un niveau ; `deja` : les cibles déjà posées (une
// moyenne ne redit pas la facile de la même mesure).
function cible(c, niveau, deja) {
  const { m, tries, jours } = c;
  const record = tries[0];
  const haut = quantile(tries, 0.25);
  const mediane = quantile(tries, 0.5);
  if (niveau === 'difficile') {
    // Déjà au plafond (100 % des salles) : on vise d'y revenir.
    if (m.plafond != null && !m.inverse && record >= m.plafond) return { niveau, mesure: m.cle, seuil: m.plafond, strict: false, jours, repere: { record } };
    return { niveau, mesure: m.cle, seuil: record, strict: true, jours, repere: { record } };
  }
  let seuil = arrondir(m, niveau === 'facile' ? mediane : haut);
  if (niveau === 'moyenne' && (deja || []).some((x) => x.niveau === 'facile' && x.mesure === m.cle && x.seuil === seuil)) seuil = arrondir(m, record);
  return { niveau, mesure: m.cle, seuil, strict: false, jours, repere: { mediane, haut, record } };
}
function melanger(l, rnd) {
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}

/**
 * Les quêtes individuelles d'un joueur, autant que la composition en demande
 * (2 faciles, 2 moyennes, 1 difficile par défaut) — moins s'il joue peu : une
 * mesure ne revient jamais deux fois au même niveau.
 * @param {{ [cle]: number[] }} historique — par mesure, le meilleur de chaque jour joué
 * @param {() => number} alea — semé par le joueur et la semaine
 * @returns {Array<{ niveau, mesure, seuil, strict, jours, repere }>}
 */
function proposerPerso(historique, alea, options) {
  const o = options || {};
  const minJours = o.minJours || REGLAGES_DEFAUT.individuelles.minJours;
  const compo = o.composition || REGLAGES_DEFAUT.composition;
  const rnd = alea || Math.random;
  const cands = candidats(historique, rnd, minJours);
  if (!cands.length) return [];
  const places = [];
  for (const niveau of NIVEAUX) for (let i = 0; i < (Number(compo[niveau]) || 0); i++) places.push(niveau);
  // Un jeu à la fois (le plus pratiqué d'abord), puis ses autres mesures.
  const parJeu = [], autres = [];
  for (const c of cands) (parJeu.some((x) => x.m.jeu === c.m.jeu) ? autres : parJeu).push(c);
  const retenues = melanger(parJeu.concat(autres).slice(0, places.length), rnd);
  const props = [];
  places.forEach((niveau, k) => {
    for (let t = 0; t < retenues.length; t++) {
      const c = retenues[(k + t) % retenues.length];
      if (props.some((x) => x.mesure === c.m.cle && x.niveau === niveau)) continue;
      const p = cible(c, niveau, props);
      if (props.some((x) => x.mesure === p.mesure && x.seuil === p.seuil && x.strict === p.strict)) continue;
      props.push(p);
      return;
    }
  });
  return props;
}

/** La définition de quête d'une cible taillée pour un joueur. */
function definitionPerso(prop, id) {
  const m = MESURES[prop && prop.mesure];
  if (!m) return null;
  // (Le titre « bats ton record » d'une cible stricte se déduit de `strict` ;
  // la ligne de détail, de `rendu` — voir titre et detailRendu.)
  const r = prop.repere || {};
  const rendu = prop.niveau === 'facile' ? { forme: 'perso', niveau: 'facile', jours: prop.jours }
    : prop.niveau === 'moyenne' ? { forme: 'perso', niveau: 'moyenne', mediane: r.mediane }
      : { forme: 'perso', niveau: prop.niveau };
  return { id: String(id), niveau: prop.niveau, type: 'mesure', etiquette: m.jeu, famille: m.cle, taillee: true,
    params: { mesure: m.cle, seuil: prop.seuil, strict: !!prop.strict }, rendu };
}

/** Le contrat (en réserve) : trois propositions, une par niveau et par jeu. */
function proposerContrat(historique, alea, options) {
  const minJours = (options && options.minJours) || REGLAGES_DEFAUT.individuelles.minJours;
  const rnd = alea || Math.random;
  const cands = candidats(historique, rnd, minJours);
  const parJeu = [];
  for (const c of cands) if (!parJeu.some((x) => x.m.jeu === c.m.jeu)) parJeu.push(c);
  if (!parJeu.length) return [];
  const choix = melanger(parJeu.slice(0, 3), rnd);
  const props = [];
  NIVEAUX.forEach((niveau, i) => props.push(cible(choix[i % choix.length], niveau, props)));
  return props;
}
/** La définition de quête d'une proposition signée (id « contrat »). */
function definitionContrat(prop) {
  const d = definitionPerso(prop, 'contrat');
  return d && Object.assign(d, { contrat: true });
}

// ── Le modèle des paliers (v2) ──────────────────────────────────────────────
/*
 * POURQUOI. Caler les cibles sur le seul historique du joueur avait deux
 * travers : « battre son record » est d'autant plus dur qu'on a joué (le
 * meilleur jour sur cinquante contre le meilleur sur trois), et tout se payait
 * pareil, quel que soit le niveau visé.
 *
 * LES PALIERS DU PARC. Chaque lundi, pour chaque mesure, on prend les meilleurs
 * du jour de TOUT le parc sur la fenêtre, et l'on pose cinq paliers : Bronze
 * (la moitié du parc l'atteint), Argent (30 %), Or (15 %), Platine (5 %),
 * Légende (1 %). L'admin peut retoucher chacun.
 *
 * LE NIVEAU D'UN JOUEUR dans un jeu : le palier qu'atteint son résultat
 * habituel (la médiane de ses meilleurs du jour). Il dit ce qu'on lui montre
 * (son niveau, les exploits qu'on lui propose) ; le nombre de jours joués n'y
 * change rien.
 *
 * LES CIBLES DE SES QUÊTES sont à SA mesure (retours de novembre 2026 : « ça
 * analyse les scores de tout le parc, mais ce n'est pas censé être ajusté à
 * notre niveau ? » — 263 400 à Frutisnake pour qui n'a jamais dépassé 500,
 * 21 800 à Kaluga pour qui plafonne à 19 000). Chaque niveau a une cible
 * TIRÉE DE SES PROPRES JOURS sur la fenêtre :
 *   facile     son score habituel (la médiane de ses meilleurs du jour) ;
 *   moyenne    ses bons jours (un sur quatre), au moins un cran au-dessus de
 *              la facile, au plus son habituel × `pas.moyenne` (1,25) ;
 *   difficile  son meilleur de la fenêtre, au moins un cran au-dessus de la
 *              moyenne, au plus son habituel × `pas.difficile` (1,5) — un
 *              jour de chance ne fait pas une cible.
 * Le parc garde deux rôles. Il PAIE (la paie suit le palier qu'atteint la
 * cible, ci-dessous). Et il ADOUCIT : quand la cible du parc d'un niveau (ce
 * qu'atteignent 55 %, 25 %, 12,5 % des joueurs, réglage `parts`) est plus
 * facile que la sienne, c'est elle qu'il reçoit. Jamais plus dure : personne
 * ne se voit demander ce qu'il n'a jamais approché.
 *
 * LE PLAFOND (plafondDe) : aucune cible ne dépasse ce qu'on peut faire en UNE
 * partie — le maximum théorique de la mesure quand le jeu en a un (cent
 * épreuves en arcade difficile de Mini-Fever), sinon le record du parc sur la
 * fenêtre. Sans lui, le pas d'un joueur de Mini-Fever habitué à 83 épreuves
 * sur 100 lui demandait d'en remporter 83 × 1,5 = 124.
 *
 * LA PAIE suit le palier (Bronze 5 … Légende 25), et chacun reçoit des quêtes
 * jusqu'à un BUDGET de kikooz possibles : un débutant en a davantage, plus
 * douces ; un expert moins, plus dures. Plus une DÉCOUVERTE (un jeu qu'il n'a
 * pas joué de la fenêtre : y jouer trois parties — on ne sait rien de son
 * niveau, on ne lui demande pas un score) et, pour qui débute, les PREMIERS
 * PAS (une fois dans sa vie : le forum, un Prunostic, trois jeux du Challenge).
 */

/*
 * LES REPÈRES CONNUS : ce que le parc sait de ses jeux, par l'expérience des
 * joueurs — posés sous les paliers calculés (le calcul les remplit, l'admin
 * les retouche). À Swapou, 10 000 est facile, 20 000 moyen, 25 000 dur, et
 * 30 000 vaut souvent une médaille ; au-delà, c'est le haut du panier (la
 * Légende reste calculée).
 */
const PALIERS_CONNUS = {
  'swapou-challenge': { bronze: 10000, argent: 20000, or: 25000, platine: 30000 },
};

/**
 * Les paliers d'une mesure, d'après le SCORE HABITUEL de chacun : un joueur,
 * une voix — sa médiane sur la fenêtre —, et non ses journées une à une, sans
 * quoi l'habitué qui joue tous les jours à 25 000 pèse vingt-huit fois le
 * joueur du dimanche, et le Bronze s'envole. `joueurs` : les meilleurs du jour
 * de chaque joueur, [[…], […]] (un tableau plat vaut un joueur par valeur).
 */
function paliersDe(m, joueurs, options) {
  const o = options || {};
  const listes = (joueurs || []).map((j) => (Array.isArray(j) ? j : [j]).map(Number).filter(Number.isFinite)).filter((j) => j.length);
  const nValeurs = listes.reduce((n, j) => n + j.length, 0);
  if (!m || nValeurs < (o.minValeurs || 20) || listes.length < (o.minJoueurs || 4)) return null;
  const v = listes.map((j) => quantile(j.slice().sort((a, b) => (m.inverse ? a - b : b - a)), 0.5));
  const tries = v.sort((a, b) => (m.inverse ? a - b : b - a));
  const au = (part) => tries[Math.min(tries.length - 1, Math.max(0, Math.ceil(part * tries.length) - 1))];
  const r = {};
  // Le record du parc sur la fenêtre : la meilleure journée de tous (pas une médiane).
  let record = null;
  for (const j of listes) for (const x of j) if (record == null || mieux(m, x, record)) record = x;
  r.record = record;
  const borne = (x) => borner(m, x, r).seuil;
  for (const k of PALIERS) r[k] = borne(arrondir(m, au(PALIER_PART[k])));
  r.decouverte = borne(arrondir(m, au(DECOUVERTE_PART)));
  // Les cibles des trois niveaux de quête : la part du parc qui les atteint.
  const parts = partsNormalisees(o.parts, REGLAGES_DEFAUT.paliers.parts);
  for (const k of NIVEAUX) r[k] = borne(arrondir(m, au(parts[k])));
  return r;
}
/**
 * LE PLAFOND d'une mesure : le plus haut qu'on puisse viser en UNE partie —
 * son maximum théorique s'il existe (`m.plafond`), sinon le record du parc
 * (`P.record`, arrondi dans le sens du joueur : jamais au-delà du record).
 * Null : rien ne borne (une mesure sans maximum, un parc sans record).
 */
function plafondDe(m, P) {
  if (!m) return null;
  if (m.plafond != null) return m.plafond;
  const rec = P && Number(P.record);
  return P && P.record != null && Number.isFinite(rec) ? arrondir(m, rec) : null;
}
/** Une cible ramenée sous le plafond : { seuil, borne: 'max'|'record'|null }. */
function borner(m, seuil, P) {
  const plafond = plafondDe(m, P);
  if (seuil == null || plafond == null || !atteint(m, seuil, plafond, true)) return { seuil, borne: null };
  return { seuil: plafond, borne: m.plafond != null ? 'max' : 'record' };
}
/** La cible de la mesure dépasse-t-elle son maximum théorique ? (les retouches de l'admin) */
function horsPlafond(m, seuil) {
  return !!m && m.plafond != null && !m.inverse && Number(seuil) > m.plafond;
}
const BORNE_TEXTE = { max: 'le maximum possible en une partie', record: 'le record du parc' };
/**
 * LE RATTRAPAGE d'une quête taillée avant le plafond : une cible au-delà de ce
 * qu'une partie permet (« 124 épreuves » sur 100) est ramenée au plafond. Le
 * gain promis ne bouge pas, l'avancement non plus (même id, même mesure) : le
 * meilleur de la semaine qui atteint désormais la cible fait la quête. Rend la
 * définition corrigée (une copie), ou null s'il n'y a rien à corriger.
 */
function rattraper(def, P) {
  if (!def || def.type !== 'mesure' || !def.params) return null;
  const m = MESURES[def.params.mesure];
  const plafond = plafondDe(m, P);
  if (plafond == null) return null;
  const s = Number(def.params.seuil);
  if (!Number.isFinite(s)) return null;
  // Battre strictement une cible égale au maximum théorique : impossible aussi.
  const impossible = atteint(m, s, plafond, true) || (!!def.params.strict && m.plafond != null && atteint(m, s, plafond));
  if (!impossible) return null;
  const neuf = JSON.parse(JSON.stringify(def));
  neuf.params.seuil = plafond;
  if (neuf.params.strict) { neuf.params.strict = false; delete neuf.titre; }
  neuf.rattrapee = { de: s };
  delete neuf.detail;
  neuf.rendu = { forme: 'corrigee', borne: m.plafond != null ? 'max' : 'record' };
  return neuf;
}
/** Le même rattrapage pour une proposition gardée en réserve (l'échange). */
/*
 * LES MESURES REMPLACÉES. Un mode retiré d'un jeu (l'arcade facile de Mini-Fever, décembre
 * 2026) ne peut plus se jouer : une quête EN COURS qui le demandait passe au mode qui le
 * remplace — même id, même gain, même cible (bornée au maximum du nouveau mode). Son
 * avancement, lui, ne vaut plus : c'était celui de l'autre mode (au serveur de l'oublier).
 * Rend la définition basculée (une copie), ou null s'il n'y a rien à basculer. Idempotent.
 */
const MESURES_REMPLACEES = { 'minifever-arcade0': 'minifever-arcade1' };
function remplacer(def) {
  if (!def || def.type !== 'mesure' || !def.params) return null;
  const de = def.params.mesure, vers = MESURES_REMPLACEES[de];
  const m = MESURES[vers];
  if (!m) return null;
  const neuf = JSON.parse(JSON.stringify(def));
  neuf.params.mesure = vers;
  if (neuf.famille === de) neuf.famille = vers;
  const s = Number(neuf.params.seuil);
  if (m.plafond != null && Number.isFinite(s) && s > m.plafond) neuf.params.seuil = m.plafond;
  // « Bats ton record » parlait du record de l'ancien mode : la cible se lit telle quelle.
  if (neuf.params.strict) neuf.params.strict = false;
  if (!neuf.perso) delete neuf.titre;
  delete neuf.detail;
  delete neuf.rendu;
  neuf.remplacee = { de };
  return neuf;
}
/** La même bascule pour une quête en réserve, une proposition de contrat ou un défi (leur `mesure`). */
function remplacerSpec(spec) {
  const vers = spec && MESURES_REMPLACEES[spec.mesure];
  if (!vers) return null;
  const neuf = Object.assign({}, spec, { mesure: vers });
  const m = MESURES[vers], s = Number(neuf.seuil);
  if (m.plafond != null && Number.isFinite(s) && s > m.plafond) neuf.seuil = m.plafond;
  if ('part' in neuf) neuf.part = null;
  if ('parc' in neuf) neuf.parc = false;
  if ('strict' in neuf) neuf.strict = false;
  return neuf;
}
function rattraperSpec(spec, P) {
  if (!spec || !spec.mesure || spec.seuil == null) return null;
  const m = MESURES[spec.mesure];
  const b = borner(m, Number(spec.seuil), P);
  if (!b.borne) return null;
  return Object.assign({}, spec, { seuil: b.seuil, borne: b.borne, part: null, parc: false });
}
/** Le palier qu'atteint une valeur (index dans PALIERS), -1 sous le Bronze. */
function palierAtteint(m, paliers, v) {
  let k = -1;
  PALIERS.forEach((nom, i) => { if (paliers && paliers[nom] != null && atteint(m, v, paliers[nom])) k = i; });
  return k;
}
// La mesure qui représente un jeu pour une découverte (la première de la liste).
function mesurePrincipale(jeu) { return MESURES_PERSO.find((k) => MESURES[k].jeu === jeu); }

// Leurs textes (titre, détail), rendus à la lecture : `{mise}` la mise du
// premier Prunostic.
const PREMIERS_PAS_TEXTES = {
  'pas-forum': { titre: 'Écris ton premier message sur le forum', detail: 'Premiers pas · un sujet ou une réponse, où tu veux' },
  'pas-prunostic': { titre: 'Place un Prunostic d’au moins {mise} kikooz', detail: 'Premiers pas · sur un match du tournoi ou sur le Challenge de demain' },
  'pas-jeux': { titre: 'Joue à trois jeux différents au Challenge', detail: 'Premiers pas · un score dans trois jeux du Challenge' },
};
// Ceux d'une découverte : `{groupe}` le jeu, `{nombre}` les parties en lettres.
const DECOUVERTE_TEXTES = {
  titre: 'Découvre {groupe} : joue {nombre} parties',
  detail: 'Découverte · {groupe} — un jeu que tu n’as pas joué ces dernières semaines',
};
const PREMIERS_PAS = {
  'pas-forum': { genre: 'premierspas', cle: 'pas-forum' },
  'pas-prunostic': { genre: 'premierspas', cle: 'pas-prunostic' },
  'pas-jeux': { genre: 'premierspas', cle: 'pas-jeux' },
};

/*
 * LA VIE DU PARC ET LES EXPLOITS — les quêtes qui ne sont pas des scores.
 * Une activité se fait en passant du temps sur le site (forum, salons,
 * Prunostics, Challenge) ; un exploit est un coup d'éclat (un podium, la
 * Question à 60 kikooz, un record à Kaluga). `min` : le palier qu'il faut
 * avoir atteint dans au moins un jeu pour se voir proposer l'exploit.
 * `sauf` : le premier pas qui fait déjà la même chose (pas de doublon).
 */
const PARC = {
  'parc-forum': { sorte: 'activite', palier: 'bronze', type: 'action', etiquette: 'forum', params: { action: 'forumPost', n: 3 }, sauf: 'pas-forum',
    titre: 'Réponds à trois messages sur le forum', detail: 'Vie du parc · trois réponses, dans les sujets de ton choix' },
  'parc-sujet': { sorte: 'activite', palier: 'argent', type: 'action', etiquette: 'forum', params: { action: 'forumTopic', n: 1 }, sauf: 'pas-forum',
    titre: 'Ouvre un nouveau sujet sur le forum', detail: 'Vie du parc · une question, une idée, le récit d’une partie…' },
  'parc-salons': { sorte: 'activite', palier: 'bronze', type: 'action', etiquette: 'salons', params: { action: 'chatMsg', n: 15 },
    titre: 'Papote dans les salons : quinze messages', detail: 'Vie du parc · dans le salon de ton choix' },
  'parc-prunostics': { sorte: 'activite', palier: 'bronze', type: 'action', etiquette: 'prunostics', params: { action: 'pari', n: 2 }, sauf: 'pas-prunostic',
    titre: 'Place deux Prunostics', detail: 'Vie du parc · sur un match du tournoi ou sur le Challenge de demain' },
  'parc-assidu': { sorte: 'activite', palier: 'argent', type: 'jours', etiquette: 'challenge', params: { n: 4 }, sauf: 'pas-jeux',
    titre: 'Joue au Challenge quatre jours cette semaine', detail: 'Vie du parc · un score dans la journée suffit' },
  'exploit-podium': { sorte: 'exploit', palier: 'platine', type: 'action', etiquette: 'challenge', params: { action: 'medaille', n: 1 }, min: 'or',
    titre: 'Monte sur le podium d’un Challenge', detail: 'Exploit · une médaille d’or, d’argent ou de bronze, versée au changement de jour' },
  'exploit-question': { sorte: 'exploit', palier: 'or', type: 'action', etiquette: 'kiloute', params: { action: 'kiloute', n: 1 },
    titre: 'Remporte une Question à 60 kikooz', detail: 'Exploit · tous les soirs à 19 h, dans les salons' },
  'exploit-vers': { sorte: 'exploit', palier: 'argent', type: 'record', etiquette: 'kaluga', params: { jeu: 'kaluga', mode: 'epreuve0' },
    titre: 'Bats ton record au lancer de vers', detail: 'Exploit · Kaluga, épreuve olympique' },
  'exploit-grenouille': { sorte: 'exploit', palier: 'argent', type: 'record', etiquette: 'kaluga', params: { jeu: 'kaluga', mode: 'epreuve6' },
    titre: 'Bats ton record à la course de grenouille', detail: 'Exploit · Kaluga, épreuve olympique' },
};
// Le niveau d'une quête de la vie du parc (pour l'échange : même niveau d'abord).
const PARC_NIVEAU = { bronze: 'facile', argent: 'moyenne', or: 'difficile', platine: 'difficile', legende: 'difficile' };

/*
 * LES BRICOLES DE GROMELIN — la quête de plus qu'il confie au salon.
 *
 * Quatre fois par jour, Gromelin passe au salon des animations et confie à un
 * joueur présent une quête supplémentaire, hors de ses quêtes de la semaine :
 * une bricole, vite faite, qui tient à la vie du parc plutôt qu'à un jeu
 * (papoter, écrire au forum, un Prunostic, un score au Challenge, deux jeux
 * différents) — et deux fois sur sept, une partie d'un jeu. Elle se paie
 * comme une quête de bronze et finit avec la semaine. On ne confie jamais une
 * bricole du coin (l'étiquette) d'une quête que le joueur a déjà en main.
 */
const GROMELIN = {
  'grom-salons': { type: 'action', etiquette: 'salons', params: { action: 'chatMsg', n: 5 },
    titre: 'Papote dans les salons : cinq messages', detail: 'Une bricole de Gromelin · dans le salon de ton choix' },
  'grom-forum': { type: 'action', etiquette: 'forum', params: { actions: ['forumPost', 'forumTopic'], n: 1 },
    titre: 'Écris un message sur le forum', detail: 'Une bricole de Gromelin · un sujet ou une réponse, où tu veux' },
  'grom-prunostic': { type: 'action', etiquette: 'prunostics', params: { action: 'pari', n: 1 },
    titre: 'Place un Prunostic', detail: 'Une bricole de Gromelin · sur un match du tournoi ou sur le Challenge de demain' },
  'grom-challenge': { type: 'jours', etiquette: 'challenge', params: { n: 1 },
    titre: 'Fais un score au Challenge', detail: 'Une bricole de Gromelin · n’importe quel jeu, un score classé suffit' },
  'grom-deux-jeux': { type: 'jeux', etiquette: 'challenge', params: { n: 2 },
    titre: 'Joue à deux jeux différents au Challenge', detail: 'Une bricole de Gromelin · un score dans deux jeux du Challenge' },
  'grom-course': { type: 'parties', etiquette: 'bkiwi', params: { jeu: 'bkiwi', n: 1 },
    titre: 'Fais une course de Burning Kiwi', detail: 'Une bricole de Gromelin · au Challenge ou en ligne' },
  'grom-swapou': { type: 'parties', etiquette: 'swapou2', params: { jeu: 'swapou2', n: 1 },
    titre: 'Joue une partie de Swapou', detail: 'Une bricole de Gromelin · au Challenge' },
};
/*
 * LE DÉFI AU DOIGT — une quête de plus chaque semaine, pour donner envie de
 * jouer à Burning Kiwi sur téléphone. Un circuit (tiré pour le joueur et la
 * semaine), et un temps : le record absolu du parc sur ce circuit plus
 * `ecart` secondes, arrondi à la seconde supérieure — au doigt, c'est déjà
 * une prouesse. Comme les bricoles, elle vient en plus : elle ne retient pas
 * le bonus de la semaine et ne s'échange pas. `record` : le record du parc au
 * moment du tirage (ms), `tenant` son nom affiché.
 */
function definitionDoigt(piste, record, ecart, id, gain, palier, tenant) {
  const m = MESURES['bkiwi-doigt' + piste];
  if (!m || !(Number(record) > 0)) return null;
  const seuil = Math.ceil((Number(record) + Number(ecart) * 1000) / 1000) * 1000;
  return { id: String(id), niveau: 'difficile', palier: palier || 'or', gain: Number(gain) || 0, v2: true, doigt: true,
    type: 'mesure', etiquette: 'bkiwi', famille: m.cle, params: { mesure: m.cle, seuil },
    rendu: { forme: 'doigt', tenant: tenant || '' }, record: Number(record) };
}

/** La bricole, en quête : `marque` = { jour, at }, le passage qui l'a confiée. */
function definitionGromelin(cle, id, gain, marque) {
  const x = GROMELIN[cle];
  if (!x) return null;
  return { id: String(id), niveau: 'facile', palier: 'bronze', gain: Number(gain) || 0, v2: true,
    gromelin: Object.assign({ cle }, marque || {}),
    type: x.type, etiquette: x.etiquette, famille: cle, params: Object.assign({}, x.params) };
}
/** Laquelle confier : d'un coin absent des quêtes en main (`defs`), au hasard ; à défaut, n'importe laquelle. */
function bricole(defs, alea) {
  const pris = new Set((defs || []).map((d) => d && d.etiquette));
  const toutes = Object.keys(GROMELIN);
  const libres = toutes.filter((k) => !pris.has(GROMELIN[k].etiquette));
  const choix = libres.length ? libres : toutes;
  return choix[Math.floor((alea || Math.random)() * choix.length) % choix.length];
}

/**
 * Les quêtes d'un joueur au modèle des paliers.
 * @param {object} entree
 *   historique   { mesure: [ses meilleurs du jour] } sur la fenêtre
 *   paliers      { mesure: { bronze, …, legende, decouverte } } (null : mesure sans repères)
 *   premiersPas  les premiers pas qui lui restent (ids), [] s'il n'est pas débutant
 * @param {() => number} alea
 * @param {object} options  minJours, budget, maxQuetes, gains, decouverte
 * @returns {{ quetes: spec[], reserve: spec[], niveaux: { mesure: palier } }}
 *   spec : { genre: 'palier'|'decouverte'|'premierspas', mesure, palier, seuil, niveau, jours, gain }
 */
function proposerV2(entree, alea, options) {
  const o = Object.assign({}, REGLAGES_DEFAUT.paliers, { minJours: REGLAGES_DEFAUT.individuelles.minJours }, options || {});
  const rnd = alea || Math.random;
  const gains = o.gains || REGLAGES_DEFAUT.paliers.gains;
  const E = entree || {};
  const paliers = E.paliers || {};
  // Les mesures qu'il pratique, avec des repères : les plus jouées d'abord.
  const cands = candidats(E.historique, rnd, o.minJours).filter((c) => paliers[c.m.cle]);
  const parJeu = [], autres = [];
  for (const c of cands) (parJeu.some((x) => x.m.jeu === c.m.jeu) ? autres : parJeu).push(c);
  const ordre = parJeu.concat(autres);
  const niveaux = {};
  const F = [], M = [], D = [];
  const pasDe = o.pas || REGLAGES_DEFAUT.paliers.pas;
  const parts = partsNormalisees(o.parts, REGLAGES_DEFAUT.paliers.parts);
  for (const c of ordre) {
    const m = c.m, P = paliers[m.cle];
    const mediane = quantile(c.tries, 0.5);
    const L = palierAtteint(m, P, mediane);
    niveaux[m.cle] = L < 0 ? null : PALIERS[L];
    const vus = new Set();
    // La cible du parc d'un niveau (à défaut — des paliers fixés à la main —,
    // le palier qui s'en approche le plus : Bronze, Argent, Or).
    const duParc = (k) => (P[k] != null ? P[k] : P[PALIERS[NIVEAUX.indexOf(k)]]);
    // Le pas au-dessus de son score habituel (la facile : ce score même).
    const pas = (k) => (k === 'facile' ? 1 : m.inverse ? pasDe[k + 'Temps'] : pasDe[k]);
    const perso = (k) => arrondir(m, m.inverse ? mediane / pas(k) : mediane * pas(k));
    // La plus facile, la plus dure de deux cibles ; un cran au-dessus d'une cible.
    const plusFacile = (a, b) => (atteint(m, a, b) ? b : a);
    const plusDure = (a, b) => (atteint(m, a, b) ? a : b);
    const cran = (v) => { const q = pasCible(m, v); return m.inverse ? v - q : v + q; };
    // SES cibles, tirées de ses propres jours (cf. « Le modèle des paliers »).
    const sienne = {};
    sienne.facile = arrondir(m, mediane);
    sienne.moyenne = plusFacile(plusDure(arrondir(m, quantile(c.tries, 0.25)), cran(sienne.facile)),
      plusDure(perso('moyenne'), cran(sienne.facile)));
    sienne.difficile = plusFacile(plusDure(arrondir(m, c.tries[0]), cran(sienne.moyenne)),
      plusDure(perso('difficile'), cran(sienne.moyenne)));
    let avant = null;   // la cible du niveau d'en dessous
    const vers = (k) => {
      const T = duParc(k);
      // La cible du parc, quand elle est plus FACILE que la sienne et lui
      // demande encore quelque chose (il ne l'atteint pas d'habitude, et le
      // niveau d'en dessous non plus) ; sinon la sienne.
      const duParcSert = T != null && !atteint(m, mediane, T) && !(avant != null && atteint(m, avant, T))
        && atteint(m, sienne[k], T);
      const b = borner(m, duParcSert ? T : sienne[k], P);
      avant = b.seuil;
      return { seuil: b.seuil, part: !duParcSert || b.borne ? null : parts[k], borne: b.borne };
    };
    const poser = (niveau, cible, pile) => {
      const seuil = cible.seuil;
      if (seuil == null) return;
      if (vus.has(seuil) || [...vus].some((v) => atteint(m, v, seuil))) return;   // pas plus bas qu'une cible déjà posée
      vus.add(seuil);
      // La paie : le palier qu'atteint la cible (le Bronze pour ce qui est dessous).
      const k = Math.max(0, palierAtteint(m, P, seuil));
      const palier = PALIERS[k];
      pile.push({ genre: 'palier', mesure: m.cle, palier, seuil, niveau, jours: c.jours, gain: gains[palier],
        part: cible.part, borne: cible.borne, parc: cible.part != null });
    };
    poser('facile', vers('facile'), F);
    poser('moyenne', vers('moyenne'), M);
    poser('difficile', vers('difficile'), D);
  }
  // Les découvertes : un jeu dont il n'a joué aucune mesure sur la fenêtre.
  const joues = new Set(cands.map((c) => c.m.jeu).concat(Object.entries(E.historique || {})
    .filter(([, v]) => (v || []).length).map(([k]) => MESURES[k] && MESURES[k].jeu)));
  const X = melanger(Array.from(new Set(MESURES_PERSO.map((k) => MESURES[k].jeu)))
    .filter((j) => !joues.has(j))
    .map(mesurePrincipale)
    .filter((k) => k && paliers[k] && paliers[k].decouverte != null)
    .map((k) => ({ genre: 'decouverte', mesure: k, palier: 'bronze', seuil: paliers[k].decouverte, niveau: 'facile', jours: 0, gain: gains.bronze })), rnd);
  if (!o.decouverte) X.length = 0;
  const quetes = [];
  let total = 0;
  // Assez : la limite, ou le budget atteint avec au moins deux quêtes de score
  // (la vie du parc et l'exploit passent d'abord, mais ne remplacent pas les jeux).
  const scores = () => quetes.filter((q) => q.genre === 'palier' || q.genre === 'decouverte').length;
  const assez = () => quetes.length >= o.maxQuetes || (quetes.length >= 3 && total >= o.budget && scores() >= 2);
  const poser = (q) => { quetes.push(q); total += q.gain; };
  // Les premiers pas d'abord : ils comptent dans le budget.
  for (const id of (E.premiersPas || [])) if (PREMIERS_PAS[id] && !assez()) poser(Object.assign({ niveau: 'facile', palier: 'bronze', gain: gains.bronze }, PREMIERS_PAS[id]));
  // Puis la vie du parc et un exploit, hors scores : ils comptent aussi.
  const pas = new Set(E.premiersPas || []);
  const meilleur = Math.max(-1, ...Object.values(niveaux).map((p) => PALIERS.indexOf(p)));
  // `exclus` : ce qu'il ne PEUT pas faire — la Question à 60 kikooz pour
  // l'équipe qui en écrit et en pose les questions (conflit d'intérêt).
  const exclus = new Set(o.exclus || []);
  const parc = (sorte) => melanger(Object.keys(PARC).filter((cle) => {
    const x = PARC[cle];
    return x.sorte === sorte && !exclus.has(cle) && !(x.sauf && pas.has(x.sauf)) && !(x.min && meilleur < PALIERS.indexOf(x.min));
  }), rnd).map((cle) => ({ genre: 'parc', cle, sorte, palier: PARC[cle].palier, niveau: PARC_NIVEAU[PARC[cle].palier], gain: gains[PARC[cle].palier] }));
  const A = parc('activite'), XP = parc('exploit');
  // Deux activités du même coin (deux quêtes de forum) : une seule.
  const coin = (q) => PARC[q.cle].etiquette;
  for (let i = 0; i < (o.activites || 0) && A.length && !assez(); i++) {
    const j = A.findIndex((q) => !quetes.some((x) => x.genre === 'parc' && coin(x) === coin(q)));
    poser(A.splice(j < 0 ? 0 : j, 1)[0]);
  }
  for (let i = 0; i < (o.exploits || 0) && XP.length && !assez(); i++) poser(XP.shift());
  const piles = { F, M, D, X };
  const motif = ['F', 'M', 'D', 'F', 'M', 'X', 'F', 'M', 'D', 'F', 'M', 'D', 'F', 'M', 'D'];
  let xPris = 0;
  // Dans chaque pile, la mesure la moins servie jusqu'ici : les jeux alternent.
  const servie = (mesure) => quetes.filter((x) => x.mesure === mesure).length;
  const prendre = (pile) => {
    if (!pile.length) return null;
    let i = 0;
    pile.forEach((x, j) => { if (servie(x.mesure) < servie(pile[i].mesure)) i = j; });
    return pile.splice(i, 1)[0];
  };
  for (const k of motif) {
    if (assez()) break;
    if (k === 'X' && xPris >= 1) continue;
    const q = prendre(piles[k]);
    if (!q) continue;
    if (k === 'X') xPris++;
    poser(q);
  }
  // Les piles vides et le budget pas atteint (il joue peu) : d'autres découvertes.
  while (!assez() && X.length) poser(X.shift());
  // Ce qui reste fait la réserve des échanges, plus « un cran plus bas » dans
  // chacun de ses jeux (pour qui trouve une quête trop dure).
  const plusBas = [];
  for (const c of ordre) {
    const P = paliers[c.m.cle];
    const L = palierAtteint(c.m, P, quantile(c.tries, 0.5));
    if (L < 1) continue;
    const palier = PALIERS[L - 1];
    if (quetes.some((q) => q.mesure === c.m.cle && q.seuil === P[palier])) continue;
    plusBas.push({ genre: 'palier', mesure: c.m.cle, palier, seuil: P[palier], niveau: 'facile', jours: c.jours, gain: gains[palier] });
  }
  // La réserve : deux autres activités et un autre exploit d'abord (on peut
  // vouloir troquer « quinze messages » contre autre chose qu'un score).
  const reserve = A.slice(0, o.activites ? 2 : 0).concat(XP.slice(0, o.exploits ? 1 : 0), F, M, D, X, plusBas).slice(0, 12);
  // À l'affichage : les premiers pas, les scores, puis la vie du parc et l'exploit.
  const rang = (q) => (q.genre === 'premierspas' ? 0 : q.genre !== 'parc' ? 1 : q.sorte === 'activite' ? 2 : 3);
  quetes.sort((a, b) => rang(a) - rang(b));
  return { quetes, reserve, niveaux };
}

/** La définition d'une quête du modèle des paliers. */
function definitionV2(spec, id) {
  if (!spec) return null;
  if (spec.genre === 'premierspas') {
    const base = { id: String(id || spec.cle), niveau: 'facile', palier: 'bronze', gain: spec.gain, premiersPas: true, v2: true, famille: spec.cle };
    // (Les textes : PREMIERS_PAS_TEXTES, rendus à la lecture.)
    if (spec.cle === 'pas-forum') {
      return Object.assign(base, { type: 'action', etiquette: 'forum', params: { actions: ['forumPost', 'forumTopic'], n: 1 } });
    }
    if (spec.cle === 'pas-prunostic') {
      const mise = Math.max(10, 2 * (Number(spec.gain) || 0));
      return Object.assign(base, { type: 'pari', etiquette: 'prunostics', params: { mise } });
    }
    if (spec.cle === 'pas-jeux') {
      return Object.assign(base, { type: 'jeux', etiquette: 'challenge', params: { n: 3 } });
    }
    return null;
  }
  if (spec.genre === 'parc') {
    const x = PARC[spec.cle];
    if (!x) return null;
    return { id: String(id), niveau: spec.niveau || PARC_NIVEAU[x.palier], palier: spec.palier || x.palier, gain: spec.gain, v2: true,
      type: x.type, etiquette: x.etiquette, famille: spec.cle, parc: x.sorte, params: Object.assign({}, x.params) };
  }
  const m = MESURES[spec.mesure];
  if (!m) return null;
  const decouverte = spec.genre === 'decouverte';
  // LA DÉCOUVERTE : un jeu qu'il n'a pas joué de la fenêtre — on ne sait rien
  // de son niveau, on ne lui demande donc pas un score (« 263 400 à
  // Frutisnake » pour qui n'y joue jamais), mais d'y jouer.
  if (decouverte) {
    const n = Number(spec.parties) || DECOUVERTE_PARTIES;
    // (Les textes : DECOUVERTE_TEXTES, rendus à la lecture.)
    return { id: String(id), niveau: spec.niveau || 'facile', palier: spec.palier, gain: spec.gain, type: 'parties', etiquette: m.jeu,
      famille: m.cle, taillee: true, v2: true, decouverte, params: { jeu: m.jeu, n } };
  }
  // La ligne de détail (detailRendu) : la borne, la part du parc (les réserves
  // d'avant les parts n'ont que leur palier), ou le niveau du joueur.
  const rendu = spec.borne
    ? { forme: 'borne', borne: BORNE_TEXTE[spec.borne] ? spec.borne : 'record' }
    : spec.part != null
      ? { forme: 'part', part: Number(spec.part) }
      : spec.part === undefined && spec.parc !== false
        ? { forme: 'part', part: PALIER_PART[spec.palier] }
        : { forme: 'niveau', niveau: spec.niveau };
  return { id: String(id), niveau: spec.niveau, palier: spec.palier, gain: spec.gain, type: 'mesure', etiquette: m.jeu, famille: m.cle,
    taillee: true, v2: true, decouverte, params: { mesure: m.cle, seuil: spec.seuil }, rendu };
}

/*
 * LES DÉFIS DE GROMELIN — sur mesure, lancés depuis la loge.
 *
 * Celui qui porte le costume de Gromelin (server.js, « LE COSTUME » et « LES
 * DÉFIS DE GROMELIN ») peut lancer à un joueur un DÉFI de son cru : un
 * résultat à atteindre dans un jeu précis — n'importe quelle mesure du parc
 * (MESURES : tous les jeux, tous les modes qu'on sait lire) —, avant une date
 * de son choix, pour une récompense qu'il fixe lui-même et que l'enveloppe du
 * costume réserve dès le lancement.
 *
 * CE N'EST PAS UNE QUÊTE DE LA SEMAINE : il vit à côté de la liste (le serveur
 * le range avec l'état du costume), court jusqu'à son échéance — un mois au
 * plus, par-dessus les lundis —, et seuls comptent les résultats obtenus
 * APRÈS son lancement : on ne relève pas un défi avec un vieux record. Il se
 * lit pourtant comme une quête (defiEnQuete) : même titre, même avancement,
 * avec « depuis le défi » au lieu de « cette semaine ».
 *
 * Ici, le pur : le catalogue que la loge propose (catalogueDefis), la
 * vérification d'une demande (defiValide), et de quoi l'écrire (defiEnQuete,
 * defiDetail, jourLisible).
 */
const DEFI_JOURS_MAX = 30;            // l'échéance la plus lointaine, en jours
const DEFI_LIGNES = {
  pasVaincu: 'pas encore vaincu depuis le défi',
  pasDeResultat: 'pas encore de résultat depuis le défi',
  meilleur: 'ton meilleur depuis le défi : {v}',
  meilleurUnite: 'ton meilleur depuis le défi : {v} {unite}',
  pasBattu: 'pas encore battu depuis le défi',
};
// L'exemple grisé du champ de la loge, dans l'unité de la mesure.
const DEFI_EXEMPLE = { temps: 'ex. 1:23,45', '%': 'ex. 80', salles: 'ex. 40', niveau: 'ex. 20', 'épreuves': 'ex. 30',
  victoires: 'ex. 5', coups: 'ex. 60', cm: 'ex. 1500', points: 'ex. 25 000' };

/**
 * Le catalogue de la loge : un jeu par groupe de mesures (dans l'ordre
 * alphabétique, pour qu'on le trouve vite), et ses mesures dans l'ordre du
 * parc — Challenge d'abord, puis les modes.
 */
function catalogueDefis() {
  const groupes = new Map();
  for (const m of Object.values(MESURES)) {
    if (m.retiree) continue;                          // une épreuve retirée ne se propose plus
    if (!groupes.has(m.groupe)) groupes.set(m.groupe, { groupe: m.groupe, jeu: m.jeu, mesures: [] });
    groupes.get(m.groupe).mesures.push({
      cle: m.cle, nom: m.nom, unite: m.unite, inverse: !!m.inverse, boss: m.unite === 'boss',
      // « au moins 25 000 points », « en moins de 1 min 20 s » ; et sous le champ, l'exemple.
      // (« en 60 coups au plus » : un temps se bat « en moins de », un compte de coups « au plus »)
      sens: m.unite === 'boss' ? '' : (m.inverse ? (m.unite === 'temps' ? 'en moins de' : 'au plus') : 'au moins'),
      exemple: DEFI_EXEMPLE[m.unite] || 'ex. 100',
      plafond: m.plafond ? { v: m.plafond, texte: formater(m, m.plafond) } : null,
      reperes: reperes(m),
    });
  }
  return Array.from(groupes.values()).sort((a, b) => a.groupe.localeCompare(b.groupe, 'fr'));
}

/*
 * LA VÉRIFICATION D'UNE DEMANDE, champ par champ : la loge montre, pendant
 * qu'on remplit, ce qui cloche à côté du champ fautif (et seulement de lui) ;
 * le serveur refait tout au lancement (defiValide). Chaque contrôle rend
 * { ok: true, … } ou { ok: false, champ, message } — en français, comme la
 * loge et l'admin.
 */
/** Le seuil (un nombre, ou le texte tapé dans l'unité : « 1:23,45 », « 25 000 ») d'une mesure. */
function defiSeuil(m, brut) {
  if (!m) return { ok: false, champ: 'mesure', message: 'Choisis un jeu, puis une épreuve.' };
  if (m.unite === 'boss') return { ok: true, seuil: 1 };        // le vaincre : rien à régler
  const lu = typeof brut === 'number' ? brut : lireValeur(m, brut);
  const seuil = Math.round(Number(lu));
  if (!(seuil > 0)) {
    return { ok: false, champ: 'seuil', message: m.unite === 'temps'
      ? 'Un temps, comme « 1:23,45 » ou « 45 s ».' : 'Un nombre plus grand que zéro.' };
  }
  if (m.plafond && !m.inverse && seuil > m.plafond) {
    return { ok: false, champ: 'seuil', message: `Au plus ${formater(m, m.plafond)} : c’est le maximum d’une partie.` };
  }
  if (m.max && seuil > m.max) return { ok: false, champ: 'seuil', message: 'Plus que ce que le jeu peut déclarer.' };
  return { ok: true, seuil };
}
/** L'échéance 'AAAA-MM-JJ', entre aujourd'hui (Paris) et dans DEFI_JOURS_MAX jours ; `fin` : minuit, à la fin de ce jour. */
function defiEcheance(brut, aujourdhui) {
  const e = String(brut || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e) || jourPlus(e, 0) !== e) return { ok: false, champ: 'echeance', message: 'Choisis une date.' };
  if (e < aujourdhui) return { ok: false, champ: 'echeance', message: 'Cette date est passée.' };
  const auPlusTard = jourPlus(aujourdhui, DEFI_JOURS_MAX);
  if (e > auPlusTard) return { ok: false, champ: 'echeance', message: `Un mois au plus : jusqu’au ${jourLisible(auPlusTard)}.` };
  return { ok: true, echeance: e, fin: minuitParis(jourPlus(e, 1)) };
}
/** La récompense, en kikooz entiers, au plus `gainMax` (le plafond par don, borné par ce qui reste dans l'enveloppe). */
function defiGain(brut, gainMax) {
  const gain = Math.floor(Number(brut));
  if (!(gain >= 1)) return { ok: false, champ: 'gain', message: 'Une récompense d’au moins 1 kikooz.' };
  const max = Math.max(0, Math.floor(Number(gainMax) || 0));
  if (gain > max) {
    return { ok: false, champ: 'gain', message: max ? `Pas plus de ${max} kikooz (le plafond par défi, ou ce qui reste dans l’enveloppe).`
      : 'L’enveloppe de la semaine est vide : plus rien à promettre.' };
  }
  return { ok: true, gain };
}
/**
 * Une demande de défi entière — { mesure, seuil, echeance, gain } — face au
 * jour de Paris `aujourdhui` et à `gainMax`. Rend { ok: true, mesure, seuil,
 * echeance, fin, gain }, ou le premier refus (dans l'ordre du formulaire).
 */
function defiValide(demande, aujourdhui, gainMax) {
  const d = demande || {};
  const m = MESURES[String(d.mesure || '')];
  const s = defiSeuil(m, d.seuil);
  if (!s.ok) return s;
  const e = defiEcheance(d.echeance, aujourdhui);
  if (!e.ok) return e;
  const g = defiGain(d.gain, gainMax);
  if (!g.ok) return g;
  return { ok: true, mesure: m.cle, seuil: s.seuil, echeance: e.echeance, fin: e.fin, gain: g.gain };
}

/** Le défi, en quête (type « mesure ») : de quoi le titrer, et dire où il en est (avancement, période 'defi'). */
function defiEnQuete(x) {
  const m = MESURES[x && x.mesure];
  return { id: String(x && x.id), type: 'mesure', etiquette: m ? m.jeu : null, famille: m ? m.cle : null,
    gain: Number(x && x.gain) || 0, params: { mesure: m ? m.cle : null, seuil: Number(x && x.seuil) || 0 } };
}
/** « dimanche 20 décembre » ; « Sunday, December 20 » en anglais (comme semaineLisible). */
function jourLisible(jour, lang) {
  return new Date(String(jour) + 'T12:00:00Z').toLocaleDateString(enFrancais(lang) ? 'fr-FR' : 'en-US',
    { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
}
/** La ligne sous le titre : où ça se joue, et jusqu'à quand. */
function defiDetail(x, lang) {
  return tr(lang, 'quetes.defi.detail', '{ou} · jusqu’au {jour} inclus', { ou: detail(defiEnQuete(x), lang), jour: jourLisible(x.echeance, lang) });
}

module.exports = {
  DEFI_JOURS_MAX, catalogueDefis, defiSeuil, defiEcheance, defiGain, defiValide, defiEnQuete, defiDetail, jourLisible,
  PALIERS, PALIER_NOM, PALIER_PART, PALIERS_CONNUS, paliersDe, palierAtteint, proposerV2, definitionV2, PREMIERS_PAS, PARC,
  plafondDe, borner, horsPlafond, rattraper, rattraperSpec, remplacer, remplacerSpec, MESURES_REMPLACEES, partsNormalisees,
  GROMELIN, definitionGromelin, bricole, definitionDoigt,
  MESURES_PERSO, proposerPerso, definitionPerso, proposerContrat, definitionContrat, arrondir, aleaSeme,
  NIVEAUX, NIVEAU_NOM, REGLAGES_DEFAUT, CATALOGUE, ETIQUETTES, KALUGA_EPREUVES, MODES, nomNiveau, nomPalier, etiquette,
  nombre, jourPlus, lundiDe, minuitParis, finDeSemaine, semaineLisible, primeValeur,
  reglagesNormalises, definition, catalogue, titre, tirer,
  estFaite, appliquer, avancement, modeRecevable, parole, PAROLES,
  MESURES, formater, lireValeur, valeurDe, reperes, calibrer, detail,
};
