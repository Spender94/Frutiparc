// Le MOULIN (Option.mt) : on entre dans le moulin, sur les dessins du jeu.
//
//   - les dessins sortent du SWF : l'intérieur, la lucarne (cent heures), l'aile,
//     le pilier, ses six poutres (deux cents angles), les rainures, le panneau
//     et son bouton souris (clavier / souris) ;
//   - les gestes d'Option.mt : une ligne attend sa touche (« ??? »), Échap
//     annule, le bouton souris bascule, le coin referme ;
//   - le vent du jour fait tourner le moulin, et un jour sans vent rien ne
//     s'entasse ;
//   - la page : la scène, et nos réglages à nous sur la planche du dessous.
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(RACINE, f), 'utf8');

// ── Un canevas de papier : le module dessine, on ne regarde que ses zones ──
function ctxFactice() {
  return new Proxy({}, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'measureText') return (t) => ({ width: String(t).length * 6 });
      if (k === 'getImageData') return () => ({ data: [10, 20, 30, 255] });
      return () => {};
    },
    set(o, k, v) { o[k] = v; return true; },
  });
}
function monter(pref, opts) {
  const ecouteurs = [];
  globalThis.addEventListener = (t, f) => ecouteurs.push(f);
  globalThis.removeEventListener = (t, f) => {
    const i = ecouteurs.indexOf(f);
    if (i >= 0) ecouteurs.splice(i, 1);
  };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: ctxFactice }) };
  globalThis.MinipixizClient = { rendre: () => ({}), poserRendu() {}, images: new Map() };
  delete require.cache[require.resolve('../public/minipixiz/moulin.js')];
  const { Moulin } = require('../public/minipixiz/moulin.js');
  const canvas = { style: {}, addEventListener() {}, getContext: ctxFactice,
    getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  const journal = { capture: [], change: 0, ferme: 0 };
  const m = new Moulin(Object.assign({
    canvas, sprites: {}, pref,
    vent: () => 0.5, coefNuit: () => 0.5,
    surCapture: (b) => journal.capture.push(b),
    surChange: () => journal.change++,
    surFermer: () => journal.ferme++,
  }, opts || {}));
  m.redimensionner = () => {};
  m.animer = () => {};
  m.ouvrir();
  m.rendre();
  return { m, journal, ecouteurs };
}
const touche = (key, keyCode) => ({ key, keyCode, preventDefault() {}, stopPropagation() {} });

test('les dessins du moulin sortent du SWF', () => {
  const s = JSON.parse(lire('public/minipixiz/sprites/sprites.json'));
  const nb = (k) => s[k] && s[k].etats.length;
  assert.equal(nb('moulinFond'), 1);
  assert.equal(nb('moulinDehors'), 100, 'une lucarne par heure');
  assert.equal(nb('moulinPale'), 1);
  assert.equal(nb('moulinPanneau'), 1);
  assert.equal(nb('moulinSouris'), 2, 'clavier, souris');
  assert.equal(nb('moulinPilier'), 1);
  assert.equal(nb('moulinPoutre'), 200, 'un angle par image');
  assert.equal(nb('moulinRainure'), 7);
  // La lucarne et l'aile sortent À PART : le fond ne les porte plus.
  const fond = s.moulinFond.etats[0].pieces.map((p) => p.nom || '');
  assert.ok(!fond.some((n) => /outside|pale/.test(n)));
  // Le masque de la fenêtre est chargé (masquesPartiels), le module s'en sert.
  assert.ok(s.moulinFond.etats[0].masquesPartiels.some((m) => m.fichier === 'shape1162.svg'));
  for (const k of Object.keys(s).filter((x) => /^moulin/.test(x))) {
    for (const e of s[k].etats) {
      for (const p of e.pieces) {
        assert.ok(fs.existsSync(path.join(RACINE, 'public/minipixiz/sprites', p.fichier)), p.fichier);
      }
    }
  }
});

test('Option.pushKit : la ligne attend sa touche, Échap annule', () => {
  const pref = { $key: [37, 39, 32, 40, 38], $mouse: false };
  const { m, journal, ecouteurs } = monter(pref);
  // La touche de « Droite » : panneau (20, 93), ligne 1, champ en x + 67.
  m.clic({ x: 20 + 100, y: 93 + 25 + 10 });
  assert.equal(m.attente, 1);
  assert.deepEqual(journal.capture, [true], 'le jeu ne prend pas la touche');
  // Une deuxième ligne pendant l'attente : ignorée, comme waitingKit.
  m.clic({ x: 20 + 100, y: 93 + 10 });
  assert.equal(m.attente, 1);
  assert.equal(ecouteurs.length, 1);
  ecouteurs[0](touche('d', 68));
  assert.equal(pref.$key[1], 68);
  assert.equal(m.attente, null);
  assert.equal(ecouteurs.length, 0);
  assert.deepEqual(journal.capture, [true, false]);
  assert.equal(journal.change, 1);
  // Échap annule seulement.
  m.clic({ x: 20 + 100, y: 93 + 4 * 25 + 10 });
  assert.equal(m.attente, 4);
  ecouteurs[0](touche('Escape', 27));
  assert.equal(pref.$key[4], 38);
  assert.equal(m.attente, null);
  // Au doigt, le NOM de la ligne la sélectionne aussi.
  m.clic({ x: 20 + 20, y: 93 + 2 * 25 + 10 });
  assert.equal(m.attente, 2);
  m.annulerAttente();
});

