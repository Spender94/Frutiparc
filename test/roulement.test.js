'use strict';
/*
 * LE ROULEMENT HEBDOMADAIRE DU CHALLENGE (roulement.js) — le calcul seul.
 *
 * « Chaque semaine, un jeu invité en Challenge ; les autres se reposent et
 * reviennent à leur tour. » Le module ne lit ni l'horloge ni la base : on lui
 * passe l'état d'un appel à l'autre, comme le serveur le garde.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const R = require('../roulement.js');

// Décembre 2026 : le 14 est un lundi.
const LUNDI = '2026-12-14';
const jour = (n) => R.ajouterJours(LUNDI, n);

// Déroule des jours en gardant l'état, comme le serveur.
function derouler(lot, jours, etat, opts) {
  const vues = [];
  for (const j of jours) {
    const s = R.semaine(typeof lot === 'function' ? lot(j) : lot, etat, j, opts);
    etat = s.etat;
    vues.push(s);
  }
  return { vues, etat };
}

test('les semaines vont du lundi au dimanche', () => {
  assert.equal(R.lundiDe('2026-12-14'), '2026-12-14');
  assert.equal(R.lundiDe('2026-12-20'), '2026-12-14', 'le dimanche est de la même semaine');
  assert.equal(R.lundiDe('2026-12-21'), '2026-12-21');
  assert.equal(R.lundiDe('2027-01-01'), '2026-12-28', 'à cheval sur deux années');
  assert.throws(() => R.lundiDe('demain'));
  const s = R.semaine(['fever'], null, '2026-12-16');
  assert.equal(s.lundi, '2026-12-14');
  assert.equal(s.dimanche, '2026-12-20');
});

test('un seul invité : il est toujours en Challenge, rien ne tourne', () => {
  const { vues } = derouler(['fever'], [jour(0), jour(3), jour(7), jour(70)], null);
  for (const s of vues) {
    assert.deepEqual(s.actifs, ['fever']);
    assert.deepEqual(s.repos, []);
    assert.equal(s.tourne, false);
    assert.deepEqual(s.retours, {});
  }
});

test('deux invités : ils alternent, une semaine chacun, et chacun sait quand il revient', () => {
  const lot = ['fever', 'zibal'];
  // L'installation (pas d'état) : tout le monde, jusqu'au dimanche.
  let s = R.semaine(lot, null, jour(2));
  assert.deepEqual(s.actifs, ['fever', 'zibal'], 'semaine d’installation : on ne retire personne en pleine semaine');
  assert.equal(s.tourne, true);
  let etat = s.etat;
  // Le lundi suivant, le roulement commence par le plus récent du lot.
  s = R.semaine(lot, etat, jour(7)); etat = s.etat;
  assert.deepEqual(s.actifs, ['zibal']);
  assert.deepEqual(s.repos, ['fever']);
  assert.equal(s.retours.fever, jour(14), 'Mini-Fever revient le lundi d’après');
  // Toute la semaine, le même.
  for (const n of [8, 10, 13]) { s = R.semaine(lot, etat, jour(n)); etat = s.etat; assert.deepEqual(s.actifs, ['zibal']); }
  s = R.semaine(lot, etat, jour(14)); etat = s.etat;
  assert.deepEqual(s.actifs, ['fever']);
  assert.equal(s.retours.zibal, jour(21));
  s = R.semaine(lot, etat, jour(21)); etat = s.etat;
  assert.deepEqual(s.actifs, ['zibal']);
  s = R.semaine(lot, etat, jour(28));
  assert.deepEqual(s.actifs, ['fever']);
});

test('le même état redonne la même semaine (un redémarrage ne change pas le jeu en cours)', () => {
  const lot = ['fever', 'zibal', 'corridor'];
  let etat = R.semaine(lot, null, jour(0)).etat;
  const s1 = R.semaine(lot, etat, jour(7));
  const copie = JSON.parse(JSON.stringify(s1.etat));               // ce que la base rend
  const s2 = R.semaine(lot, copie, jour(9));
  const s3 = R.semaine(lot, JSON.parse(JSON.stringify(s2.etat)), jour(13));
  assert.deepEqual(s2.actifs, s1.actifs);
  assert.deepEqual(s3.actifs, s1.actifs);
  assert.deepEqual(s3.etat, s2.etat, 'recalculer ne change rien');
});

test('un jeu qui arrive est en Challenge tout de suite, en plus, puis premier servi le lundi', () => {
  // Mini-Fever seul depuis des semaines.
  let etat = derouler(['fever'], [jour(-14), jour(-7), jour(0)], null).etat;
  // Zibal arrive un jeudi.
  let s = R.semaine(['fever', 'zibal'], etat, jour(3)); etat = s.etat;
  assert.deepEqual(s.actifs, ['fever', 'zibal'], 'la semaine d’arrivée : les deux');
  s = R.semaine(['fever', 'zibal'], etat, jour(6)); etat = s.etat;
  assert.deepEqual(s.actifs, ['fever', 'zibal'], 'jusqu’au dimanche');
  // Le lundi : Zibal, qui n'a jamais eu son tour.
  s = R.semaine(['fever', 'zibal'], etat, jour(7)); etat = s.etat;
  assert.deepEqual(s.actifs, ['zibal']);
  s = R.semaine(['fever', 'zibal'], etat, jour(14)); etat = s.etat;
  assert.deepEqual(s.actifs, ['fever']);
  // Corridor arrive un lundi : c'est lui que le roulement choisit.
  s = R.semaine(['fever', 'zibal', 'corridor'], etat, jour(21)); etat = s.etat;
  assert.deepEqual(s.actifs, ['corridor']);
  assert.equal(s.retours.zibal, jour(28), 'puis le moins récemment servi');
  assert.equal(s.retours.fever, jour(35));
  s = R.semaine(['fever', 'zibal', 'corridor'], etat, jour(28)); etat = s.etat;
  assert.deepEqual(s.actifs, ['zibal']);
  s = R.semaine(['fever', 'zibal', 'corridor'], etat, jour(35)); etat = s.etat;
  assert.deepEqual(s.actifs, ['fever']);
  s = R.semaine(['fever', 'zibal', 'corridor'], etat, jour(42));
  assert.deepEqual(s.actifs, ['corridor']);
});

test('sur un long roulement, chacun a son tour aussi souvent que les autres', () => {
  const lot = ['fever', 'zibal', 'corridor', 'utopiz'];
  const jours = Array.from({ length: 40 }, (_, i) => jour(7 * (i + 1)));
  const { vues } = derouler(lot, jours, R.semaine(lot, null, jour(0)).etat);
  const tours = {};
  for (const s of vues) { assert.equal(s.actifs.length, 1); tours[s.actifs[0]] = (tours[s.actifs[0]] || 0) + 1; }
  assert.deepEqual(tours, { fever: 10, zibal: 10, corridor: 10, utopiz: 10 });
  // Et jamais deux semaines de suite.
  for (let i = 1; i < vues.length; i++) assert.notEqual(vues[i].actifs[0], vues[i - 1].actifs[0]);
  // Le retour annoncé est le retour constaté.
  for (let i = 0; i < vues.length - 4; i++) {
    for (const [id, lundi] of Object.entries(vues[i].retours)) {
      const rang = jours.indexOf(lundi);
      assert.ok(vues[rang].actifs.includes(id), `${id} annoncé pour ${lundi}`);
    }
  }
});

test('deux places par semaine : deux jeux à la fois', () => {
  const lot = ['fever', 'zibal', 'corridor', 'utopiz'];
  let etat = R.semaine(lot, null, jour(0), { parSemaine: 2 }).etat;
  let s = R.semaine(lot, etat, jour(7), { parSemaine: 2 }); etat = s.etat;
  assert.deepEqual(s.actifs, ['corridor', 'utopiz']);
  s = R.semaine(lot, etat, jour(14), { parSemaine: 2 }); etat = s.etat;
  assert.deepEqual(s.actifs, ['fever', 'zibal']);
  // Avec autant de places que de jeux, plus de roulement.
  s = R.semaine(lot, etat, jour(21), { parSemaine: 4 });
  assert.deepEqual(s.actifs, lot);
  assert.equal(s.tourne, false);
});

test('l’admin force une semaine ; lever la force rend le choix du roulement', () => {
  const lot = ['fever', 'zibal', 'corridor'];
  let etat = R.semaine(lot, null, jour(0)).etat;
  let s = R.semaine(lot, etat, jour(7)); etat = s.etat;
  assert.deepEqual(s.actifs, ['corridor']);
  // Force : Mini-Fever et Zibal cette semaine.
  etat = R.forcer(etat, jour(9), ['zibal', 'fever']);
  s = R.semaine(lot, etat, jour(9)); etat = s.etat;
  assert.deepEqual(s.actifs, ['fever', 'zibal'], 'dans l’ordre du lot');
  assert.equal(s.force, true);
  // On la lève : le choix du roulement revient, intact.
  let leve = R.semaine(lot, R.forcer(etat, jour(9), []), jour(10));
  assert.deepEqual(leve.actifs, ['corridor']);
  assert.equal(leve.force, false);
  // On la garde : la semaine suivante, les forcés ont eu leur tour — à Corridor.
  s = R.semaine(lot, etat, jour(14)); etat = s.etat;
  assert.deepEqual(s.actifs, ['corridor']);
  assert.equal(s.force, false, 'une force ne vaut que sa semaine');
  assert.equal(etat.force, null);
  // Une force posée d'avance pour la semaine prochaine n'agit pas avant.
  etat = R.forcer(etat, jour(21), ['fever']);
  assert.deepEqual(R.semaine(lot, etat, jour(15)).actifs, ['corridor']);
  assert.deepEqual(R.semaine(lot, R.semaine(lot, etat, jour(15)).etat, jour(21)).actifs, ['fever']);
  // Un jeu inconnu du lot est ignoré.
  assert.deepEqual(R.semaine(lot, R.forcer(etat, jour(21), ['inconnu']), jour(21)).force, false);
});

test('un jeu retiré du lot quitte la semaine et le roulement', () => {
  const lot = ['fever', 'zibal', 'corridor'];
  let etat = R.semaine(lot, null, jour(0)).etat;
  let s = R.semaine(lot, etat, jour(7)); etat = s.etat;
  assert.deepEqual(s.actifs, ['corridor']);
  // Corridor est retiré en pleine semaine : le roulement choisit un autre jeu.
  s = R.semaine(['fever', 'zibal'], etat, jour(9)); etat = s.etat;
  assert.deepEqual(s.actifs, ['zibal']);
  assert.ok(!('corridor' in s.etat.vus));
  s = R.semaine(['fever', 'zibal'], etat, jour(14));
  assert.deepEqual(s.actifs, ['fever']);
});
