/*
 * Ce qui reste du CD Pixiz TEST, entré dans Mini-Pixiz :
 *  - l'arbre creux raccourci (deux fois plus court, points doublés), une option
 *    du moulin, classée au même tableau (mode 1, rejouée avec ses réglages) ;
 *  - l'« Atlas », la place de sac gagnée au bassin, désormais visible.
 * Le disque, sa page (/pixiztest/) et la version test sont partis.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const X = require('../public/minipixiz/lieux.js');
const { ETAPE } = require('../public/minipixiz/engine.js');

// Le temps de jeu (en images) qu'il faut pour que la chute accélère une fois.
function premierTour(lieu) {
  const v = lieu.jeu.pSpeed;
  for (let t = 1; t < 3000; t++) {
    // Le chronomètre ne tourne que pendant l'étape de jeu : on n'y compte que ça.
    while (lieu.jeu.step !== ETAPE.JEU) lieu.update(1);
    lieu.update(1);
    if (lieu.jeu.pSpeed > v) return t;
  }
  return Infinity;
}

test('le jeu classé garde les réglages du SWF', () => {
  assert.equal(X.ARBRE_TEMPS, 1000);
  assert.deepEqual(X.ARBRE_VALEURS, [1, 5, 7, 8, 9, 10]);
  const a = new X.Arbre({ graine: 5, carte: null });
  a.surScore({ liste: [4, 4] });
  assert.equal(a.score, 4 * 1 + 4 * 5);
  assert.ok(Math.abs(premierTour(a) - 1000) <= 2);
});

test('l’arbre raccourci : tour deux fois plus court, points doublés, escargot à l’avenant', () => {
  assert.deepEqual(X.ARBRE_RACCOURCI, { temps: 500, valeurs: [2, 10, 14, 16, 18, 20] });
  const a = new X.Arbre({ graine: 5, carte: null, reglages: X.ARBRE_RACCOURCI });
  a.surScore({ liste: [4, 4] });
  assert.equal(a.score, 2 * (4 * 1 + 4 * 5));
  a.timer = 250;
  assert.equal(a.hauteurEscargot(), 130);
  a.timer = 0;
  assert.ok(Math.abs(premierTour(a) - 500) <= 2);
});

test('l’arbre raccourci compte au record, comme l’autre', () => {
  const c = { $stat: { $game: [0, 0, 0, 0, 0], $treeMax: 100 } };
  const court = new X.Arbre({ graine: 5, carte: c, reglages: X.ARBRE_RACCOURCI });
  court.score = 5000; court.surFinDePartie({});
  assert.equal(c.$stat.$treeMax, 5000);
  assert.equal(c.$stat.$game[4], 1);
});

test('le serveur rejoue l’arbre raccourci avec ses réglages, et lui seul', () => {
  const AT = require('../antitricheLight.js');
  const A = require('./aideAntitriche.js');
  const p = A.arbreHonnete(4242, 7, X.ARBRE_RACCOURCI);
  assert.ok(p.fini && p.score > 0);
  const base = { graine: 4242, journal: p.journal, scoreDeclare: p.score, dureeMs: p.tempsJeuMs + 2000 };
  const court = AT.verifierArbre(Object.assign({ mode: 1 }, base));
  assert.equal(court.verdict, 'conforme', court.raison);
  assert.equal(court.scoreVerifie, p.score);
  // Le même journal rejoué en arbre normal ne retombe pas sur ce score.
  assert.notEqual(AT.verifierArbre(Object.assign({ mode: 0 }, base)).verdict, 'conforme');
  // Et une partie normale déclarée raccourcie non plus.
  const n = A.arbreHonnete(4242, 7);
  const v = AT.verifierArbre({ mode: 1, graine: 4242, journal: n.journal, scoreDeclare: n.score, dureeMs: n.tempsJeuMs + 2000 });
  assert.notEqual(v.verdict, 'conforme');
});

test('l’anti-triche juge le rythme de l’arbre raccourci à son échelle', () => {
  const AT = require('../antitricheLight.js');
  // 30 000 points en 6 minutes : 5 000 par minute.
  const partie = (mode) => ({ jeu: 'minipixiz', mode, score_verifie: 30000, score_declare: 30000, temps_jeu_ms: 360000, details: {} });
  assert.ok(AT.rythmePartie(partie(0)).signal, 'trop rapide pour l’arbre normal');
  assert.equal(AT.rythmePartie(partie(1)).signal, null, 'dans la norme de l’arbre raccourci');
});

test('l’option du moulin : absente des fiches d’avant, elle vaut non', async () => {
  const P = require('../public/minipixiz/plateforme.js');
  const avant = global.fetch;
  const ecrits = [];
  global.fetch = (url, o) => {
    if (o && o.body) ecrits.push(JSON.parse(o.body));
    const corps = 'slot1=' + encodeURIComponent(JSON.stringify({ $mouse: true, $sound: [1, 1], $key: [37, 39, 32, 40, 38] }));
    return Promise.resolve({ ok: true, text: () => Promise.resolve(corps) });
  };
  try {
    const p = new P.Plateforme('abc');
    await p.charger();
    assert.equal(p.pref.$arbreCourt, false);
    assert.equal(p.pref.$mouse, true, 'le reste des préférences est lu');
    p.pref.$arbreCourt = true;
    await p.ecrirePref();
  } finally { global.fetch = avant; }
  const pref = ecrits.find((e) => e.slotId === '1');
  assert.ok(pref, 'l’option repart au slot 1');
  assert.equal(JSON.parse(pref.data).$arbreCourt, true);
});

test('la page : l’option au moulin, et l’arbre raccourci joué avec son jeton (mode 1)', () => {
  const h = lire('public/minipixiz/index.html');
  assert.match(h, /minipixiz\.moulin\.arbreCourt/);
  assert.match(h, /plateforme\.pref\.\$arbreCourt = !plateforme\.pref\.\$arbreCourt;/);
  assert.match(h, /plateforme\.demanderPartieArbre\(court\)\.then/);
  assert.match(h, /ouvrirLieu\('Arbre', partie, court \? coffre\.MinipixizLieux\.ARBRE_RACCOURCI : undefined\);/);
  assert.match(lire('public/minipixiz/lang/en.js'), /'minipixiz\.moulin\.arbreCourt':/);
  const s = lire('server.js');
  assert.match(s, /const mode = String\(\(req\.body \|\| \{\}\)\.court \|\| ''\) === '1' \? 1 : 0;/);
  assert.match(s, /AT\.verifierEnFil\('arbre', \{ graine: c\.g, mode: c\.m,/);
  assert.match(s, /persistScoreAuQuota\(sid, username, 'minipixiz_classic', v\.scoreVerifie, minipixizDonneeMode\(c\.m\)\)/);
});

// ── L'« Atlas » : sorti du disque test, il est dans le vrai jeu (nuit.js, bassin.js) ──
const F = require('../public/minipixiz/faerie.js');
const N = require('../public/minipixiz/nuit.js');
const B = require('../public/minipixiz/bassin.js');
const alea = (g) => () => {          // mulberry32
  g = (g + 0x6D2B79F5) | 0;
  let t = Math.imul(g ^ (g >>> 15), 1 | g);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const carteVide = (jour) => ({ $time: { $d: jour, $t: Date.now() }, $faerie: [], $pond: { $q: 0, $d: 0, $fs: null },
  $mis: [], $mission: [], $current: null, $inv: [], $bag: 1, $stat: { $run: 0 },
  $dungeon: { $lvl: 0, $f: false, $day: 0 }, $rainbow: { $f: false, $day: 0, $it: 0 }, $wind: 0 });

test('les seuils en jours et les chances annoncés par le joueur sont justes', () => {
  for (const [q, jour, p] of [[1, 12, 1], [2, 40, 1.99], [3, 103, 2.97], [4, 215, 3.94], [5, 394, 4.9]]) {
    assert.equal(F.chancesAtlas(jour - 1).max, q - 1);
    assert.equal(F.chancesAtlas(jour).max, q);
    assert.ok(Math.abs((1 - Math.pow(0.99, q)) * 100 - p) < 0.01);
  }
});

test('la nuit du vrai jeu montre la place d’Atlas, au même tirage qu’avant', () => {
  let vus = 0;
  for (let g = 1; g <= 3000; g++) {
    const c = carteVide(5000);
    N.entretien(c, alea(g));
    const fs = c.$pond.$fs;
    assert.ok(fs, 'sans fée, la lueur s’allume à coup sûr');
    assert.equal(fs.$bagMax, 2 + fs.$inv.length, 'chaque Atlas est une case de plus, visible');
    const inv = fs.$inv.length;
    if (inv) vus++;
  }
  assert.ok(vus > 30, vus + ' fées avec Atlas sur 3000');
});

test('l’Atlas ne coûte aucun tirage de plus : la suite de la nuit ne change pas', () => {
  const src = lire('public/minipixiz/nuit.js');
  assert.match(src, /if \(t\.reel\(\) > 0\.99\) \{ i\+\+; pond\.\$fs\.\$inv\.push\(null\); pond\.\$fs\.\$bagMax = nombre\(pond\.\$fs\.\$bagMax\) \+ 1; \}/);
});

test('une fée tirée avant le changement montre son Atlas en sortant de la bulle', () => {
  const ancienne = F.genererGraine(alea(7));
  ancienne.$inv.push(null, null);                 // deux Atlas cachés, façon 2005
  B.reveleAtlas(ancienne);
  assert.equal(ancienne.$bagMax, 4);
  const neuve = F.genererGraine(alea(8));
  neuve.$inv.push(null); neuve.$bagMax = 3;       // déjà juste : intouchée
  B.reveleAtlas(neuve);
  assert.equal(neuve.$bagMax, 3);
  const sans = F.genererGraine(alea(9));
  B.reveleAtlas(sans);
  assert.equal(sans.$bagMax, 2);
  assert.match(lire('public/minipixiz/bassin.js'), /this\.carte\.\$pond\.\$q = 0;\s+reveleAtlas\(fs\);/);
});

test('le tableau des scores de Mini-Pixiz a une colonne Mode : Normal ou Rapide', () => {
  const s = lire('server.js');
  const spec = s.match(/const SCORE_DATA_MINIPIXIZ = (\[.*\]);/);
  assert.ok(spec);
  assert.deepEqual(eval(spec[1]), [{ n: 'Mode', w: 60, lib: 'mode', texte: true }]);
  assert.match(s, /if \(id === 'minipixiz_classic'\) return SCORE_DATA_MINIPIXIZ;/);
  // Un score d'avant (donnée vide) se lit « normal ».
  assert.match(s, /if \(rankingId === 'minipixiz_classic'\) return raw === 'rapide' \? 'rapide' : 'normal';/);
  assert.match(s, /: minipixizDonneeMode\(p\.mode\);/, 'la partie classée à la main par l’admin aussi');
  const l = lire('public/light.html');
  const code = /function vignetteScoreData\(lib, data\) \{[\s\S]*?\n  \}/.exec(l)[0];
  const v = new Function('T', 'sdDeserialiser', code + 'return vignetteScoreData;')((k, fr) => fr, (x) => String(x));
  assert.equal(v('mode', 'rapide'), 'Rapide');
  assert.equal(v('mode', 'normal'), 'Normal');
  assert.equal(v('mode', ''), 'Normal');
  assert.match(l, /return c\.texte \|\| document\.body\.classList\.contains\("bureau-frutiz"\);/, 'au mobile aussi');
  const en = lire('public/i18n/en/light.js');
  for (const k of ['scColMode', 'scModeNormal', 'scModeRapide']) assert.match(en, new RegExp("'light\\." + k + "':"));
});

test('le CD Pixiz TEST n’existe plus : ni disque, ni page, ni version test', () => {
  const s = lire('server.js'), l = lire('public/light.html'), b = lire('public/bureau-frutiz.js');
  const h = lire('public/minipixiz/index.html'), p = lire('public/minipixiz/plateforme.js');
  for (const t of [s, l, b, h, p, lire('public/nuit.css')]) assert.doesNotMatch(t, /pixiztest/i);
  assert.doesNotMatch(h, /id="essai-|voileEssai|lac-/);
  assert.doesNotMatch(lire('public/minipixiz/lang/en.js'), /minipixiz\.(essai|lac)\./);
  assert.ok(!fs.existsSync(path.join(ROOT, 'public/frutiz/sprites/disc_jaquette_pixiztest.svg')));
});

test('les jeux en version test ferment la marche dans « Mes disques »', () => {
  const l = lire('public/light.html'), b = lire('public/bureau-frutiz.js');
  assert.match(l, /window\.DISQUES_TEST = \{ snake2vk: true, zibal: true \};/);
  assert.match(l, /DISCS\.filter\(function \(d\) \{ return !estTest\(d\); \}\)\.concat\(DISCS\.filter\(estTest\)\)/);
  const code = /function estDisqueTest\(e\) \{[\s\S]*?\n  \}/.exec(b)[0];
  const est = new Function('window', code + 'return estDisqueTest;')({ DISQUES_TEST: { zibal: true } });
  assert.equal(est({ type: 'disc', desc: ['3', 'zibal'] }), true);
  assert.equal(est({ type: 'disc', desc: ['3', 'minipixiz'] }), false);
  assert.match(b, /if \(estDisqueTest\(a\) !== estDisqueTest\(b\)\) return estDisqueTest\(a\) \? 1 : -1;/);
});

// La fin de l'arbre creux : le panneau de question du SWF, avec le score, le
// rythme et la place du jour ; un clic le ferme.
test('la fin de l\'arbre creux pose son panneau, qu\'un clic ferme', () => {
  const fs = require('fs');
  const path = require('path');
  const racine = path.join(__dirname, '..', 'public/minipixiz');
  const m = JSON.parse(fs.readFileSync(path.join(racine, 'sprites/sprites.json'), 'utf8'));
  for (const cle of ['panChoix']) {
    assert.ok(m[cle], `${cle} est dans le manifeste`);
    assert.ok(fs.existsSync(path.join(racine, 'sprites', m[cle].etats[0].pieces[0].fichier)), `${cle} a son dessin`);
  }
  const g = fs.readFileSync(path.join(racine, 'game.js'), 'utf8');
  assert.match(g, /if \(this\.finArbre\) return;\n    c\.timer -= tmod;/, 'le menu attend le clic');
  assert.match(g, /!f \|\| f\.attente > 0 \|\| f\.sc < 95\) return;/, 'rien ne répond avant que le panneau soit posé');
  const h = fs.readFileSync(path.join(racine, 'index.html'), 'utf8');
  // Le rythme se calcule au temps joué, et l'invité garde son panneau à lui.
  const src = /function direLeRythme\(score, ms\) \{[\s\S]*?\n      \}/.exec(h)[0];
  const T = (cle, fr, v) => fr.replace(/\{(\w+)\}/g, (_, k) => v[k]);
  const dire = new Function('T', `${src}; return direLeRythme;`)(T);
  assert.equal(dire(184, 372000), '29,7 points / min en 6 min 12 s');
  assert.equal(dire(10, 30000), '20,0 points / min en 30 s');
  assert.equal(dire(0, 0), '');
  assert.match(h, /classe === 'Arbre' && !invite && client\.lieu/);
});
