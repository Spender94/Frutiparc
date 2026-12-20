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

/*
 * UN LANCEMENT — une force d'un jour à un autre, posée d'avance (le serveur
 * sait en programmer : server.js, INVITES_LANCEMENTS).
 *
 * L'exemple est celui de Zibal, tel qu'il a été posé le vendredi 11 décembre
 * 2026 : ce jour-là, Mini-Fever et Zibal sont tous les deux en Challenge ; à
 * minuit, Zibal seul, jusqu'au dimanche 20 — son premier tour entier ; le
 * roulement reprend le lundi 21, par Mini-Fever. (Le lendemain, Zibal — une
 * version expérimentale — est sorti du Challenge : c'est le test d'après.)
 */
const LANCEMENT = { depuis: '2026-12-12', jusqua: '2026-12-20', actifs: ['zibal_classic'] };
const lancementDuServeur = () => LANCEMENT;
const joursDe = (debut, n) => Array.from({ length: n }, (_, i) => R.ajouterJours(debut, i));
const MF = 'minifever_arcade', Z = 'zibal_classic', MC = 'corridor_classic';

// Ce qu'on attend, jour par jour, du lancement de Zibal.
function verifierLancementZibal(vues, jours) {
  const actifsLe = (j) => vues[jours.indexOf(j)].actifs;
  assert.deepEqual(actifsLe('2026-12-11'), [MF, Z], 'le jour du lancement : les deux');
  for (const j of joursDe('2026-12-12', 9)) assert.deepEqual(actifsLe(j), [Z], j + ' : Zibal seul');
  for (const j of joursDe('2026-12-21', 7)) assert.deepEqual(actifsLe(j), [MF], j + ' : le tour de Mini-Fever');
  for (const j of joursDe('2026-12-28', 7)) assert.deepEqual(actifsLe(j), [Z], j + ' : le tour de Zibal');
  for (const j of joursDe('2027-01-04', 7)) assert.deepEqual(actifsLe(j), [MF], j + ' : et ainsi de suite');
  // Le jour du lancement, rien n'est forcé encore — mais le programme se lit.
  const v11 = vues[jours.indexOf('2026-12-11')];
  assert.equal(v11.force, false);
  assert.deepEqual(v11.programme, { depuis: '2026-12-12', jusqua: '2026-12-20', actifs: [Z] });
  assert.deepEqual(v11.repos, []);
  // Dès le 12, Mini-Fever se repose, et sait quand il revient : le lundi 21.
  for (const j of joursDe('2026-12-12', 9)) {
    const v = vues[jours.indexOf(j)];
    assert.equal(v.force, true, j);
    assert.deepEqual(v.repos, [MF], j);
    assert.deepEqual(v.retours, { [MF]: '2026-12-21' }, j);
  }
  // Le programme passé, il n'en reste rien : le roulement seul.
  const v21 = vues[jours.indexOf('2026-12-21')];
  assert.equal(v21.force, false);
  assert.equal(v21.programme, null);
  assert.deepEqual(v21.retours, { [Z]: '2026-12-28' });
}

test('le lancement de Zibal, sur un serveur qui n’a jamais connu les invités', () => {
  const L = lancementDuServeur('zibal-2026-12');
  const jours = joursDe('2026-12-11', 35);
  // Le serveur pose le programme au démarrage, puis calcule chaque jour.
  const etat = R.forcer(null, '2026-12-11', L.actifs, { depuis: L.depuis, jusqua: L.jusqua });
  verifierLancementZibal(derouler([MF, Z], jours, etat).vues, jours);
});

test('le lancement de Zibal, sur un serveur où Mini-Fever était déjà seul invité', () => {
  const L = lancementDuServeur('zibal-2026-12');
  // L'état d'avant : Mini-Fever seul dans le lot depuis des semaines.
  let etat = derouler([MF], joursDe('2026-11-23', 18), null).etat;
  assert.equal(etat.lundi, '2026-12-07');
  etat = R.forcer(etat, '2026-12-11', L.actifs, { depuis: L.depuis, jusqua: L.jusqua });
  const jours = joursDe('2026-12-11', 35);
  verifierLancementZibal(derouler([MF, Z], jours, etat).vues, jours);
});

test('un redémarrage tardif : le programme s’applique tel quel, ou plus du tout', () => {
  const L = lancementDuServeur('zibal-2026-12');
  // Redémarré le mardi 15 seulement : Zibal seul jusqu'au 20, Mini-Fever le 21.
  let jours = joursDe('2026-12-15', 14);
  let etat = R.forcer(derouler([MF], joursDe('2026-12-07', 8), null).etat, '2026-12-15', L.actifs, { depuis: L.depuis, jusqua: L.jusqua });
  let { vues } = derouler([MF, Z], jours, etat);
  for (const j of joursDe('2026-12-15', 6)) assert.deepEqual(vues[jours.indexOf(j)].actifs, [Z], j);
  for (const j of joursDe('2026-12-21', 7)) assert.deepEqual(vues[jours.indexOf(j)].actifs, [MF], j);
  // Sans programme (redémarré après le 20) : une arrivée ordinaire — en plus
  // cette semaine-là, son tour le lundi suivant.
  jours = joursDe('2026-12-23', 14);
  ({ vues } = derouler([MF, Z], jours, derouler([MF], joursDe('2026-12-07', 16), null).etat));
  assert.deepEqual(vues[0].actifs, [MF, Z]);
  assert.deepEqual(vues[jours.indexOf('2026-12-28')].actifs, [Z]);
  assert.deepEqual(vues[jours.indexOf('2027-01-04')].actifs, [MF]);
});