test('la seconde page : nos réglages, au bout de la ligne « Sort »', () => {
  const etats = { a: false, b: true };
  const options = [
    { libelle: () => 'A', valeur: () => etats.a, basculer: () => { etats.a = !etats.a; } },
    { apercu: () => null },
    { libelle: () => 'B', valeur: () => etats.b, basculer: () => { etats.b = !etats.b; } },
  ];
  const { m, journal } = monter({ $key: [37, 39, 32, 40, 38], $mouse: false }, { options });
  const { PANNEAU, LIGNE, BASCULE } = require('../public/minipixiz/moulin.js');
  const bouton = { x: PANNEAU.x + BASCULE.x + 5, y: PANNEAU.y + 4 * LIGNE + BASCULE.y + 5 };
  // Le bouton tient avant le coin de sortie.
  assert.ok(PANNEAU.x + BASCULE.x + BASCULE.l < 194);
  m.clic(bouton);
  assert.equal(m.page, 1);
  m.rendre();
  m.clic({ x: PANNEAU.x + 40, y: PANNEAU.y + 10 });            // la ligne A
  assert.equal(etats.a, true);
  m.clic({ x: PANNEAU.x + 40, y: PANNEAU.y + LIGNE + 10 });    // l'aperçu : rien
  m.clic({ x: PANNEAU.x + 130, y: PANNEAU.y + 2 * LIGNE + 10 }); // la ligne B
  assert.equal(etats.b, false);
  assert.equal(journal.change, 2);
  assert.equal(m.attente, null, 'aucune touche n’attend sur cette page');
  // Le bouton souris reste là, et l'on revient aux touches.
  m.clic({ x: 20 + 152 + 20, y: 93 + 50 });
  assert.equal(m.pref.$mouse, true);
  m.clic(bouton);
  assert.equal(m.page, 0);
  m.ouvrir();
  assert.equal(m.page, 0, 'le moulin rouvre sur les touches');
});

test('Option.toggleMouse et le coin de sortie', () => {
  const pref = { $key: [37, 39, 32, 40, 38], $mouse: false };
  const { m, journal } = monter(pref);
  m.clic({ x: 20 + 152 + 20, y: 93 + 50 });
  assert.equal(pref.$mouse, true);
  m.clic({ x: 20 + 152 + 20, y: 93 + 50 });
  assert.equal(pref.$mouse, false);
  assert.equal(journal.change, 2);
  m.clic({ x: 235, y: 235 });
  assert.equal(journal.ferme, 1);
});

test('le vent fait tourner le moulin ; un jour calme, rien ne s’entasse', () => {
  const calme = monter({ $key: [], $mouse: false }, { vent: () => 0 }).m;
  for (let i = 0; i < 500; i++) calme.avancer(1);
  assert.equal(calme.rainures.length, 0);
  assert.equal(calme.round, 0);

  const venteux = monter({ $key: [], $mouse: false }, { vent: () => 1 }).m;
  for (let i = 0; i < 2000; i++) venteux.avancer(1);
  assert.ok(venteux.round > 0);
  // Une rainure vit 314 / (10 × vent) images : à vent 1, jamais plus d'une
  // trentaine à la fois.
  assert.ok(venteux.rainures.length > 0 && venteux.rainures.length <= 33, venteux.rainures.length);
  assert.ok(venteux.rainures.every((r) => r.decal <= 314));
});

test('la page : la scène du moulin, et la planche de nos réglages', () => {
  const html = lire('public/minipixiz/index.html');
  assert.match(html, /<script src="\/minipixiz\/moulin\.js"><\/script>/);
  assert.match(html, /new coffre\.MinipixizMoulin\.Moulin\(/);
  const moulin = html.slice(html.indexOf('<div id="moulin">'), html.indexOf('<div id="chargement">'));
  assert.match(moulin, /<canvas id="mo-scene"/);
  assert.doesNotMatch(moulin, /class="planche"|id="mo-couleurs"/, 'les réglages sont dans la scène');
  assert.match(html, /options: \[/);
  assert.doesNotMatch(moulin, /data-role=|id="mo-souris"/, 'les touches sont sur la scène');
  const en = lire('public/minipixiz/lang/en.js');
  for (const k of ['chute', 'sort', 'toucheSouris', 'resume0', 'resume5', 'optCouleurs',
    'optSymboles', 'pageOptions', 'pageTouches', 'aideArbreCourt']) {
    assert.match(en, new RegExp("'minipixiz\\.moulin\\." + k + "':"));
  }
});
