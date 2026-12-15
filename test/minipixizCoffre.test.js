'use strict';
/*
 * MINIPIXIZ — LE COFFRE, LES CLASSES GELÉES, LES COMMANDES EN LECTURE SEULE,
 * ET LA MAIN (public/minipixiz/coffre.js, game.js, rejeu.js ;
 * antitricheLight.indicesMain).
 *
 * Quatre failles signalées sur l'arbre creux : (1) les modules du jeu restaient
 * sur `window`, les pièges ne couvraient que cinq noms ; (2) les prototypes des
 * classes se remplaçaient ; (3) les commandes du moteur étaient un objet
 * ordinaire ; (4) le rejeu du serveur dit qu'une partie est valide, pas qui l'a
 * jouée. Ensemble : un script de page tenait la partie et jouait à la place du
 * joueur, sans un seul événement fabriqué.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const DOSSIER = path.join(ROOT, 'public/minipixiz');
const lire = (f) => fs.readFileSync(path.join(DOSSIER, f), 'utf8');
const Coffre = require('../public/minipixiz/coffre.js');
const AT = require('../antitricheLight.js');
const A = require('./aideAntitriche.js');

const MODULES = ['engine', 'items', 'faerie', 'combat', 'nuit', 'bassin', 'langue', 'missions', 'lieux', 'rejeu', 'sorts'];

// Une page factice : le coffre, puis les modules, comme index.html les charge.
function page() {
  const fenetre = {};
  fenetre.window = fenetre;
  vm.createContext(fenetre);
  vm.runInContext(lire('coffre.js'), fenetre, { filename: 'coffre.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/journal-partie.js'), 'utf8'), fenetre, { filename: 'journal-partie.js' });
  // Ce que fait un module : il attrape le coffre au chargement et le garde.
  const coffre = fenetre.MinipixizCoffre;
  for (const m of MODULES) vm.runInContext(lire(m + '.js'), fenetre, { filename: m + '.js' });
  return { fenetre, coffre };
}

test('faille 1 — les modules se rangent dans le coffre, pas sur window', () => {
  const { fenetre, coffre } = page();
  const surWindow = Object.getOwnPropertyNames(fenetre).filter((k) => /^Minipixiz/.test(k));
  assert.deepEqual(surWindow, ['MinipixizCoffre'], 'seul le coffre, le temps du chargement');
  assert.ok(!Object.keys(fenetre).includes('MinipixizCoffre'), 'et il ne s’énumère pas');
  for (const n of ['MinipixizEngine', 'MinipixizLieux', 'MinipixizFee', 'MinipixizCombat', 'MinipixizRejeu', 'MinipixizSorts']) {
    assert.ok(coffre[n], n + ' est au coffre');
  }
  // Aucun fichier du jeu ne pose ni ne cherche plus un module sur window.
  for (const f of fs.readdirSync(DOSSIER).filter((x) => x.endsWith('.js') && x !== 'coffre.js').concat(['index.html'])) {
    const src = lire(f).replace(/MinipixizCoffre/g, '');
    assert.doesNotMatch(src, /\b(?:window|racine)\.Minipixiz[A-Z]/, f + ' : passe par le coffre');
  }
  const html = lire('index.html');
  assert.ok(html.indexOf('/minipixiz/coffre.js') < html.indexOf('/minipixiz/engine.js'), 'le coffre est chargé avant les modules');
  assert.match(html, /coffre\.sceller\(\{ local: EN_LOCAL, geler: \/\[\?&\]gel=1\(&\|\$\)\/\.test\(location\.search\),\s*piege: window\.GardeEntrees && window\.GardeEntrees\.piege \}\)/);
});

test('faille 1 — scellé, le coffre quitte window et ses noms deviennent des pièges', () => {
  const { fenetre, coffre } = page();
  let pieges = null;
  const noms = coffre.sceller({ local: false, piege: (l) => { pieges = l; } });
  assert.equal(fenetre.MinipixizCoffre, undefined, 'le coffre n’est plus sur window');
  assert.deepEqual(Object.getOwnPropertyNames(fenetre).filter((k) => /^Minipixiz/.test(k)), []);
  assert.ok(noms.includes('MinipixizEngine') && noms.includes('MinipixizRejeu'));
  assert.deepEqual(pieges, noms.concat(['MinipixizCoffre']), 'chaque nom, et celui du coffre, est piégé');
  assert.ok(!noms.includes('sceller'), 'sceller ne passe pas pour un module');
  // Sceller deux fois ne rouvre rien.
  let encore = 0;
  coffre.sceller({ piege: () => { encore++; } });
  assert.equal(encore, 0);
});

test('faille 1 — le vrai piège : qui lit un nom du jeu est compté, et ne reçoit rien', () => {
  const { fenetre, coffre } = page();
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/garde-entrees.js'), 'utf8'), fenetre, { filename: 'garde-entrees.js' });
  coffre.sceller({ local: false, piege: fenetre.GardeEntrees.piege });
  assert.deepEqual(JSON.parse(JSON.stringify(fenetre.GardeEntrees.bilan().sondes)), {}, 'rien tant qu’on ne vise pas un nom');
  assert.equal(vm.runInContext('window.MinipixizEngine', fenetre), undefined);
  assert.equal(vm.runInContext('typeof MinipixizCoffre', fenetre), 'undefined');
  vm.runInContext('window.MinipixizLieux = { faux: true }', fenetre);
  assert.equal(fenetre.MinipixizLieux, undefined, 'et on n’y pose rien non plus');
  const sondes = fenetre.GardeEntrees.bilan().sondes;
  assert.ok(sondes.MinipixizEngine >= 1 && sondes.MinipixizCoffre >= 1 && sondes.MinipixizLieux >= 2);
});

test('en local, les noms restent lisibles pour les vérifications ; gelés seulement sur demande', () => {
  // Par défaut : rien de gelé — les vérifications posent leurs doublures sur le jeu.
  let p = page();
  p.coffre.sceller({ local: true, geler: false, piege: () => assert.fail('pas de piège en local') });
  assert.strictEqual(p.fenetre.MinipixizEngine, p.coffre.MinipixizEngine);
  assert.equal(p.fenetre.MinipixizCoffre, undefined, 'le coffre, lui, quitte window partout');
  assert.ok(!Object.isFrozen(p.fenetre.MinipixizEngine.Jeu.prototype));
  assert.ok(!Object.keys(p.fenetre).some((k) => /^Minipixiz/.test(k)), 'les noms ne s’énumèrent pas');
  // `?gel=1` : comme sur le site, les pièges en moins.
  p = page();
  p.coffre.sceller({ local: true, geler: true });
  assert.ok(Object.isFrozen(p.fenetre.MinipixizEngine.Jeu.prototype));
  try { vm.runInContext('"use strict"; window.MinipixizEngine = {}', p.fenetre); } catch (e) { /* refusé */ }
  assert.strictEqual(p.fenetre.MinipixizEngine, p.coffre.MinipixizEngine, 'le nom ne se remplace pas');
  // Hors du local, `geler: false` ne dégèle rien.
  p = page();
  p.coffre.sceller({ local: false, geler: false });
  assert.ok(Object.isFrozen(p.coffre.MinipixizEngine.Jeu.prototype));
});

