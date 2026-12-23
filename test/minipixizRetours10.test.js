/*
 * Le dixième lot de retours MiniPixiz : la pause, et le Météore.
 *
 *   · « Réduire l'opacité du fond d'écran quand on Pause dans l'Arbre creux —
 *     pour la santé de nos yeux. » — l'aplat lavande à 90 % éblouissait. Le
 *     voile de l'arbre était devenu un violet de nuit à 97 %, pour que la pause
 *     continue de CACHER le plateau ; l'admin a tranché depuis qu'elle doit
 *     laisser voir à travers (minipixizRetours11.test.js). Depuis décembre
 *     2026, ce voile sombre vaut partout, la forêt comprise.
 *   · « Le sort Météores bugue, il fonctionne 1 fois sur 3 alors que la mana
 *     est retirée à chaque fois. » — le sort d'une fée est un objet unique,
 *     relancé tel quel, et son `flUsed` du lancer précédent le dissipait
 *     avant même d'être lancé. Il se remet à zéro au rangement.
 *   · « Lorsqu'on fait pause pendant l'animation de fin de niveau, la pause se
 *     retire toute seule pour passer au niveau suivant. » — le compte de
 *     l'envol courait dans le dessin, pause ou pas. L'envol attend la reprise.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const E = require(path.join(ROOT, 'public/minipixiz/engine.js'));
const C = require(path.join(ROOT, 'public/minipixiz/combat.js'));
const F = require(path.join(ROOT, 'public/minipixiz/faerie.js'));

function tirage(g) {
  let s = g;
  return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
}

// ── Le client, sur une page factice ───────────────────────────────────────
//
// Comme minipixizPauseFenetre.test.js : le script de navigateur est chargé
// dans une fonction dont les paramètres masquent les globales, et construit
// pour de bon sur un canevas qui retient ses écouteurs.
function bus() {
  const ecoutes = {};
  return {
    addEventListener(n, f) { (ecoutes[n] = ecoutes[n] || []).push(f); },
    emettre(n, ev) { (ecoutes[n] || []).forEach((f) => f(ev || { preventDefault() {} })); },
  };
}

function client() {
  const src = fs.readFileSync(path.join(ROOT, 'public/minipixiz/game.js'), 'utf8');
  const fenetre = Object.assign(bus(), {
    MinipixizLangue: require(path.join(ROOT, 'public/minipixiz/langue.js')),
    MinipixizEngine: E, MinipixizCombat: C, devicePixelRatio: 1,
  });
  const doc = Object.assign(bus(), {
    hidden: false,
    body: { clientWidth: 0, clientHeight: 0 },
    createElement: () => ({ getContext: () => ({}), width: 0, height: 0 }),
    querySelectorAll: () => [],
    querySelector: () => null,
  });
  new Function('window', 'document', 'navigator', 'Image', src)(fenetre, doc, { userAgent: '' }, function () {});
  const canevas = Object.assign(bus(), {
    getContext: () => ({}), parentElement: null, style: {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  });
  const c = new fenetre.MinipixizClient.Client({ canvas: canevas, sprites: {} });
  return { c, fenetre };
}
const touche = (key, keyCode) => ({ key, keyCode, preventDefault() {} });

// Un contexte de dessin qui note chaque aplat posé.
function contexteEspion() {
  const aplats = [];
  return {
    aplats,
    fillStyle: '',
    fillRect(x, y, l, h) { aplats.push({ style: this.fillStyle, x, y, l, h }); },
    save() {}, restore() {}, fillText() {},
  };
}
function lireRgba(style) {
  const m = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(style);
  assert.ok(m, 'un aplat rgba : ' + style);
  return { r: +m[1], g: +m[2], b: +m[3], a: +m[4] };
}

// Les aplats successifs du voile, image après image, depuis l'appui sur P.
function voileApresPause(c, images) {
  c.basculerPause();
  assert.strictEqual(c.pause, true);
  const ctx = contexteEspion();
  for (let i = 0; i < images; i++) c.dessinerPause(ctx, 1);
  return ctx.aplats.map((a) => Object.assign(lireRgba(a.style), { x: a.x, y: a.y, l: a.l, h: a.h }));
}

// ── 1 · Le voile de pause de l'arbre creux ────────────────────────────────

// Le voile de l'arbre creux lui-même — qui a d'abord caché le plateau à 97 %,
// et le laisse désormais voir à travers — est vérifié dans
// minipixizRetours11.test.js.

test('la forêt, le donjon et le bassin ont le voile sombre de l\'arbre creux', () => {
  for (const poser of [
    (c) => { c.jeu = { termine: false }; },                          // la forêt
    (c) => { c.lieu = { cadre: 'cadreDonjon' }; },                   // le donjon
    (c) => { c.bassin = {}; },                                       // le bassin
  ]) {
    const { c } = client();
    poser(c);
    const voiles = voileApresPause(c, 12);
    const fin = voiles[voiles.length - 1];
    assert.deepStrictEqual([fin.r, fin.g, fin.b, fin.a], [24, 20, 42, 0.55]);
    // Le fondu d'origine, à l'échelle du plafond : la moitié à la première image.
    assert.strictEqual(voiles[0].a, 0.275);
  }
});

// ── 2 · Le Météore, lancé plusieurs fois dans la même partie ──────────────

// Une fée qui ne connaît que le Météore (sort 3) — la Balle de lumière (20)
// est un tir, elle ne compte pas dans le choix d'un sort.
function partieAuMeteore() {
  const alea = tirage(7);
  const fsd = F.genererGraine(alea);
  fsd.$level = 12; fsd.$carac = [4, 4, 4, 4, 4, 8]; fsd.$life = 4; fsd.$mana = 16; fsd.$spell = [20, 3];
  const fi = new F.Fee(fsd, alea, { $inv: [] });
  // Grille vide, couleurs qui ne se vident pas : le niveau ne se gagne pas en
  // cours de route, et c'est le test qui pose le décor.
  const jeu = new E.Jeu({ graine: 3, niveau: 30, grille: null, couleursSeVident: false });
  const champ = new C.Champ(jeu, { fee: fi });
  return { jeu, champ, f: champ.faerieList[0] };
}

// Trois rangées de pierres au fond : rien ne s'y groupe, et la pièce de feu a
// toujours de quoi brûler, où qu'elle tombe.
function poserPierres(jeu) {
  for (const e of jeu.eList.slice()) e.tuer();
  for (let x = 0; x < jeu.xMax; x++) {
    for (let y = jeu.yMax - 3; y < jeu.yMax; y++) jeu.genElement(E.E.PIERRE, x, y, 3);
  }
}

// Le joueur appuie sur « bas » par à-coups jusqu'à ce que la pièce se pose.
function poserLaPiece(jeu) {
  let n = 0;
  while (jeu.step === E.ETAPE.JEU && n++ < 5000) { jeu.entree.bas = (n % 4) < 2; jeu.update(1); }
  jeu.entree.bas = false;
}
function jusquALaPieceSuivante(jeu) {
  let n = 0;
  while (jeu.step !== E.ETAPE.JEU && n++ < 5000 && !jeu.termine) jeu.update(1);
}

test('le Météore marche À CHAQUE lancer, pas seulement le premier de la partie', () => {
  const { jeu, f } = partieAuMeteore();
  const s = f.sortList[0];
  assert.strictEqual(s.nom(), 'Météore');
  const lances = [];
  let eclats = 0;
  jeu.onEvent = (nom, d) => {
    if (nom === 'sort') lances.push(d.nom);
    if (nom === 'eclats') eclats++;
  };
  jusquALaPieceSuivante(jeu);

  for (let tour = 1; tour <= 4; tour++) {
    poserPierres(jeu);
    f.poserMana(16);
    // Le joueur appelle sa fée pendant le tour ; elle choisit à la fin.
    assert.ok(jeu.appelerAide(), 'tour ' + tour + ' : la fée répond');
    poserLaPiece(jeu);
    jusquALaPieceSuivante(jeu);
    assert.strictEqual(lances.length, tour, 'tour ' + tour + ' : le sort est parti');
    assert.strictEqual(f.mana, 10, 'tour ' + tour + ' : six de mana dépensés');
    // La pièce qui arrive est la pièce de feu : le sort doit l'attendre…
    assert.ok(jeu.sList.includes(s), 'tour ' + tour + ' : le Météore attend la pièce suivante'
      + ' (avant le correctif : dissipé avant même son lancer, dès le deuxième)');
    // … et elle brûle ce qu'elle touche.
    poserPierres(jeu);
    eclats = 0;
    poserLaPiece(jeu);
    assert.ok(eclats > 0, 'tour ' + tour + ' : la pièce de feu a brûlé quelque chose');
    jusquALaPieceSuivante(jeu);
    // Une fois la pièce de feu posée, le sort s'est retiré pour de bon : il
    // n'est plus le « sort en cours » de la fée (sans quoi le lancer suivant
    // l'interromprait lui-même, sitôt la mana prise).
    assert.ok(!jeu.sList.includes(s), 'tour ' + tour + ' : le sort a fini');
    assert.notStrictEqual(f.sortEnCours, s, 'tour ' + tour + ' : la fée n\'a plus de sort en cours');
  }
});

test('ranger le Météore efface la trace du lancer précédent', () => {
  // Le cœur de la panne, à nu : un `flUsed` resté vrai faisait dissiper le
  // sort à la première image de l'étape MAGIE, avant son lancer.
  const { jeu, f } = partieAuMeteore();
  const s = f.sortList[0];
  jusquALaPieceSuivante(jeu);
  s.flUsed = true;                    // ce que laisse un premier lancer réussi
  s.ranger();
  jeu.initStep(E.ETAPE.MAGIE);
  jeu.update(1);
  assert.ok(s.flLance, 'lancé');
  assert.ok(jeu.sList.includes(s), 'et toujours là pour la pièce suivante');
});

// ── 3 · La pause pendant l'envol de fin de niveau ─────────────────────────

test('pause pendant l\'envol de fin de niveau : le niveau suivant attend la reprise', () => {
  const { c, fenetre } = client();
  // Le dessin de la scène n'a rien à faire ici (pas de vrai canevas) ; le
  // reste de l'image — majTransition compris — tourne pour de bon.
  c.dessinerScene = () => {};
  c.dessinerPause = () => {};
  let boucle = null;
  const avant = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (fn) => { boucle = fn; return 1; };
  try {
    // Un niveau de forêt, gagné : la page lance l'envol, puis le suivant.
    c.nouvellePartie({ niveau: 0, graine: 3 });
    const fini = c.jeu;
    fini.finPartie(true);
    let suivants = 0;
    c.commencerEnvol(() => { suivants++; c.nouvellePartie({ niveau: 1, graine: 4 }); });
    c.demarrer();
    let t = 1000;
    const image = () => { boucle(t); t += 16; };
    image(); image();

    fenetre.emettre('keydown', touche('p', 80));
    fenetre.emettre('keyup', touche('p', 80));
    assert.strictEqual(c.pause, true, 'P pendant l\'envol : pause');
    // Dix secondes de pause : bien plus que les 110 images de l'envol.
    for (let i = 0; i < 600; i++) image();
    assert.strictEqual(suivants, 0, 'le niveau suivant attend');
    assert.strictEqual(c.pause, true, 'la pause tient');
    assert.strictEqual(c.jeu, fini, 'toujours le niveau fini à l\'écran');
    assert.ok(c.transition, 'l\'envol est suspendu, pas abandonné');

    fenetre.emettre('keydown', touche('p', 80));
    fenetre.emettre('keyup', touche('p', 80));
    assert.strictEqual(c.pause, false, 'P reprend');
    for (let i = 0; i < 300 && !suivants; i++) image();
    assert.strictEqual(suivants, 1, 'l\'envol s\'achève une fois la pause levée');
    assert.notStrictEqual(c.jeu, fini, 'et le niveau suivant s\'ouvre');
    assert.strictEqual(c.transition, null);
  } finally {
    globalThis.requestAnimationFrame = avant;
  }
});

test('sans pause, l\'envol enchaîne toujours seul sur le niveau suivant', () => {
  const { c } = client();
  c.nouvellePartie({ niveau: 0, graine: 3 });
  c.jeu.finPartie(true);
  let suivants = 0;
  c.commencerEnvol(() => { suivants++; });
  // Aventure.update, étape 2 : sans fée, au bout de vingt images.
  for (let i = 0; i < 25; i++) c.majTransition(1);
  assert.strictEqual(suivants, 1);
});

test('la molette fait défiler la carte de la forêt, qui ne suit plus la souris ensuite', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/minipixiz/game.js'), 'utf8');
  const corps = /\n  roulerCarteForet\(d\) \{([\s\S]*?)\n  \}/.exec(src)[1];
  const rouler = new Function('d', corps);
  const client = { carteForet: { defile: -1396, sMax: 1396 } };
  rouler.call(client, -100);
  assert.equal(client.carteForet.defile, -1296, 'vers le haut, on remonte');
  assert.equal(client.carteForet.aLaMain, true);
  rouler.call(client, -99999);
  assert.equal(client.carteForet.defile, 0, 'bornée en haut');
  rouler.call(client, 99999);
  assert.equal(client.carteForet.defile, -1396, 'et en bas');
  rouler.call({ carteForet: null }, 100);
  assert.match(src, /if \(this\.pointeur && c\.sMax > 0 && !c\.aLaMain\)/);
});

test('au doigt, la carte glisse sans lancer de niveau ; un toucher bref le choisit', () => {
  const { c } = client();
  c.echelle = 1;
  const choix = [];
  c.ouvrirCarteForet({ relais: Array.from({ length: 15 }, (_, i) => ({ niveau: i * 20, nom: '' })), surChoix: (n) => choix.push(n) });
  const depart = c.carteForet.defile;
  let retenu = false;
  const ev = (type, y, t) => ({ type, timeStamp: t, isTrusted: true, touches: [], changedTouches: [{ identifier: 1, clientX: 50, clientY: y }],
    preventDefault() { retenu = true; } });
  const geste = (type, y, t) => { retenu = false; c.canvas.emettre(type, ev(type, y, t)); return retenu; };
  geste('touchstart', 50, 0);
  geste('touchmove', 90, 16);
  geste('touchmove', 150, 32);
  assert.equal(c.carteForet.defile, depart + 100, 'la liste suit le doigt');
  assert.equal(geste('touchend', 150, 40), true, 'le clic est retenu');
  assert.ok(c.carteForet.elan > 0, 'et elle garde son élan');
  geste('touchstart', 100, 100);
  assert.equal(c.carteForet.elan, 0, 'un doigt posé l’arrête');
  assert.equal(geste('touchend', 100, 140), true, 'sans rien choisir');
  geste('touchstart', 100, 500);
  geste('touchmove', 103, 516);
  assert.equal(geste('touchend', 103, 540), false, 'un toucher bref laisse passer le clic');
  assert.deepEqual(choix, []);
});

test('la clairière au doigt : un tremblement ne fait pas sauter le décor, un glissement le promène', () => {
  const M = require(path.join(ROOT, 'public/minipixiz/menu.js'));
  const avant = global.window;
  global.window = Object.assign(bus(), { matchMedia: () => ({ matches: true }), devicePixelRatio: 1 });
  try {
    const canevas = Object.assign(bus(), { getContext: () => ({}), parentElement: { clientWidth: 240, clientHeight: 240 }, style: {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 240, height: 240 }) });
    const choix = [];
    const m = new M.Menu({ canvas: canevas, plateforme: {}, sprites: {}, surChoix: (l) => choix.push(l.nom) });
    m.echelle = 1;
    m.xm = 120;
    const lieu = (nom) => M.LIEUX.find((l) => l.nom === nom);
    m.zones = [{ lieu: lieu('forest'), x: 46, y: 173, l: 111, h: 60 }, { lieu: lieu('tree'), x: 166, y: 167, l: 62, h: 64 }];
    const geste = (xs) => {
      const t = (x) => ({ clientX: x, clientY: 200 });
      canevas.emettre('touchstart', { touches: [t(xs[0])] });
      xs.slice(1).forEach((x) => canevas.emettre('touchmove', { touches: [t(x)] }));
      canevas.emettre('touchend', { touches: [] });
      const fin = t(xs[xs.length - 1]);
      canevas.emettre('mousemove', fin);      // celui que le navigateur rejoue
      canevas.emettre('click', fin);
    };
    geste([168, 165, 163]);
    assert.equal(m.xm, 120, 'le décor n’a pas bougé');
    assert.deepEqual(choix, ['tree'], 'le lieu où le doigt s’est posé');
    geste([100, 110, 120]);
    assert.ok(Math.abs(m.xm - 136) < 1e-9, 'le regard part d’où il était : ' + m.xm);
    assert.equal(choix.length, 1, 'un glissement ne choisit rien');
  } finally { global.window = avant; }
});

test('la carte de la forêt : « aller au niveau » mène à la tranche du niveau, l’étoile marque le relais d’ouverture', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/minipixiz/game.js'), 'utf8');
  const corps = (nom, args) => new Function(args, new RegExp('\\n  ' + nom + '\\(' + args + '\\) \\{([\\s\\S]*?)\\n  \\}').exec(src)[1]);
  const relais = Array.from({ length: 14 }, (_, i) => ({ niveau: i * 20 }));
  const client = { carteForet: { relais, defile: -1316, sMax: 1316 } };
  client.allerAuRelais = corps('allerAuRelais', 'niveau');
  const aller = corps('allerAuNiveau', 'n');
  // 46 est dans la tranche 41–60 : la pancarte « 41 » (le troisième relais) vient en haut.
  assert.equal(aller.call(client, '46'), 41);
  assert.equal(client.carteForet.defile, -216);
  assert.equal(client.carteForet.aLaMain, true, 'la carte ne suit plus la souris');
  assert.equal(aller.call(client, 1), 1);
  assert.equal(aller.call(client, 60), 41, 'le dernier niveau de la tranche');
  assert.equal(aller.call(client, 61), 61);
  assert.equal(aller.call(client, 9999), 261, 'plus loin que le dernier relais : le dernier');
  assert.equal(client.carteForet.defile, -1316, 'borné au bas de la pile');
  for (const v of [0, -3, '', 'abc']) assert.equal(aller.call(client, v), null, String(v));
  // Le champ ne garde que les chiffres ; l'étoile ne lance pas la course ; la carte s'ouvre sur le favori.
  assert.match(src, /const chiffres = ch\.value\.replace\(\/\\D\+\/g, ''\);/);
  assert.match(src, /ch\.inputMode = 'numeric';/);
  assert.match(src, /if \(z\.etoile\) \{ this\.basculerFavori\(z\.niveau\); return; \}/);
  assert.match(src, /if \(this\.carteForet\.favori !== null\) this\.allerAuRelais\(this\.carteForet\.favori\);/);
  assert.match(src, /favori: relais\.some\(\(r\) => r\.niveau === favori\) \? favori : null,/);
});
