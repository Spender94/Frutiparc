/*
 * UTOPIZ — le moteur des règles et le robot (public/utopiz/engine.js, bot.js).
 *
 * Les règles sont celles qu'on a écrites pour finir le prototype de Motion
 * Twin (voir l'en-tête du moteur). Ce qu'on tient ici, sans serveur ni écran :
 *
 *   · le revenu et les actions (Ravitaillement, Constructeur, leurs plafonds) ;
 *   · un plan : ce qu'on refuse (trop d'actions, pas assez de jetons, tour
 *     trop haute, bloc inconnu) ;
 *   · la construction : le sommet, la base qui soulève tout ;
 *   · les tirs : même étage, le vide, le canon qui SE CHARGE une manche, deux
 *     canons chargés qui se détruisent, le mur qui encaisse trois fois ;
 *   · les chutes : ce qui était dessus retombe ;
 *   · la fin : la hauteur, puis la solidité, puis les jetons, puis la nulle ;
 *   · le protocole : plans, tours et états en texte, aller et retour ;
 *   · le robot : des plans toujours jouables, jamais de doublon, et le niveau
 *     qui paie ; les règles ne dégénèrent pas (peu de nulles, les quatre blocs
 *     et les deux poses servent) — c'est le banc qui a fixé la charge du canon
 *     et le prix du Ravitaillement.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const E = require('../public/utopiz/engine.js');
const Bot = require('../public/utopiz/bot.js');

// Un état écrit à la main : « D3A1 » de la base au sommet.
const etat = (manche, a, b, ja, jb) => ({ manche, tours: [E.tourDepuisTexte(a), E.tourDepuisTexte(b)], jetons: [ja, jb], finie: false, gagnant: null });
const plan = (texte) => E.planDepuisTexte(texte);
const jouer = (e, a, b) => E.resoudre(e, [plan(a), plan(b)]);
const tours = (e) => [E.tourEnTexte(e.tours[0]), E.tourEnTexte(e.tours[1])];
// Un tirage reproductible.
function graine(s) { let a = s >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

test('les quatre blocs, leurs prix et leurs points de vie ; le départ', () => {
  assert.deepStrictEqual(Object.keys(E.BLOCS), ['A', 'D', 'S', 'B']);
  assert.deepStrictEqual(E.TYPES.map((t) => [t, E.BLOCS[t].cout, E.BLOCS[t].pv]), [['A', 2, 1], ['D', 1, 3], ['S', 1, 1], ['B', 1, 1]]);
  assert.deepStrictEqual(E.REGLES, { manches: 7, jetonsParManche: 2, jetonsParRavitaillement: 1, jetonsMax: 12, actionsDeBase: 1, actionsMax: 4, hauteurMax: 12 });
  const e = E.nouvellePartie();
  assert.deepStrictEqual(e, { manche: 1, tours: [[], []], jetons: [2, 2], finie: false, gagnant: null });
  assert.deepStrictEqual([E.actionsDe(e, 0), E.revenuDe(e, 0)], [1, 2]);
});

test('le revenu et les actions : un jeton par Ravitaillement, une action par Constructeur — plafonnés', () => {
  let e = etat(2, 'S1S1B1', 'B1B1B1B1B1', 0, 0);
  assert.deepStrictEqual([E.revenuDe(e, 0), E.actionsDe(e, 0)], [4, 2]);
  assert.deepStrictEqual([E.revenuDe(e, 1), E.actionsDe(e, 1)], [2, 4], 'quatre actions au plus');
  // Le revenu tombe à l'ouverture de la manche suivante, d'après ce qui est ENCORE debout.
  e = etat(2, 'S1S1', 'A1A1', 10, 0);
  const r = jouer(e, '', '');
  assert.deepStrictEqual(tours(r.etat), ['', 'A1A1'], 'les deux Ravitaillements sont tombés');
  assert.deepStrictEqual(r.etat.jetons, [12, 2], 'deux jetons de base, la caisse plafonne à douze');
  assert.deepStrictEqual(r.evenements[r.evenements.length - 1], { e: 'manche', n: 3, jetons: [12, 2], revenus: [2, 2] });
});

test('un plan : ce qu’on accepte, ce qu’on refuse', () => {
  const e = etat(3, 'B1', '', 3, 2);
  assert.deepStrictEqual(E.validerPlan(e, 0, plan('Ad')), { ok: true, plan: [{ t: 'A', bas: false }, { t: 'D', bas: true }], cout: 3 });
  assert.deepStrictEqual(E.validerPlan(e, 0, []), { ok: true, plan: [], cout: 0 }, 'passer est permis');
  assert.strictEqual(E.validerPlan(e, 0, plan('DDD')).erreur, 'trop-d-actions');
  assert.strictEqual(E.validerPlan(e, 0, plan('AA')).erreur, 'pas-assez-de-jetons');
  assert.strictEqual(E.validerPlan(e, 1, plan('DD')).erreur, 'trop-d-actions', 'une seule action sans Constructeur');
  assert.strictEqual(E.validerPlan(e, 0, [{ t: 'X' }]).erreur, 'bloc-inconnu');
  assert.strictEqual(E.validerPlan(e, 0, 'AD').erreur, 'plan-illisible');
  const haute = etat(6, 'D3'.repeat(11) + 'B1', '', 9, 0);
  assert.strictEqual(E.validerPlan(haute, 0, plan('D')).erreur, 'tour-trop-haute', 'douze étages au plus');
  assert.strictEqual(E.validerPlan(Object.assign(etat(7, '', '', 2, 2), { finie: true }), 0, []).erreur, 'partie-finie');
  // Un plan refusé vaut un plan vide : la manche se joue sans lui, et rien n'est payé.
  const r = E.resoudre(e, [plan('AAAA'), plan('S')]);
  assert.deepStrictEqual([tours(r.etat), r.etat.jetons], [['B1', 'S1'], [5, 4]]);
});

test('la construction : au sommet, ou à la base — qui soulève toute la tour', () => {
  const e = etat(2, 'D3B1', 'S1', 4, 4);
  const r = jouer(e, 'sA', 'd');
  assert.deepStrictEqual(tours(r.etat), ['S1D3B1A1', 'D3S1']);
  assert.deepStrictEqual(r.evenements.filter((x) => x.e === 'pose'), [
    { e: 'pose', j: 0, t: 'S', bas: true, etage: 0 }, { e: 'pose', j: 1, t: 'D', bas: true, etage: 0 },
    { e: 'pose', j: 0, t: 'A', bas: false, etage: 3 },
  ], 'pose après pose, les deux tours en même temps');
  assert.deepStrictEqual(r.etat.jetons, [4 - 3 + 3, 4 - 1 + 3], 'payé, puis le revenu (un Ravitaillement chacun)');
  // L'état reçu n'est pas touché.
  assert.deepStrictEqual(tours(e), ['D3B1', 'S1']);
});

test('les tirs : au même étage, ou dans le vide ; ce qui était dessus retombe', () => {
  // Un canon chargé au premier étage : il détruit le bloc d'en face, le reste retombe.
  let r = jouer(etat(3, 'D3A1', 'S1B1D3', 0, 0), '', '');
  assert.deepStrictEqual(r.evenements.slice(0, 2), [{ e: 'tir', j: 0, etage: 1, cible: 'B', pv: 0 }, { e: 'chute', j: 1, etages: [1] }]);
  assert.deepStrictEqual(tours(r.etat), ['D3A1', 'S1D3']);
  // Rien en face : le tir se perd.
  r = jouer(etat(3, 'D3D3A1', 'S1', 0, 0), '', '');
  assert.deepStrictEqual(r.evenements[0], { e: 'tir', j: 0, etage: 2, cible: null, pv: null });
  assert.deepStrictEqual(tours(r.etat), ['D3D3A1', 'S1']);
  // Le mur encaisse trois fois.
  let e = etat(3, 'A1', 'D3', 0, 0);
  const vies = [];
  for (let i = 0; i < 3; i++) { e = jouer(e, '', '').etat; vies.push(tours(e)[1]); }
  assert.deepStrictEqual(vies, ['D2', 'D1', '']);
  // Une pose à la base sort un bloc de la ligne de mire : le mur glissé dessous prend le coup.
  r = jouer(etat(3, 'A1', 'S1', 0, 1), '', 'd');
  assert.deepStrictEqual(r.evenements.find((x) => x.e === 'tir'), { e: 'tir', j: 0, etage: 0, cible: 'D', pv: 2 });
  assert.deepStrictEqual(tours(r.etat), ['A1', 'D2S1']);
  // Plusieurs blocs tombent d'un coup : les étages sont ceux d'AVANT la chute.
  r = jouer(etat(4, 'A1A1D3A1', 'S1B1D3S1S1', 0, 0), '', '');
  assert.deepStrictEqual(r.evenements.find((x) => x.e === 'chute'), { e: 'chute', j: 1, etages: [0, 1, 3] });
  assert.deepStrictEqual(tours(r.etat), ['A1A1D3A1', 'D3S1']);
});

test('le canon se charge : il ne tire pas la manche où il est posé, puis à chaque manche', () => {
  let r = jouer(E.nouvellePartie(), 'A', 'S');
  assert.ok(!r.evenements.some((x) => x.e === 'tir'), 'posé cette manche : pas de tir');
  assert.deepStrictEqual(tours(r.etat), ['A1', 'S1']);
  assert.ok(!('neuf' in r.etat.tours[0][0]), 'à la manche suivante il est chargé');
  r = jouer(r.etat, '', '');
  assert.deepStrictEqual(r.evenements[0], { e: 'tir', j: 0, etage: 0, cible: 'S', pv: 0 });
  // Deux canons chargés face à face se détruisent l'un l'autre…
  r = jouer(etat(3, 'A1D3', 'A1S1', 0, 0), '', '');
  assert.deepStrictEqual(tours(r.etat), ['D3', 'S1']);
  // … mais un canon NEUF posé devant un canon chargé tombe sans avoir tiré.
  r = jouer(etat(3, 'A1', '', 0, 2), '', 'A');
  assert.deepStrictEqual(r.evenements.filter((x) => x.e === 'tir'), [{ e: 'tir', j: 0, etage: 0, cible: 'A', pv: 0 }]);
  assert.deepStrictEqual(tours(r.etat), ['A1', '']);
  // Et l'on s'en gare : la base soulève son propre canon hors de la ligne.
  r = jouer(etat(3, 'A1', 'A1', 1, 1), 'd', '');
  assert.deepStrictEqual(r.evenements.filter((x) => x.e === 'tir'), [
    { e: 'tir', j: 0, etage: 1, cible: null, pv: null }, { e: 'tir', j: 1, etage: 0, cible: 'D', pv: 2 }]);
  assert.deepStrictEqual(tours(r.etat), ['D2A1', 'A1']);
});

test('la fin : sept manches ; la plus haute gagne, puis la plus solide, puis la plus riche — sinon nulle', () => {
  let e = E.nouvellePartie();
  for (let m = 1; m <= 6; m++) { e = jouer(e, 'D', 'D').etat; assert.deepStrictEqual([e.manche, e.finie], [m + 1, false]); }
  let r = jouer(e, 'D', '');
  assert.deepStrictEqual(r.evenements[r.evenements.length - 1], { e: 'fin', gagnant: 0, raison: 'hauteur' });
  assert.deepStrictEqual([r.etat.finie, r.etat.gagnant, r.etat.manche], [true, 0, 7]);
  assert.deepStrictEqual(E.resoudre(r.etat, [plan('D'), plan('D')]).evenements, [], 'une partie finie ne se rejoue pas');
  assert.deepStrictEqual(E.departager(etat(7, 'D3S1', 'D3D2', 0, 9)), { gagnant: 1, raison: 'solidite' });
  assert.deepStrictEqual(E.departager(etat(7, 'D3S1', 'B1D3', 4, 3)), { gagnant: 0, raison: 'jetons' });
  assert.deepStrictEqual(E.departager(etat(7, 'D3S1', 'B1D3', 3, 3)), { gagnant: -1, raison: 'nulle' });
  // L'abandon : l'autre gagne, tout de suite.
  r = E.abandonner(etat(3, 'D3D3', '', 0, 0), 0, 'temps');
  assert.deepStrictEqual([r.etat.finie, r.etat.gagnant, r.evenements], [true, 1, [{ e: 'fin', gagnant: 1, raison: 'temps' }]]);
});

test('le protocole : plans, tours et états en texte, aller et retour', () => {
  assert.strictEqual(E.planEnTexte([{ t: 'A', bas: false }, { t: 'D', bas: true }, { t: 'S', bas: true }]), 'Ads');
  assert.deepStrictEqual(E.planDepuisTexte('Ads?x'), [{ t: 'A', bas: false }, { t: 'D', bas: true }, { t: 'S', bas: true }], 'ce qui n’est pas un bloc est ignoré');
  assert.deepStrictEqual(E.planDepuisTexte(''), []);
  const e = etat(5, 'D2A1S1', 'B1', 7, 11);
  assert.strictEqual(E.etatEnTexte(e), '5|D2A1S1|B1|7|11|');
  assert.deepStrictEqual(E.etatDepuisTexte(E.etatEnTexte(e)), e);
  const fin = Object.assign(etat(7, 'D3', '', 1, 0), { finie: true, gagnant: 0 });
  assert.deepStrictEqual(E.etatDepuisTexte(E.etatEnTexte(fin)), fin);
  const nulle = Object.assign(etat(7, 'D3', 'D3', 1, 1), { finie: true, gagnant: -1 });
  assert.deepStrictEqual(E.etatDepuisTexte(E.etatEnTexte(nulle)), nulle);
});

test('le robot : ses plans sont tous jouables, sans doublon, et il en choisit toujours un', () => {
  const rng = graine(4);
  const e = etat(4, 'B1B1S1D3', 'A1D3B1', 5, 3);
  const plans = Bot.plansPossibles(e, 0);
  assert.ok(plans.length > 100, plans.length + ' plans à trois actions et cinq jetons');
  assert.deepStrictEqual(plans[0], [], 'passer en fait partie');
  for (const p of plans) assert.ok(E.validerPlan(e, 0, p).ok, E.planEnTexte(p));
  const resultats = new Set(plans.map((p) => E.tourEnTexte(E.resoudre(e, [p, []]).etat.tours[0]) + '|' + E.planEnTexte(p).length));
  assert.ok(new Set(plans.map((p) => E.planEnTexte(p))).size === plans.length, 'aucun plan en double');
  assert.ok(resultats.size > 50);
  // Une partie entière, robot contre robot : chaque plan choisi est accepté par le moteur.
  let s = E.nouvellePartie(), manches = 0;
  while (!s.finie) {
    const choix = [Bot.choisir(s, 0, 1, rng), Bot.choisir(s, 1, 0.2, rng)];
    choix.forEach((p, j) => assert.ok(E.validerPlan(s, j, p).ok, 'manche ' + s.manche + ' : ' + E.planEnTexte(p)));
    s = E.resoudre(s, choix).etat;
    manches++;
  }
  assert.strictEqual(manches, 7);
  // Une tour pleine, une caisse vide : il passe.
  assert.deepStrictEqual(Bot.choisir(etat(5, 'D3'.repeat(12), '', 9, 0), 0, 1, rng), []);
  assert.deepStrictEqual(Bot.choisir(etat(5, 'D3', '', 9, 0), 1, 1, rng), []);
});

test('les règles tiennent debout : le niveau paie, peu de nulles, les quatre blocs et les deux poses servent', () => {
  const rng = graine(2026);
  const N = 30;
  // Le robot serré contre le robot moyen (il change de côté à chaque partie).
  let fort = 0;
  for (let i = 0; i < N; i++) {
    const cote = i % 2;
    let s = E.nouvellePartie();
    while (!s.finie) s = E.resoudre(s, [Bot.choisir(s, 0, cote === 0 ? 1 : 0.4, rng), Bot.choisir(s, 1, cote === 1 ? 1 : 0.4, rng)]).etat;
    if (s.gagnant === cote) fort++;
  }
  assert.ok(fort >= N * 0.65, `le robot serré bat le moyen ${fort} fois sur ${N}`);
  // Deux robots serrés : le portrait d'une partie.
  const poses = { A: 0, D: 0, S: 0, B: 0, bas: 0, haut: 0 };
  let nulles = 0, detruits = 0, hauteurs = 0;
  for (let i = 0; i < N; i++) {
    let s = E.nouvellePartie();
    while (!s.finie) {
      const choix = [Bot.choisir(s, 0, 1, rng), Bot.choisir(s, 1, 1, rng)];
      choix.forEach((p) => p.forEach((x) => { poses[x.t]++; poses[x.bas ? 'bas' : 'haut']++; }));
      const r = E.resoudre(s, choix);
      r.evenements.forEach((x) => { if (x.e === 'chute') detruits += x.etages.length; });
      s = r.etat;
    }
    if (s.gagnant === -1) nulles++;
    hauteurs += s.tours[0].length + s.tours[1].length;
  }
  const total = poses.A + poses.D + poses.S + poses.B;
  assert.ok(nulles <= N * 0.25, `${nulles} nulles sur ${N}`);
  for (const t of E.TYPES) assert.ok(poses[t] >= total * 0.1, `le bloc ${t} sert : ${poses[t]} poses sur ${total}`);
  assert.ok(poses.bas >= total * 0.25 && poses.haut >= total * 0.25, `les deux poses servent : ${poses.bas} à la base, ${poses.haut} au sommet`);
  assert.ok(detruits / N >= 3, `on se tire dessus : ${(detruits / N).toFixed(1)} blocs détruits par partie`);
  assert.ok(hauteurs / (2 * N) >= 5, `les tours montent : ${(hauteurs / (2 * N)).toFixed(1)} étages en moyenne`);
});