test('faille 2 — les classes et leurs prototypes sont gelés, jusqu’aux classes mères', () => {
  const { fenetre, coffre } = page();
  coffre.sceller({});
  const E = coffre.MinipixizEngine, X = coffre.MinipixizLieux;
  for (const [nom, cl] of [['Jeu', E.Jeu], ['Piece', E.Piece], ['Arbre', X.Arbre], ['Fee', coffre.MinipixizFee.Fee]]) {
    assert.ok(Object.isFrozen(cl) && Object.isFrozen(cl.prototype), nom + ' est gelée');
  }
  const mere = Object.getPrototypeOf(X.Arbre.prototype);
  assert.notStrictEqual(mere, vm.runInContext('Object.prototype', fenetre));
  assert.ok(Object.isFrozen(mere), 'la classe dont l’arbre hérite aussi');
  assert.ok(Object.isFrozen(E) && Object.isFrozen(coffre), 'on n’ajoute ni ne remplace un module');
  // L'attaque signalée : remplacer une méthode du moteur pour attraper la partie.
  const avant = E.Jeu.prototype.update;
  assert.throws(() => { 'use strict'; E.Jeu.prototype.update = function () {}; }, TypeError);
  assert.throws(() => Object.defineProperty(E.Jeu.prototype, 'update', { value() {} }), TypeError);
  assert.throws(() => { 'use strict'; E.Jeu = class {}; }, TypeError);
  assert.strictEqual(E.Jeu.prototype.update, avant);
  // Les tables que le jeu remplit en jouant ne sont pas gelées.
  assert.ok(!Object.isFrozen(E.COULEURS));
});

