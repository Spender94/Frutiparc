/*
 * Pixiz Test (/pixiztest/) : l'arbre creux aux réglages proposés par un joueur
 * (deux fois plus court, points doublés), à côté de MiniPixiz et sans classement.
 *
 * Deux promesses : le jeu classé ne bouge pas, et la version test n'envoie rien.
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

test('la version test : tour deux fois plus court, points doublés, escargot à l’avenant', () => {
  assert.deepEqual(X.ARBRE_ESSAI, { temps: 500, valeurs: [2, 10, 14, 16, 18, 20] });
  const a = new X.Arbre({ graine: 5, carte: null, reglages: X.ARBRE_ESSAI });
  a.surScore({ liste: [4, 4] });
  assert.equal(a.score, 2 * (4 * 1 + 4 * 5));
  a.timer = 250;
  assert.equal(a.hauteurEscargot(), 130);
  a.timer = 0;
  assert.ok(Math.abs(premierTour(a) - 500) <= 2);
});

test('la plateforme en essai lit les touches, et n’écrit jamais', async () => {
  const P = require('../public/minipixiz/plateforme.js');
  const appels = [];
  const avant = global.fetch;
  global.fetch = (url) => {
    appels.push(String(url));
    return Promise.resolve({ ok: true, text: () => Promise.resolve('') });
  };
  try {
    const p = new P.Plateforme('abc', { essai: true });
    assert.equal(p.sid, '');
    await p.charger();
    await p.ecrire(p.carte);
    await p.ecrirePref();
    assert.equal(await p.demanderPartieArbre(), null);
    await p.envoyerPartieArbre({ jeton: 'x' }, 5000, 'A1');
  } finally { global.fetch = avant; }
  assert.equal(appels.length, 1);
  assert.match(appels[0], /^\/api\/loadFrutiSlots\?/);
});

test('la page passe en essai par son adresse, sans sid', () => {
  const h = lire('public/minipixiz/index.html');
  assert.match(h, /var essai = !invite && .*pixiztest/);
  assert.match(h, /var sid = essai \? '' : sidPage;/);
  assert.match(h, /reglages: essai \? coffre\.MinipixizLieux\.ARBRE_ESSAI : undefined/);
});

test('la version test s’ouvre sur l’arbre creux, sans clairière', () => {
  const h = lire('public/minipixiz/index.html');
  assert.match(h, /if \(essai\) \{[\s\S]{0,400}?jouerEssai\(photoTitre\);\s+\} else \{\s+ouvrirMenu\(\);/);
  assert.match(h, /if \(nom === 'rideau' && essai\) \{ finirEssai\(\); return; \}/);
  assert.match(h, /function jouerEssai\(depuis\) \{[^}]*ouvrirLieu\('Arbre', null\);/);
});

test('le disque est partout, et aucun classement ne porte son nom', () => {
  const s = lire('server.js');
  const m = s.match(/\n  pixiztestlight: \{([\s\S]*?)\n  \},/);
  assert.ok(m);
  assert.match(m[1], /lightSeul: true/);
  assert.doesNotMatch(s, /pixiztest_\w+\s*:/);
  assert.match(s, /app\.get\('\/pixiztest'/);
  const l = lire('public/light.html'), b = lire('public/bureau-frutiz.js');
  for (const r of [/id="pixiztest-panel"/, /pixiztest: "#pixiztest-frame"/, /pixiztest: "\/pixiztest\/"/,
    /\$\("#pixiztest-panel"\)\.classList\.toggle/, /tab: "pixiztest", jaquette: "pixiztest"/]) assert.match(l, r);
  assert.equal((b.match(/pixiztest: 'pixiztest'/g) || []).length, 2, 'jaquette et lancement');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/frutiz/sprites/disc_jaquette_pixiztest.svg')));
});

test('les jeux en version test ferment la marche dans « Mes disques »', () => {
  const l = lire('public/light.html'), b = lire('public/bureau-frutiz.js');
  assert.match(l, /window\.DISQUES_TEST = \{ snake2vk: true, zibal: true, pixiztest: true \};/);
  assert.match(l, /DISCS\.filter\(function \(d\) \{ return !estTest\(d\); \}\)\.concat\(DISCS\.filter\(estTest\)\)/);
  const code = /function estDisqueTest\(e\) \{[\s\S]*?\n  \}/.exec(b)[0];
  const est = new Function('window', code + 'return estDisqueTest;')({ DISQUES_TEST: { zibal: true } });
  assert.equal(est({ type: 'disc', desc: ['3', 'zibal'] }), true);
  assert.equal(est({ type: 'disc', desc: ['3', 'minipixiz'] }), false);
  assert.match(b, /if \(estDisqueTest\(a\) !== estDisqueTest\(b\)\) return estDisqueTest\(a\) \? 1 : -1;/);
});
