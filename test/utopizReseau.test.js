/*
 * UTOPIZ EN LIGNE — le pont réseau (public/utopiz/server/net.js).
 *
 * Le module ne touche aucune socket : il reçoit des actions et rend des
 * messages { to, xml }. On le tient donc ici tout seul, avec une horloge
 * qu'on avance à la main. Ce qu'on vérifie :
 *
 *   · LE SALON : qui est là, qui cherche, la partie qui part dès que deux
 *     joueurs se cherchent ; le défi ; les refus (joueur pris, joueur parti) ;
 *   · LE SECRET — ce qui fait le jeu : tant que les deux plans ne sont pas
 *     rendus, AUCUN message ne porte un plan ; « untel est prêt », c'est tout ;
 *     puis les deux sont dévoilés d'un coup, à tous les deux ;
 *   · un plan ne se reprend pas ; un plan que les règles refusent vaut « je
 *     passe » ; un plan en retard ne compte pas pour la manche suivante ;
 *   · L'HORLOGE : à l'échéance, ce qui manque vaut « je passe » — et la manche
 *     d'après laisse le temps de REGARDER la précédente avant de compter ;
 *   · LA COUPURE : le joueur qui revient retrouve l'état entier, son plan à
 *     lui, jamais celui de l'autre ; celui qui ne revient pas perd par
 *     forfait ; hors partie, il quitte simplement le salon ;
 *   · L'ABANDON ;
 *   · UNE PARTIE ENTIÈRE, jouée par deux robots à travers le pont : les sept
 *     manches, le même état que le moteur seul, un seul vainqueur annoncé.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const E = require('../public/utopiz/engine.js');
const Bot = require('../public/utopiz/bot.js');
const { UtopizNet } = require('../public/utopiz/server/net.js');

// Un pont avec son horloge à la main, et ce qu'il a annoncé à l'hôte.
function pont(opts) {
  const h = { t: 1000000, resultats: [] };
  h.net = new UtopizNet(Object.assign({
    clock: () => h.t,
    onResult: (sess, gagnant, raison) => h.resultats.push({ g: sess.id, gagnant, raison }),
  }, opts || {}));
  return h;
}
// Les messages reçus par un joueur, et un attribut d'une balise.
const pour = (msgs, u) => msgs.filter((m) => m.to.includes(u)).map((m) => m.xml);
const attr = (xml, n) => { const m = new RegExp('\\b' + n + '="([^"]*)"').exec(xml); return m ? m[1] : null; };
const genre = (xml) => attr(xml, 'e');
const le = (xmls, e) => xmls.filter((x) => genre(x) === e);
// Deux joueurs au salon, la partie lancée : rend les deux balises `start`.
function duel(h) {
  h.net.handle('ana', { a: 'hello', n: 'Ana', f: 'bouilleA' });
  h.net.handle('bob', { a: 'hello', n: 'Bob', f: 'bouilleB' });
  h.net.handle('ana', { a: 'seek' });
  const m = h.net.handle('bob', { a: 'seek' });
  return { ana: le(pour(m, 'ana'), 'start')[0], bob: le(pour(m, 'bob'), 'start')[0], tout: m };
}
// Un tirage reproductible, pour les robots.
function graine(s) { let a = s >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

test('le salon : qui est là, qui cherche ; la partie part dès que deux joueurs se cherchent, chacun avec son numéro', () => {
  const h = pont();
  let m = h.net.handle('ana', { a: 'hello', n: 'Ana', f: 'bouilleA' });
  assert.deepStrictEqual(m.map((x) => x.to), [['ana']]);
  assert.match(m[0].xml, /^<uz e="lobby"><pl u="ana" n="Ana" s="idle" f="bouilleA"\/><\/uz>$/);
  m = h.net.handle('bob', { a: 'hello', n: 'Bob <b>', f: 'bouilleB' });
  assert.deepStrictEqual(m[0].to.slice().sort(), ['ana', 'bob'], 'tout le salon apprend l’arrivée');
  assert.match(m[0].xml, /n="Bob &lt;b&gt;"/, 'un nom ne casse pas la balise');

  m = h.net.handle('ana', { a: 'seek' });
  assert.match(m[0].xml, /<pl u="ana"[^>]*s="waiting"/);
  assert.strictEqual(le(m.map((x) => x.xml), 'start').length, 0, 'seule, elle attend');
  // Elle se ravise, puis cherche à nouveau.
  m = h.net.handle('ana', { a: 'cancel' });
  assert.match(m[0].xml, /<pl u="ana"[^>]*s="idle"/);
  h.net.handle('ana', { a: 'seek' });

  m = h.net.handle('bob', { a: 'seek' });
  const a = le(pour(m, 'ana'), 'start'), b = le(pour(m, 'bob'), 'start');
  assert.strictEqual(a.length, 1); assert.strictEqual(b.length, 1);
  assert.strictEqual(attr(a[0], 'me'), '0', 'la première à chercher tient la tour de gauche');
  assert.strictEqual(attr(b[0], 'me'), '1');
  assert.strictEqual(attr(a[0], 'g'), attr(b[0], 'g'), 'la même partie');
  assert.strictEqual(attr(a[0], 'st'), E.etatEnTexte(E.nouvellePartie()), 'l’état de départ');
  assert.strictEqual(attr(a[0], 'd'), '40000', 'quarante secondes pour préparer son coup');
  assert.strictEqual(attr(a[0], 'r0') + attr(a[0], 'r1'), '00');
  assert.strictEqual(attr(a[0], 'p'), null, 'pas de plan au départ');
  assert.match(a[0], /<p u="ana" n="Ana" f="bouilleA"\/><p u="bob" n="Bob &lt;b&gt;" f="bouilleB"\/>/, 'les deux joueurs, dans l’ordre des tours');
  const salon = le(pour(m, 'ana'), 'lobby')[0];
  assert.match(salon, /<pl u="ana"[^>]*s="playing"/); assert.match(salon, /<pl u="bob"[^>]*s="playing"/);

  // Un troisième arrive : il voit les deux en partie, et ne peut pas les défier.
  h.net.handle('cleo', { a: 'hello', n: 'Cléo' });
  assert.match(h.net.handle('cleo', { a: 'list' })[0].xml, /<pl u="cleo"[^>]*s="idle"/);
  assert.strictEqual(attr(pour(h.net.handle('cleo', { a: 'challenge', u: 'ana' }), 'cleo')[0], 'm'), 'target-busy');
  assert.strictEqual(attr(pour(h.net.handle('cleo', { a: 'challenge', u: 'personne' }), 'cleo')[0], 'm'), 'unknown-player');
  assert.strictEqual(attr(pour(h.net.handle('ana', { a: 'seek' }), 'ana')[0], 'm'), 'already-busy', 'on ne cherche pas en pleine partie');
  assert.strictEqual(attr(h.net.handle('cleo', { a: 'danse' })[0].xml, 'm'), 'unknown-action');
  assert.match(h.net.handle('cleo', { a: 'ping', t: '42' })[0].xml, /^<uz e="pong" t="42" st="1000000"\/>$/);
});

test('le défi lance la partie tout de suite : le défieur à gauche', () => {
  const h = pont();
  h.net.handle('ana', { a: 'hello', n: 'Ana' });
  h.net.handle('bob', { a: 'hello', n: 'Bob' });
  const m = h.net.handle('bob', { a: 'challenge', u: 'ana' });
  assert.strictEqual(attr(le(pour(m, 'bob'), 'start')[0], 'me'), '0');
  assert.strictEqual(attr(le(pour(m, 'ana'), 'start')[0], 'me'), '1');
  // En partie, on ne défie plus personne — et on ne se défie jamais soi-même.
  h.net.handle('cleo', { a: 'hello', n: 'Cléo' });
  assert.strictEqual(attr(pour(h.net.handle('bob', { a: 'challenge', u: 'cleo' }), 'bob')[0], 'm'), 'challenger-busy');
  assert.strictEqual(attr(pour(h.net.handle('cleo', { a: 'challenge', u: 'cleo' }), 'cleo')[0], 'm'), 'self-challenge');
});

test('LE SECRET : tant que les deux plans ne sont pas là, aucun message n’en porte un — puis les deux sont dévoilés ensemble', () => {
  const h = pont();
  duel(h);
  // Ana rend son plan : un Ravitaillement au sommet.
  let m = h.net.handle('ana', { a: 'plan', n: '1', p: 'S' });
  assert.deepStrictEqual(m.map((x) => x.xml), ['<uz e="pret" j="0"/>'], '« Ana est prête » — et rien d’autre');
  assert.deepStrictEqual(m[0].to.slice().sort(), ['ana', 'bob']);
  // Un plan ne se reprend pas : son deuxième envoi ne change rien, et ne dit rien.
  assert.deepStrictEqual(h.net.handle('ana', { a: 'plan', n: '1', p: 'B' }), []);
  // Bob rend le sien : la manche se joue, les deux plans sortent d'un coup.
  m = h.net.handle('bob', { a: 'plan', n: '1', p: 'd' });
  assert.deepStrictEqual(m.map((x) => genre(x.xml)), ['pret', 'manche']);
  const manche = m[1];
  assert.deepStrictEqual(manche.to.slice().sort(), ['ana', 'bob'], 'la même annonce pour les deux');
  assert.strictEqual(attr(manche.xml, 'n'), '1');
  assert.strictEqual(attr(manche.xml, 'p0'), 'S', 'le premier plan d’Ana, pas le second');
  assert.strictEqual(attr(manche.xml, 'p1'), 'd', 'la minuscule : posé à la base');
  // L'état d'après est celui que le moteur calcule — les écrans le vérifient.
  const attendu = E.resoudre(E.nouvellePartie(), [E.planDepuisTexte('S'), E.planDepuisTexte('d')]).etat;
  assert.strictEqual(attr(manche.xml, 'st'), E.etatEnTexte(attendu));
  assert.strictEqual(attr(manche.xml, 'st'), '2|S1|D3|4|3|');
  assert.strictEqual(attr(manche.xml, 'd'), '40000');
});

test('un plan que les règles refusent vaut « je passe » ; un plan en retard ne compte pas pour la manche d’après', () => {
  const h = pont();
  duel(h);
  // Deux jetons, une action : deux blocs, c'est trop ; une Attaque puis rien d'autre passerait.
  h.net.handle('ana', { a: 'plan', n: '1', p: 'DD' });
  let m = h.net.handle('bob', { a: 'plan', n: '1', p: 'A' });
  const manche = le(m.map((x) => x.xml), 'manche')[0];
  assert.strictEqual(attr(manche, 'p0'), '', 'le plan refusé est un plan vide');
  assert.strictEqual(attr(manche, 'p1'), 'A');
  assert.strictEqual(attr(manche, 'st'), '2||A1|4|2|');
  // Un plan étiqueté « manche 1 » qui arrive pendant la manche 2 : ignoré, sans un mot.
  assert.deepStrictEqual(h.net.handle('ana', { a: 'plan', n: '1', p: 'D' }), []);
  assert.deepStrictEqual(h.net.handle('ana', { a: 'plan', p: 'D' }), [], 'sans numéro de manche non plus');
  // Des lettres inconnues sont laissées de côté ; le reste se joue.
  m = h.net.handle('ana', { a: 'plan', n: '2', p: 'x?D<' });
  assert.deepStrictEqual(m.map((x) => x.xml), ['<uz e="pret" j="0"/>']);
  m = h.net.handle('bob', { a: 'plan', n: '2', p: '' });
  assert.strictEqual(attr(le(m.map((x) => x.xml), 'manche')[0], 'p0'), 'D');
  // Hors partie, un plan n'a pas de sens.
  h.net.handle('cleo', { a: 'hello', n: 'Cléo' });
  assert.strictEqual(attr(h.net.handle('cleo', { a: 'plan', n: '1', p: 'D' })[0].xml, 'm'), 'not-in-game');
});

test('l’horloge : à l’échéance, ce qui manque vaut « je passe » ; la manche suivante laisse le temps de regarder la précédente', () => {
  const h = pont();
  duel(h);
  const t0 = h.t;
  h.net.handle('ana', { a: 'plan', n: '1', p: 'A' });
  // Quarante secondes, plus la marge du réseau : avant, rien ne bouge.
  h.t = t0 + 40000 + 2499;
  assert.deepStrictEqual(h.net.tick(), []);
  h.t = t0 + 40000 + 2500;
  let m = h.net.tick();
  assert.deepStrictEqual(m.map((x) => genre(x.xml)), ['manche'], 'la manche se joue sans Bob');
  assert.strictEqual(attr(m[0].xml, 'p0'), 'A');
  assert.strictEqual(attr(m[0].xml, 'p1'), '');
  // La manche 2 : le temps de la préparer se compte APRÈS le film de la manche 1.
  const film = E.dureeDeResolution(E.resoudre(E.nouvellePartie(), [E.planDepuisTexte('A'), []]).evenements);
  assert.ok(film >= 1000, 'une pose se regarde : ' + film + ' ms');
  const t1 = h.t;
  h.t = t1 + film + 40000 + 2499;
  assert.deepStrictEqual(h.net.tick(), []);
  // Personne ne joue plus : les manches passent une à une, jusqu'à la septième.
  let fin = null;
  for (let i = 0; i < 12 && !fin; i++) {
    h.t += 60000;
    m = h.net.tick();
    fin = le(m.map((x) => x.xml), 'end')[0] || null;
  }
  assert.ok(fin, 'la partie se termine toute seule');
  // Ana a une tour d'un étage, Bob aucune.
  assert.strictEqual(attr(fin, 'w'), '0');
  assert.strictEqual(attr(fin, 'r'), 'hauteur');
  assert.match(attr(fin, 'st'), /^7\|A1\|\|\d+\|\d+\|0$/);
  assert.deepStrictEqual(h.resultats, [{ g: 'g1', gagnant: 0, raison: 'hauteur' }]);
  // Le salon est libre à nouveau, et plus rien ne sonne.
  assert.match(h.net.handle('ana', { a: 'list' })[0].xml, /<pl u="ana"[^>]*s="idle"[^>]*\/><pl u="bob"[^>]*s="idle"[^>]*\/>/);
  h.t += 600000;
  assert.deepStrictEqual(h.net.tick(), []);
});

test('la coupure : celui qui revient retrouve l’état entier et SON plan — jamais celui de l’autre', () => {
  const h = pont();
  duel(h);
  h.net.handle('ana', { a: 'plan', n: '1', p: 'S' });
  h.net.handle('bob', { a: 'plan', n: '1', p: 'B' });
  // Manche 2 : Ana rend son plan, puis son téléphone passe en arrière-plan.
  h.net.handle('ana', { a: 'plan', n: '2', p: 'DS' });   // deux actions ? non : une seule → refusé, plan vide
  h.t += 5000;
  assert.deepStrictEqual(h.net.onDisconnect('ana'), [], 'en pleine partie, une coupure ne dit rien à personne');
  assert.deepStrictEqual([h.net.enPartie('ana'), h.net.enPartie('bob'), h.net.enPartie('personne')], [true, true, false], 'sa partie l’attend');
  assert.match(h.net.handle('bob', { a: 'list' })[0].xml, /<pl u="ana"[^>]*s="playing"/, 'elle reste en partie');
  // Elle revient avant le délai.
  h.t += 20000;
  let m = h.net.handle('ana', { a: 'hello', n: 'Ana' });
  let reprise = le(pour(m, 'ana'), 'start')[0];
  assert.ok(reprise, 'l’état entier lui est rendu');
  assert.strictEqual(pour(m, 'bob').filter((x) => genre(x) === 'start').length, 0, 'Bob, lui, n’est pas relancé');
  assert.strictEqual(attr(reprise, 'me'), '0');
  assert.strictEqual(attr(reprise, 'st'), '2|S1|B1|4|3|');
  assert.strictEqual(attr(reprise, 'r0') + attr(reprise, 'r1'), '10', 'elle avait déjà rendu son plan');
  assert.strictEqual(attr(reprise, 'p'), '', 'le sien (vide : il avait été refusé)');
  assert.ok(Number(attr(reprise, 'd')) < 40000 && Number(attr(reprise, 'd')) > 0, 'ce qu’il reste de la manche : ' + attr(reprise, 'd'));
  // Bob rend son plan et tombe à son tour : à son retour il a SON plan… mais la manche est déjà jouée.
  m = h.net.handle('bob', { a: 'plan', n: '2', p: 'A' });
  assert.deepStrictEqual(m.map((x) => genre(x.xml)), ['pret', 'manche']);
  // Manche 3 : Bob seul a rendu son plan ; Ana tombe et revient — elle ne doit rien en voir.
  h.net.handle('bob', { a: 'plan', n: '3', p: 'D' });
  h.net.onDisconnect('ana');
  h.t += 1000;
  m = h.net.handle('ana', { a: 'hello', n: 'Ana' });
  reprise = le(pour(m, 'ana'), 'start')[0];
  assert.strictEqual(attr(reprise, 'r0') + attr(reprise, 'r1'), '01', 'elle sait que Bob est prêt');
  assert.strictEqual(attr(reprise, 'p'), null, 'et rien de ce qu’il a préparé');
  assert.doesNotMatch(m.map((x) => x.xml).join(''), /p0=|p1=/);
  // Le délai n'a pas couru contre elle : revenue, elle n'est plus « absente ».
  h.t += 44000;
  assert.strictEqual(le(h.net.tick().map((x) => x.xml), 'end').length, 0);
});

test('celui qui ne revient pas perd par forfait ; hors partie, une coupure le sort simplement du salon', () => {
  const h = pont();
  duel(h);
  h.net.handle('ana', { a: 'plan', n: '1', p: 'D' });
  h.net.handle('bob', { a: 'plan', n: '1', p: 'D' });
  h.net.onDisconnect('bob');
  // Pendant son absence l'horloge tourne : la manche 2 sonne et se joue sans
  // personne (Ana attendait) — la partie ne s'arrête pas pour autant.
  h.t += 44999;
  const avant = h.net.tick().map((x) => x.xml);
  assert.deepStrictEqual(avant.map(genre), ['manche'], 'quarante-cinq secondes pour revenir : pas encore de forfait');
  assert.strictEqual(attr(avant[0], 'st'), '3|D3|D3|5|5|');
  h.t += 1;
  const m = h.net.tick();
  const fin = le(m.map((x) => x.xml), 'end')[0];
  assert.strictEqual(attr(fin, 'w'), '0', 'Ana gagne');
  assert.strictEqual(attr(fin, 'r'), 'deconnexion');
  assert.strictEqual(attr(fin, 'st'), '3|D3|D3|5|5|0', 'la partie s’arrête où elle en était');
  assert.deepStrictEqual(h.resultats, [{ g: 'g1', gagnant: 0, raison: 'deconnexion' }]);
  // Bob a quitté le salon avec sa partie ; Ana y est libre.
  const salon = le(m.map((x) => x.xml), 'lobby').pop();
  assert.match(salon, /^<uz e="lobby"><pl u="ana"[^>]*s="idle"[^>]*\/><\/uz>$/);
  h.t += 600000;
  assert.deepStrictEqual(h.net.tick(), [], 'le forfait n’est prononcé qu’une fois');

  // Hors partie : la coupure retire le joueur, les autres l'apprennent.
  h.net.handle('cleo', { a: 'hello', n: 'Cléo' });
  const d = h.net.onDisconnect('ana');
  assert.deepStrictEqual(d.map((x) => x.to), [['cleo']]);
  assert.doesNotMatch(d[0].xml, /u="ana"/);
  assert.deepStrictEqual(h.net.onDisconnect('inconnu'), []);
});

test('l’abandon : l’autre gagne, tout de suite ; les deux retrouvent le salon', () => {
  const h = pont();
  duel(h);
  const m = h.net.handle('ana', { a: 'part' });
  const fin = le(m.map((x) => x.xml), 'end')[0];
  assert.deepStrictEqual(m[0].to.slice().sort(), ['ana', 'bob']);
  assert.strictEqual(attr(fin, 'w'), '1');
  assert.strictEqual(attr(fin, 'r'), 'abandon');
  assert.deepStrictEqual(h.resultats, [{ g: 'g1', gagnant: 1, raison: 'abandon' }]);
  assert.strictEqual(attr(h.net.handle('bob', { a: 'plan', n: '1', p: 'D' })[0].xml, 'm'), 'not-in-game');
  assert.deepStrictEqual([h.net.enPartie('ana'), h.net.enPartie('bob')], [false, false], 'plus de partie qui attende');
  // Ils peuvent rejouer : une nouvelle partie, un nouvel identifiant.
  h.net.handle('ana', { a: 'seek' });
  const m2 = h.net.handle('bob', { a: 'seek' });
  assert.strictEqual(attr(le(pour(m2, 'ana'), 'start')[0], 'g'), 'g2');
  // « Quitter » hors partie ne fait de mal à personne.
  h.net.handle('cleo', { a: 'hello', n: 'Cléo' });
  assert.strictEqual(le(h.net.handle('cleo', { a: 'part' }).map((x) => x.xml), 'end').length, 0);
});

test('l’hôte peut refuser une partie qui se forme : chacun l’apprend, rien ne démarre', () => {
  const vus = [];
  const h = pont({ onMatchForming: (joueurs) => { vus.push(joueurs.slice()); return { ok: false, blocked: ['bob'] }; } });
  const d = duel(h);
  assert.deepStrictEqual(vus, [['ana', 'bob']]);
  assert.strictEqual(d.ana, undefined); assert.strictEqual(d.bob, undefined);
  assert.strictEqual(attr(pour(d.tout, 'bob')[0], 'm'), 'refus');
  assert.strictEqual(attr(pour(d.tout, 'ana')[0], 'm'), 'opp-refus');
  assert.deepStrictEqual(Object.keys(h.net.sessions), []);
  assert.match(h.net.handle('ana', { a: 'list' })[0].xml, /<pl u="ana"[^>]*s="idle"[^>]*\/><pl u="bob"[^>]*s="idle"[^>]*\/>/);
});

test('une partie entière, deux robots à travers le pont : sept manches, l’état du moteur, un seul vainqueur', () => {
  for (const g of [1, 7, 23, 104]) {
    const h = pont();
    const rng = graine(g);
    duel(h);
    let etat = E.nouvellePartie();
    let fin = null, manches = 0;
    while (!fin) {
      const plans = [Bot.choisir(etat, 0, 0.9, rng), Bot.choisir(etat, 1, 0.5, rng)];
      const n = String(etat.manche);
      const m1 = h.net.handle('bob', { a: 'plan', n, p: E.planEnTexte(plans[1]) });
      assert.deepStrictEqual(m1.map((x) => x.xml), ['<uz e="pret" j="1"/>']);
      const m2 = h.net.handle('ana', { a: 'plan', n, p: E.planEnTexte(plans[0]) });
      const manche = le(m2.map((x) => x.xml), 'manche')[0];
      etat = E.resoudre(etat, plans).etat;
      manches++;
      assert.strictEqual(attr(manche, 'st'), E.etatEnTexte(etat), 'graine ' + g + ', manche ' + n);
      assert.strictEqual(attr(manche, 'p0'), E.planEnTexte(plans[0]));
      assert.strictEqual(attr(manche, 'p1'), E.planEnTexte(plans[1]));
      fin = le(m2.map((x) => x.xml), 'end')[0] || null;
      assert.ok(manches <= 7, 'pas de huitième manche');
    }
    assert.strictEqual(manches, 7);
    assert.ok(etat.finie);
    assert.strictEqual(attr(fin, 'w'), String(etat.gagnant), 'graine ' + g);
    assert.ok(['hauteur', 'solidite', 'jetons', 'nulle'].includes(attr(fin, 'r')), attr(fin, 'r'));
    assert.strictEqual(h.resultats.length, 1);
    assert.deepStrictEqual(Object.keys(h.net.sessions), []);
  }
});