test('une force qui finit en pleine semaine rend la main le lendemain ; l’ancienne forme se relit', () => {
  const lot = ['fever', 'zibal'];
  let etat = R.semaine(lot, null, jour(0)).etat;                 // installation
  etat = R.semaine(lot, etat, jour(7)).etat;                      // semaine du 21 : le tour de zibal
  assert.deepEqual(R.semaine(lot, etat, jour(7)).actifs, ['zibal']);
  // Fever imposé du lundi au mercredi : jeudi, le choix du roulement revient.
  etat = R.forcer(etat, jour(7), ['fever'], { depuis: jour(7), jusqua: jour(9) });
  const s = R.semaine(lot, etat, jour(8));
  assert.deepEqual([s.actifs, s.force, s.retours], [['fever'], true, { zibal: jour(10) }], 'le retour : jeudi, pas un lundi');
  const { vues } = derouler(lot, [jour(9), jour(10), jour(13), jour(14)], s.etat);
  assert.deepEqual(vues.map((v) => v.actifs), [['fever'], ['zibal'], ['zibal'], ['fever']]);
  assert.equal(vues[1].etat.force, null, 'la force passée ne se garde pas');
  // La semaine comptée est celle de qui jouait le dimanche : zibal — fever suit.
  // L'ancienne forme gardée en base, { lundi, actifs }, vaut la semaine de ce lundi.
  const ancien = Object.assign({}, R.semaine(lot, null, jour(0)).etat, { force: { lundi: jour(0), actifs: ['zibal'] } });
  const v = R.semaine(lot, ancien, jour(2));
  assert.deepEqual([v.actifs, v.force, v.programme], [['zibal'], true, { depuis: jour(0), jusqua: jour(6), actifs: ['zibal'] }]);
  assert.deepEqual(R.semaine(lot, v.etat, jour(7)).programme, null);
});

/*
 * UN JEU SORT DU CHALLENGE, UN AUTRE ARRIVE — le samedi 12 décembre 2026.
 *
 * Zibal (expérimental) quitte le lot, MiniCorridor y entre. La semaine qu'on
 * avait réservée à Zibal tombe avec lui ; Mini-Fever, qui se reposait pour lui
 * laisser la place, revient aussitôt ; MiniCorridor, qui arrive, joue tout de
 * suite en plus et prend son tour le lundi 14. Quel que soit l'état que le
 * serveur gardait la veille.
 */
function verifierArriveeCorridor(etatDeLaVeille, quoi) {
  const jours = joursDe('2026-12-12', 30);
  const { vues } = derouler([MF, MC], jours, etatDeLaVeille);
  const le = (j) => vues[jours.indexOf(j)];
  for (const j of ['2026-12-12', '2026-12-13']) {
    assert.deepEqual(le(j).actifs, [MF, MC], quoi + ' — ' + j + ' : Mini-Fever revenu, Mini-Corridor arrivé');
    assert.deepEqual([le(j).force, le(j).programme, le(j).repos], [false, null, []], quoi + ' — plus rien d’imposé');
  }
  assert.equal(le('2026-12-12').etat.force, null, quoi + ' — la force de Zibal n’est plus gardée');
  for (const j of joursDe('2026-12-14', 7)) assert.deepEqual(le(j).actifs, [MC], quoi + ' — ' + j + ' : le tour de Mini-Corridor');
  for (const j of joursDe('2026-12-21', 7)) assert.deepEqual(le(j).actifs, [MF], quoi + ' — ' + j + ' : le tour de Mini-Fever');
  for (const j of joursDe('2026-12-28', 7)) assert.deepEqual(le(j).actifs, [MC], quoi + ' — ' + j);
  assert.deepEqual(le('2026-12-14').retours, { [MF]: '2026-12-21' });
  assert.ok(!('zibal_classic' in le('2026-12-14').etat.vus), 'Zibal ne compte plus dans les tours');
}

test('Zibal sort du Challenge, MiniCorridor arrive : la semaine réservée tombe, chacun reprend son tour', () => {
  // 1. Le serveur avait posé le lancement de Zibal la veille (état neuf, ou
  //    Mini-Fever déjà seul invité) et tourné jusqu'au 12 : Zibal seul ce jour-là.
  for (const [quoi, depart] of [['serveur neuf la veille', null], ['Mini-Fever déjà seul invité', derouler([MF], joursDe('2026-11-23', 18), null).etat]]) {
    let etat = R.forcer(depart, '2026-12-11', LANCEMENT.actifs, LANCEMENT);
    const avant = derouler([MF, Z], ['2026-12-11', '2026-12-12'], etat);
    assert.deepEqual(avant.vues[1].actifs, [Z], quoi + ' : la veille au soir, Zibal seul');
    verifierArriveeCorridor(avant.etat, quoi);
    // (Redémarré le 11 puis plus du tout : l'état date du 11.)
    etat = derouler([MF, Z], ['2026-12-11'], R.forcer(depart, '2026-12-11', LANCEMENT.actifs, LANCEMENT)).etat;
    verifierArriveeCorridor(etat, quoi + ', état du 11');
  }
  // 2. Le serveur n'avait jamais redémarré avec Zibal : Mini-Fever seul, ou rien du tout.
  verifierArriveeCorridor(derouler([MF], joursDe('2026-11-23', 19), null).etat, 'jamais vu Zibal');
  verifierArriveeCorridor(null, 'aucun état');
});