test('faille 2 — gelé, l’arbre se joue et s’enregistre encore (rejeu.brancher)', () => {
  const { coffre } = page();
  coffre.sceller({});
  const X = coffre.MinipixizLieux, PR = coffre.MinipixizRejeu;
  const lieu = new X.Arbre({ graine: 77, carte: null });
  const rec = PR.brancher(lieu);            // posait `lieu.update = …` : refusé sur un prototype gelé
  const en = lieu.jeu.entree;
  for (let i = 0; !lieu.fini && i < 200000; i++) {
    if (i % 9 === 0) { en.gauche = (i % 4) === 0; en.droite = (i % 4) === 2; en.tourner = (i % 27) === 0; en.bas = (i % 2) === 0; }
    lieu.update(0.533);
  }
  assert.ok(lieu.fini && rec.nombre > 100, 'la partie va au bout');
  const r = require('../public/minipixiz/rejeu.js').rejouer(require('../public/minipixiz/lieux.js'), 77, rec.journal());
  assert.ok(r.ok, r.raison);
  assert.equal(r.score, lieu.score, 'et le serveur la rejoue à l’identique');
});

// Le client, construit pour de bon sur une page factice (cf. minipixizPauseFenetre.test.js).
function client() {
  const E = require('../public/minipixiz/engine.js');
  const bus = () => { const e = {}; return { addEventListener(n, f) { (e[n] = e[n] || []).push(f); }, emettre(n, ev) { (e[n] || []).forEach((f) => f(ev)); } }; };
  const fenetre = Object.assign(bus(), {
    MinipixizLangue: require('../public/minipixiz/langue.js'), MinipixizEngine: E,
    MinipixizCombat: require('../public/minipixiz/combat.js'), devicePixelRatio: 1,
  });
  const doc = Object.assign(bus(), { hidden: false, body: { clientWidth: 0, clientHeight: 0 },
    createElement: () => ({ getContext: () => ({}), width: 0, height: 0 }), querySelectorAll: () => [], querySelector: () => null });
  new Function('window', 'document', 'navigator', 'Image', lire('game.js'))(fenetre, doc, { userAgent: '' }, function () {});
  const canevas = Object.assign(bus(), { getContext: () => ({}), parentElement: null, style: {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) });
  return { c: new fenetre.MinipixizClient.Client({ canvas: canevas, sprites: {} }), fenetre, E };
}

test('faille 3 — le moteur ne reçoit qu’une vue des commandes : ni écrite, ni remplacée', () => {
  const src = lire('game.js');
  assert.doesNotMatch(src, /this\.jeu\.entree = this\.entree/, 'plus d’objet partagé');
  assert.equal((src.match(/brancherCommandes\(this\.jeu, this\.entree\);/g) || []).length, 4, 'les quatre branchements passent par la vue');
  const bloc = src.match(/function vueDesCommandes[\s\S]*?\nfunction brancherCommandes[\s\S]*?\n}/);
  assert.ok(bloc, 'la vue existe');
  const { c, fenetre, E } = client();
  const brancher = new Function(bloc[0].replace(/^/, 'const VUES = new WeakMap();\n') + '\nreturn brancherCommandes;')();
  const jeu = new E.Jeu({ graine: 5 });
  brancher(jeu, c.entree);
  const vue = jeu.entree;
  assert.notStrictEqual(vue, c.entree);
  assert.ok(Object.isFrozen(vue));
  assert.deepEqual({ ...vue }, { gauche: false, droite: false, bas: false, tourner: false });
  // Le joueur appuie : le moteur le voit.
  fenetre.emettre('keydown', { key: 'ArrowLeft', keyCode: 37, preventDefault() {} });
  assert.equal(c.entree.gauche, true);
  assert.equal(vue.gauche, true, 'la vue suit les vraies commandes');
  // Un script qui tient la partie écrit dans les commandes : refusé.
  assert.throws(() => { 'use strict'; vue.droite = true; }, TypeError);
  assert.throws(() => { 'use strict'; jeu.entree = { gauche: false, droite: true, bas: true, tourner: true }; }, TypeError);
  assert.throws(() => Object.defineProperty(jeu, 'entree', { value: {} }), TypeError);
  assert.strictEqual(jeu.entree, vue);
  assert.equal(vue.droite, false);
  // Rebrancher la même partie (un niveau de donjon qui reprend) ne casse rien.
  assert.doesNotThrow(() => brancher(jeu, c.entree));
  // Et le moteur joue avec la vue comme avec l'objet d'avant.
  for (let i = 0; i < 50; i++) jeu.update(0.533);
});

test('faille 4 — la main : le joueur du banc ne lève aucun indice', () => {
  for (const g of [1, 7, 42, 1234]) {
    const p = A.arbreHonnete(g, g);
    const an = AT.analyserArbre({ graine: g, journal: p.journal });
    assert.ok(an.pieces >= AT.SEUILS.main.piecesMin);
    assert.deepEqual(AT.indicesMain(an), [], 'graine ' + g);
  }
});

test('faille 4 — la main : une machine se lit sur une seule partie, qui reste classée', () => {
  const p = A.arbreRobot(7, 1);
  const v = AT.verifierArbre({ graine: 7, journal: p.journal, scoreDeclare: p.score, dureeMs: p.tempsJeuMs + 5000 });
  assert.equal(v.verdict, 'conforme', 'la partie est valide : le rejeu ne peut pas dire qui l’a jouée');
  assert.equal(v.scoreVerifie, p.score);
  assert.ok(v.indices.some((i) => /régularité mécanique/.test(i)), v.indices.join(' | '));
  assert.ok(v.indices.some((i) => /aucune hésitation/.test(i)), v.indices.join(' | '));
});

test('faille 4 — la main : les trois signes, et leurs bornes', () => {
  const base = { pieces: 200, sansCommandePct: 0, correctionsPct: 30, deplacementsParPiece: 4,
    reaction: { med: 260, q10: 140, q90: 520, cv: 0.5 } };
  const avec = (o) => AT.indicesMain(Object.assign({}, base, o));
  assert.deepEqual(avec({}), [], 'une main : rien');
  assert.match(avec({ reaction: { med: 17, q10: 17, q90: 120, cv: 0.4 } })[0], /plus rapide qu'une main \(17 ms en médiane sur 200 pièces\)/);
  assert.match(avec({ reaction: { med: 250, q10: 240, q90: 270, cv: 0.05 } })[0], /régularité mécanique \(de 240 à 270 ms/);
  assert.match(avec({ correctionsPct: 0 })[0], /aucune hésitation en 200 pièces/);
  // Trop peu de pièces pour juger ; des pièces lâchées sans bouger ; une analyse en erreur.
  assert.deepEqual(avec({ pieces: 20, reaction: { med: 17, q10: 17, q90: 17, cv: 0 } }), []);
  assert.deepEqual(avec({ pieces: 60, correctionsPct: 0 }), [], 'soixante pièces sans aller-retour : pas encore un signe');
  assert.deepEqual(avec({ correctionsPct: 0, deplacementsParPiece: 0.2 }), [], 'qui ne déplace rien ne peut pas hésiter');
  assert.deepEqual(avec({ sansCommandePct: 90, reaction: { med: 17, q10: 17, q90: 17, cv: 0 } }), [], 'vingt réactions ne font pas un profil');
  assert.deepEqual(AT.indicesMain({ erreur: 'x' }), []);
  assert.deepEqual(AT.indicesMain(null), []);
});
