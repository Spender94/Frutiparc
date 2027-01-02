/*
 * LES ACCESSOIRES DES FÉES (Mini-Pixiz) — la couronne de fraises des bois, et
 * ceux qui suivront.
 *
 * Ce que ces cas tiennent :
 *
 *   · LES DESSINS sont ceux du générateur, et s'ajoutent au jeu sans toucher à
 *     ses dessins : chaque visage garde toutes ses pièces, dans l'ordre ;
 *   · EN FORÊT, le tirage est à part : sans parure à trouver, les niveaux sont
 *     au bit près ceux d'avant, et la parure ne prend que la place d'une bille ;
 *   · LA GARDE-ROBE : une parure, une porteuse ; une fée, une parure ; et ce
 *     qui est trouvé ne se perd plus, même avec deux onglets ;
 *   · LE JEU DU BUREAU ne voit rien passer ;
 *   · UN PICTO par parure trouvée, une fois, même à qui l'avait déjà — et la
 *     consécration n'en bouge pas.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const A = require('../public/minipixiz/accessoires.js');
const E = require('../public/minipixiz/engine.js');
const I = require('../public/minipixiz/inventaire.js');
const P = require('../public/minipixiz/plateforme.js');
const S = require('../minipixizParures.js');

const COURONNE = 400, PLUME = 401;
const TOUTES = A.CATALOGUE.map((a) => a.type);
const fee = (nom, peau, extra) => Object.assign({ $name: nom, $skin: peau || [0, 1, 2, 3], $mission: null, $pos: null,
  $inv: [], $carac: [1, 1, 1, 1, 1, 1], $level: 0, $mood: [], $taste: [[], []], $humor: 0 }, extra || {});
const sprites = () => JSON.parse(lire('public/minipixiz/sprites/sprites.json'));
const manifeste = () => JSON.parse(lire('public/minipixiz/sprites/accessoires.json'));

// ── Les dessins ───────────────────────────────────────────────────────────

test('les dessins servis sont ceux du générateur', () => {
  const attendu = require('../scripts/minipixiz-accessoires/generer.js').attendu();
  const dossier = path.join(ROOT, 'public/minipixiz/sprites');
  for (const [f, s] of attendu) {
    assert.ok(fs.readFileSync(path.join(dossier, f), 'utf8') === s,
      `${f} : relancer node scripts/minipixiz-accessoires/generer.js`);
  }
  for (const f of fs.readdirSync(path.join(dossier, 'acc'))) assert.ok(attendu.has('acc/' + f), f + ' ne sert plus');
});

test('chaque parure du catalogue a son icône, ses six visages, sa version en vol et ses textes anglais', () => {
  const m = manifeste();
  const en = lire('public/minipixiz/lang/en.js');
  for (const a of A.CATALOGUE) {
    assert.ok(a.type >= A.PREMIER && a.type <= A.DERNIER);
    assert.ok(m.itAccessoire.etats.some((e) => e.frame === a.type - A.PREMIER + 1), a.cle);
    assert.deepEqual(m.tenues[a.type].portrait.map((t) => t.frame), [1, 2, 3, 4, 5, 6]);
    assert.ok(m.tenues[a.type].vol.ombre && m.tenues[a.type].vol.dessin);
    for (const k of ['nom', 'le', 'desc']) assert.ok(en.includes(`'minipixiz.accessoire.${a.cle}.${k}'`), a.cle + '.' + k);
  }
});

test('un visage paré garde toutes ses pièces, dans l’ordre — au portrait comme au médaillon', () => {
  const s = sprites(), tenues = manifeste().tenues;
  const temoin = JSON.stringify(s);
  for (const type of TOUTES) for (let f = 1; f <= 6; f++) {
    const t = tenues[type];
    const nu = s.portrait.etats.find((e) => e.frame === f);
    const pare = A.portraitPare(s.portrait, t, f, '@x').etats[0];
    assert.equal(pare.frame, f);
    assert.deepEqual(pare.pieces.filter((p) => !/^acc\//.test(p.fichier)), nu.pieces);
    assert.ok(pare.pieces.some((p) => p.fichier === `acc/${type}-${f}.svg`));
    // Toutes ont un nom : l'ombre et les mèches prennent la teinte des cheveux.
    assert.ok(pare.pieces.filter((p) => /-\d-(ombre|meche)\.svg$/.test(p.fichier)).every((p) => p.nom === 'f.k0'));

    const sac = s.invPanneau.etats.find((e) => e.frame === f);
    const rond = A.medaillonPare(s.invPanneau, s.portrait, t, f, '@x').etats[0];
    assert.deepEqual(rond.pieces.filter((p) => !/^acc\//.test(p.fichier)), sac.pieces);
    for (const p of rond.pieces.filter((q) => /^acc\//.test(q.fichier))) {
      assert.match(p.nom, /^pic\.f/);
      assert.equal(p.msq, 1, 'découpée par le médaillon');
      assert.ok(Math.abs(p.m[0] - 0.6) < 0.001 && Math.abs(p.m[4] + 30.1) < 0.02 && Math.abs(p.m[5] + 32) < 0.02,
        'à l’échelle et à la place du médaillon : ' + p.m);
    }
    // La pièce qui suit la couronne est la même des deux côtés.
    const apres = (l) => { const k = l.pieces.map((p) => /^acc\//.test(p.fichier)).lastIndexOf(true); return l.pieces.length - k; };
    assert.equal(apres(rond), apres(pare) + (sac.pieces.length - nu.pieces.length - 1));
  }
  assert.equal(JSON.stringify(s), temoin, 'les dessins du jeu n’ont pas bougé');
});

test('en vol, la parure a la matrice et le nom de la tête : elle penche avec elle', () => {
  const s = sprites(), tenues = manifeste().tenues;
  for (const type of TOUTES) {
    const d = A.volPare(s.fee, tenues[type], '@x');
    assert.equal(d.cle, 'fee', 'le client la dessine en pixels, comme son modèle');
    assert.equal(d.etats.length, s.fee.etats.length);
    for (const e of d.etats) {
      const k = e.pieces.findIndex((p) => p.fichier === `acc/${type}-vol.svg`);
      assert.ok(k > 1, 'image ' + e.frame);
      const tete = e.pieces[k - 2], ombre = e.pieces[k - 1], dessin = e.pieces[k];
      assert.match(tete.nom, /(^|\.)tete$/);
      assert.equal(dessin.nom, tete.nom);
      assert.deepEqual(dessin.m, tete.m);
      assert.match(ombre.nom, /(^|\.)tete\.kami$/);
    }
  }
});

// ── La forêt ──────────────────────────────────────────────────────────────

const LARG = 8, HAUT = 17;              // le plateau, en cases
const niveau = (n, graine, fiche) => {
  const r = E.generateur(graine);
  return E.genererNiveau(n, (k) => Math.floor(r() * k), LARG, HAUT, fiche);
};
const parures = (g) => g.grille.flatMap((col, x) => col.map((c, y) => ({ c, x, y }))).filter((q) => q.c && q.c.n >= 400);

test('sans parure à trouver, les niveaux sont exactement ceux d’avant', () => {
  for (let n = 0; n < 60; n += 7) {
    for (let g = 1; g < 30; g++) {
      const avant = niveau(n, g, { sac: 2, flasques: 1 });
      assert.deepEqual(niveau(n, g, { sac: 2, flasques: 1, parures: [] }), avant);
    }
  }
});

test('une parure : rare, à la place d’une simple bille, et jamais en début de palier', () => {
  const f = { sac: 2, flasques: 1 }, avec = Object.assign({ parures: [{ type: COURONNE, rarete: 60 }] }, f);
  let vues = 0;
  const N = 30000;
  for (let g = 1; g <= N; g++) {
    const a = niveau(5 + (g % 12), g, avec), p = parures(a);
    if (!p.length) continue;
    vues++;
    assert.equal(p.length, 1);
    assert.equal(p[0].c.et, E.E.OBJET);
    const nu = niveau(5 + (g % 12), g, f);
    assert.deepEqual([nu.grille[p[0].x][p[0].y].et, nu.grille[p[0].x][p[0].y].n], [E.E.JETON, E.SPECIAL.AUCUN]);
    nu.grille[p[0].x][p[0].y] = p[0].c;
    assert.deepEqual(a, nu, 'et rien d’autre ne change');
  }
  const taux = N / vues;
  assert.ok(taux > 50 && taux < 72, 'environ une fois sur soixante : ' + taux.toFixed(1));
  for (let g = 1; g < 3000; g++) for (const n of [0, 1, 2, 20, 22]) assert.equal(parures(niveau(n, g, avec)).length, 0);
});

test('chacune a sa rareté, que les autres ne changent pas — et elles sont rares', () => {
  for (const a of A.CATALOGUE) assert.ok(Number.isInteger(a.rarete) && a.rarete >= 500, a.cle + ' : ' + a.rarete);
  const compter = (liste) => {
    const n = {};
    for (let g = 1; g <= 20000; g++) for (const p of parures(niveau(7, g, { sac: 2, flasques: 1, parures: liste }))) n[p.c.n] = (n[p.c.n] || 0) + 1;
    return n;
  };
  const a = { type: COURONNE, rarete: 40 }, b = { type: PLUME, rarete: 160 };
  const deux = compter([a, b]), seule = compter([b]);
  assert.ok(deux[COURONNE] / deux[PLUME] > 2.8 && deux[COURONNE] / deux[PLUME] < 5.6, JSON.stringify(deux));
  assert.ok(Math.abs(seule[PLUME] - deux[PLUME]) < 45, 'avoir la couronne ne rapproche pas la plume : ' + JSON.stringify([seule, deux]));
});

test('la forêt seule en propose, et seulement celles qui manquent', () => {
  assert.equal(P.fiche(P.carteNeuve()).parures, undefined);
  assert.equal(P.fiche(P.carteNeuve(), []).parures, undefined);
  const une = [{ type: COURONNE, rarete: 500 }];
  assert.deepEqual(P.fiche(P.carteNeuve(), une).parures, une);
  assert.equal(lire('public/minipixiz/index.html').split('aTrouver(').length - 1, 1, 'un seul lieu la demande');
  for (const f of ['lieux.js', 'bassin.js', 'rejeu.js']) assert.ok(!/aTrouver|parures/.test(lire('public/minipixiz/' + f)), f);

  const g = new A.Garderobe({ carte: () => ({ $faerie: [] }) });
  assert.deepEqual(g.aTrouver(10), [], 'son icône n’est pas chargée : on n’en propose pas');
  g.sprites = { itAccessoire: {} };
  const types = (l) => l.map((a) => a.type);
  assert.deepEqual(g.aTrouver(10), A.CATALOGUE.map((a) => ({ type: a.type, rarete: a.rarete })));
  assert.deepEqual(g.aTrouver(3), [], 'trop tôt');
  g.trouver(COURONNE, null);
  assert.deepEqual(types(g.aTrouver(10)), TOUTES.filter((t) => t !== COURONNE), 'on ne la trouve qu’une fois');
  for (const t of TOUTES) g.trouver(t, null);
  assert.deepEqual(g.aTrouver(10), [], 'et la collection a une fin');
});

test('la bulle de la forêt montre son icône, et la fée la salue comme une parure', () => {
  assert.deepEqual(I.dessinObjet(COURONNE), { cle: 'itAccessoire', frame: 1 });
  assert.equal(I.dessinObjet(499), null, 'une parure inconnue ne se dessine pas');
  const L = require('../public/minipixiz/langue.js');
  const F = require('../public/minipixiz/faerie.js');
  assert.equal(L.getItemFamily(COURONNE, () => 0), 'une parure');
  const f = new F.Fee(fee('Brindille'), () => 0, null);
  assert.equal(f.salutObjet(COURONNE), 'Cool ! une parure !', 'et pas comme de la nourriture');
});

// ── La garde-robe ─────────────────────────────────────────────────────────

test('la fée qui la trouve la met — sauf si elle est déjà coiffée', () => {
  const lune = fee('Lunéa', [1, 5, 6, 7]);
  const ecrits = [];
  const g = new A.Garderobe({ carte: () => ({ $faerie: [lune] }), enregistrer: (e) => ecrits.push(e) });
  assert.deepEqual(g.trouver(COURONNE, lune), { nouveau: true, portee: true });
  assert.equal(g.portee(lune), COURONNE);
  assert.deepEqual(ecrits, [{ trouves: [400], portes: { 400: 'Lunéa|1,5,6,7' } }], 'écrit tout de suite');
  assert.deepEqual(g.trouver(COURONNE, lune), { nouveau: false, portee: false }, 'une seule fois');
  // Déjà coiffée, elle garde ce qu'elle a : la suivante attend qu'on la lui mette.
  assert.deepEqual(g.trouver(PLUME, lune), { nouveau: true, portee: false });
  assert.equal(g.portee(lune), COURONNE);
  g.mettre(PLUME, lune);
  assert.equal(g.portee(lune), PLUME);
  assert.equal(g.porteuse(COURONNE), null, 'une fée, une parure : la couronne est rangée');
  // Sans fée, elle attend à la garde-robe.
  const seul = new A.Garderobe({ carte: () => ({ $faerie: [] }) });
  assert.deepEqual(seul.trouver(COURONNE, null), { nouveau: true, portee: false });
  assert.equal(seul.porteuse(COURONNE), null);
});

test('une parure, une porteuse : deux homonymes ne la partagent pas, et elle revient si sa fée s’en va', () => {
  const a = fee('Brume', [1, 1, 1, 1]), b = fee('Brume', [2, 1, 1, 1]);
  const carte = { $faerie: [a, null, b] };
  const g = new A.Garderobe({ etat: { trouves: [400], portes: {} }, carte: () => carte });
  assert.equal(g.mettre(COURONNE, a), true);
  assert.equal(g.portee(b), null);
  g.mettre(COURONNE, b);
  assert.equal(g.portee(a), null);
  assert.equal(g.porteuse(COURONNE), b);
  carte.$faerie = [a];
  assert.equal(g.porteuse(COURONNE), null, 'sa porteuse est repartie');
  assert.ok(g.possede(COURONNE), 'la couronne, non');
});

test('un état abîmé se remet d’aplomb', () => {
  const vide = { trouves: [], portes: {} };
  for (const x of [null, undefined, 3, 'x', [], {}, { trouves: 'a' }, { trouves: [999, -1, null, 'z'], portes: [] }]) {
    assert.deepEqual(A.normaliser(x), vide);
  }
  assert.deepEqual(A.normaliser({ trouves: ['400', 400], portes: { 400: 'Zoé|0,0,0,0', 401: 'x', __proto__: null } }),
    { trouves: [400], portes: { 400: 'Zoé|0,0,0,0' } });
  assert.deepEqual(A.normaliser({ trouves: [], portes: { 400: 'Zoé|0' } }), vide, 'on ne porte que ce qu’on a');
  assert.deepEqual(A.normaliser({ trouves: [400], portes: { 400: 'x'.repeat(200) } }).portes, {});
});

test('tant que ses dessins ne sont pas chargés, la fée se dessine nu-tête', async () => {
  const s = sprites(), lune = fee('Lunéa', [2, 5, 6, 7]);
  let lacher;
  const charges = [];
  const g = A.ouvrir(new A.Garderobe({ etat: { trouves: [400], portes: { 400: 'Lunéa|2,5,6,7' } }, carte: () => ({ $faerie: [lune] }) }));
  const pret = g.installer(s, manifeste(), (m) => { charges.push(Object.keys(m)); return new Promise((ok) => { lacher = ok; }); });
  assert.equal(s.itAccessoire, undefined, 'l’icône attend son image');
  lacher(); await pret;
  assert.ok(s.itAccessoire && s.boutonAccessoires);
  assert.equal(A.dessinDe(s, 'portrait', lune), s.portrait);
  const attente = new Promise((ok) => { g.surDessin = ok; });
  lacher(); await attente;
  assert.deepEqual(charges[1].sort(), ['fee@400', 'invPanneau@400-3', 'portrait@400-3'], 'le seul visage utile');
  for (const k of ['portrait', 'invPanneau', 'fee']) {
    const d = A.dessinDe(s, k, lune);
    assert.notEqual(d, s[k]);
    assert.notEqual(d.nom, s[k].nom, 'un autre nom : le cache de rendu ne les confond pas');
    assert.equal(A.dessinDe(s, k, fee('Autre', [2, 5, 6, 7])), s[k]);
  }
  g.retirer(COURONNE);
  assert.equal(A.dessinDe(s, 'portrait', lune), s.portrait);
  A.ouvrir(null);
  assert.equal(A.dessinDe(s, 'portrait', lune), s.portrait);
});

// ── Le sac ────────────────────────────────────────────────────────────────

function sac(fees, etat) {
  const ctx = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? (t) => ({ width: String(t).length * 6 }) : () => {}),
    set: (o, k, v) => { o[k] = v; return true; } });
  globalThis.window = globalThis.window || globalThis;
  globalThis.addEventListener = globalThis.addEventListener || (() => {});
  globalThis.document = globalThis.document || { body: {} };
  globalThis.MinipixizAccessoires = A;
  globalThis.MinipixizFee = require('../public/minipixiz/faerie.js');
  globalThis.MinipixizClient = { rendre: () => ({}), poserRendu() {}, poserVif() {}, partiesDeFee: () => ({}), partiesDeCorps: () => ({}) };
  const canvas = { style: {}, parentElement: { clientWidth: 240, clientHeight: 240 }, addEventListener() {}, getContext: ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  const carte = { $inv: [], $bag: 1, $faerie: fees, $current: 0, $mis: [{ $d: 1 }] };
  const g = A.ouvrir(new A.Garderobe({ etat, carte: () => carte }));
  const inv = new I.Inventaire({ canvas, plateforme: { carte }, garderobe: g, sprites: sprites() });
  inv.ouvrir();
  return { inv, g, carte };
}

test('le volet des accessoires n’apparaît qu’avec la première parure', () => {
  const { inv, g } = sac([fee('Lunéa')], null);
  const tour = () => { const l = []; for (let i = 0; i < 5; i++) { inv.agir('volet'); l.push(inv.volet); } inv.volet = 0; return l; };
  assert.deepEqual(tour(), [1, 2, 3, 0, 1], 'les quatre volets de 2006');
  g.trouver(COURONNE, null);
  assert.deepEqual(tour(), [1, 2, 3, 4, 0]);
});

test('les cases du volet tiennent sous la pastille, quelle que soit la collection', () => {
  const { inv, g } = sac([fee('Lunéa')], { trouves: [400], portes: {} });
  const grille = (n) => { g.liste = () => Array.from({ length: n }, () => A.info(400)); return inv.grilleParures(); };
  assert.deepEqual(grille(1).map((c) => [c.cx, c.pas]), [[200, 32]], 'seule : au milieu, à la taille du sac');
  assert.deepEqual(grille(3).map((c) => c.cx), [184, 216, 200], 'seule sur son rang : au milieu');
  for (let n = 1; n <= 12; n++) {
    const l = grille(n);
    assert.ok(l[0].pas >= 20, `${n} parures : des cases qu’un doigt trouve encore (${l[0].pas})`);
    for (const c of l) {
      const d = c.pas / 2;
      assert.ok(c.cy - d >= 92 && c.cy + d <= 176 && c.cx - d >= 167 && c.cx + d <= 233, `${n} : ${c.cx},${c.cy}`);
    }
    assert.equal(new Set(l.map((c) => c.cx + ',' + c.cy)).size, n);
  }
});

test('toucher la parure la met, la prête, la range — et une fée en mission garde la sienne', () => {
  const a = fee('Lunéa', [1, 1, 1, 1]), b = fee('Mirta', [2, 2, 2, 2]);
  const { inv, g } = sac([a, b], { trouves: [400], portes: {} });
  for (let i = 0; i < 4; i++) inv.agir('volet');
  const z = inv.zones.filter((q) => q.quoi && q.quoi.parure !== undefined || q.parure !== undefined);
  assert.ok(JSON.stringify(inv.zones).includes('"parure":400') || z.length, 'sa case se touche');
  inv.agir({ parure: 400 });
  assert.equal(inv.message, 'Lunéa porte la couronne de fraises des bois.');
  assert.equal(g.porteuse(400), a);
  inv.feeCourante = 1;
  assert.match(inv.survolDe({ parure: 400 }).message, /Accessoire porté par Lunéa\.$/);
  inv.agir({ parure: 400 });
  assert.equal(inv.message, 'Lunéa prête la couronne de fraises des bois à Mirta.');
  inv.agir({ parure: 400 });
  assert.equal(inv.message, 'Mirta range la couronne de fraises des bois.');
  assert.equal(g.porteuse(400), null);
  g.mettre(400, a);
  a.$mission = 0;
  inv.agir({ parure: 400 });
  assert.equal(inv.message, 'Lunéa est en mission, avec la couronne de fraises des bois.');
  assert.equal(g.porteuse(400), a);
});

// ── L'enregistrement ──────────────────────────────────────────────────────

test('ce qui est trouvé ne se perd plus : on réunit, on ne remplace pas', () => {
  const avant = JSON.stringify({ trouves: [400], portes: { 400: 'Zoé|1,2,3,4' } });
  const lu = (s) => JSON.parse(s);
  // Un onglet resté ouvert depuis hier, qui ne connaît pas la couronne.
  assert.deepEqual(lu(S.reunir(avant, '{"trouves":[],"portes":{}}')), lu(avant));
  // Celui qui la connaît et l'a rangée a le dernier mot.
  assert.deepEqual(lu(S.reunir(avant, '{"trouves":[400],"portes":{}}')), { trouves: [400], portes: {} });
  assert.deepEqual(lu(S.reunir(null, '{"trouves":[400,123456],"portes":{"400":"A|0","5":"B"}}')), { trouves: [400], portes: { 400: 'A|0' } });
  for (const x of ['', 'null', '[]', '12', '{"trouves":', 'undefined|undefined']) assert.equal(S.reunir(avant, x), null);
  assert.deepEqual(lu(S.offrir(avant, 400)), lu(avant));
  assert.equal(S.offrir(avant, 7), null);
});

test('le jeu n’écrit pas une garde-robe qu’il n’a pas pu lire', async () => {
  const appels = [];
  const ancien = globalThis.fetch;
  globalThis.fetch = (u, o) => { appels.push([u, o && JSON.parse(o.body)]); return Promise.resolve({ ok: true }); };
  try {
    const p = new P.Plateforme('SID');
    await p.ecrireParures({ trouves: [400], portes: {} });
    assert.equal(appels.length, 0, 'pas encore chargé');
    p.charge = true;
    await p.ecrireParures({ trouves: [400], portes: {} });
    assert.equal(appels.length, 1);
    assert.equal(appels[0][1].slotId, '2');
    const inv = new P.Plateforme('', { invite: true });
    inv.charge = true;
    await inv.ecrireParures({ trouves: [400], portes: {} });
    assert.equal(appels.length, 1, 'un visiteur : en mémoire seulement');
  } finally { globalThis.fetch = ancien; }
});

const PORT = 3619, BASE = `http://127.0.0.1:${PORT}`, CLE = 'cle-accessoires';
const JOUEUR = 'acc' + Date.now().toString(36).slice(-6);
const JSN = { 'Content-Type': 'application/json' };
let proc = null, sid = null;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, { PORT: String(PORT), DATABASE_URL: '', REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: CLE, XMLSOCKET_PORT: '5476', FRUTISCORE_PORT: '5477' }) });
  for (let i = 0; i < 200; i++) {
    try { if ((await fetch(BASE + '/api/loadFrutiSlots?game=snake3')).ok) break; } catch { /* pas prêt */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  const body = JSON.stringify({ username: JOUEUR, password: 'secret123' });
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: JSN, body });
  sid = (await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: JSN, body })).json()).sid;
});
after(() => { if (proc) proc.kill('SIGKILL'); });

test('chaque parure a son picto : une image de la taille des autres, un nom dans les deux langues', () => {
  const en = lire('i18n-serveur/en/pictos.js');
  assert.deepEqual(S.PICTOS.map((p) => p.type), TOUTES);
  for (const p of S.PICTOS) {
    const png = fs.readFileSync(path.join(ROOT, p.image));
    assert.equal(png.toString('latin1', 1, 4), 'PNG', p.image);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [40, 40], 'node scripts/minipixiz-accessoires/pictos.js');
    assert.ok(en.includes(`'pictos.${p.item}'`), p.item);
  }
  assert.ok(S.estPicto('$pixiz_acc400') && !S.estPicto('$pixiz_item46') && !S.estPicto('$pixiz_acc499'));
  assert.deepEqual(S.pictosDe(JSON.stringify({ trouves: [401, 12, 401] })).map((p) => p.item), ['$pixiz_acc401']);
  assert.deepEqual(S.pictosDe('n’importe quoi'), []);
});

test('le serveur garde la garde-robe à part : le bureau ne la voit pas, l’admin peut offrir', async () => {
  const poser = async (slotId, data) => (await fetch(BASE + '/api/saveFrutiSlot', { method: 'POST', headers: JSN,
    body: JSON.stringify({ sid, game: 'minipixiz', slotId, data: JSON.stringify(data) }) })).text();
  const charger = async (plus) => new URLSearchParams(await (await fetch(`${BASE}/api/loadFrutiSlots?sid=${sid}&game=minipixiz${plus || ''}`)).text());
  const carte = P.carteNeuve();
  carte.$faerie = [Object.assign(fee('Sylvine', [3, 4, 5, 6]), { $exp: 0, $hunger: 12, $moral: 10, $bagMax: 2, $shot: 0, $life: 3, $mana: 3,
    $next: [2, 5], $spell: [], $spellCoef: [], $behaviour: [] })];
  carte.$stat.$run = 4;
  assert.equal(await poser('0', carte), 'ok=1');
  assert.equal(await poser('2', { trouves: [400], portes: { 400: 'Sylvine|3,4,5,6' } }), 'ok=1');
  assert.equal(await poser('2', { trouves: [], portes: {} }), 'ok=1', 'un vieil onglet');
  assert.equal(await poser('2', 'n’importe quoi'), 'ok=0');

  const bureau = await charger();
  assert.ok(bureau.get('slot0') && !bureau.has('slot2'), 'le jeu du bureau ne reçoit que ses slots');
  const r = await charger('&parures=1');
  assert.deepEqual(JSON.parse(r.get('slot2')), { trouves: [400], portes: { 400: 'Sylvine|3,4,5,6' } });
  assert.equal(JSON.parse(r.get('slot0')).$faerie[0].$name, 'Sylvine', 'et la fiche est intacte');

  const CLEF = Object.assign({ 'x-admin-key': CLE }, JSN);
  const route = `${BASE}/api/admin/users/${JOUEUR}/minipixiz`;
  const vue = await (await fetch(route, { headers: CLEF })).json();
  assert.deepEqual(vue.parures, [{ id: 400, nom: 'Couronne de fraises des bois', portee: 'Sylvine' }]);
  assert.ok(vue.catalogueParures.length >= 1);
  const offrir = async (id, h) => { const q = await fetch(route + '/parure', { method: 'POST', headers: h || CLEF, body: JSON.stringify({ id }) }); return [q.status, await q.json().catch(() => null)]; };
  assert.equal((await offrir(400))[1].nouvelle, false, 'il l’a déjà');
  assert.equal((await offrir(12))[0], 400);
  assert.ok((await offrir(400, JSN))[0] >= 401, 'sans la clé, rien');

  // ── Le picto : donné à la trouvaille, une fois ; et au cadeau de l'admin ──
  const json = async (u) => (await fetch(`${BASE}${u}${u.includes('?') ? '&' : '?'}sid=${sid}`)).json();
  const pixiz = async (l) => (await json('/api/pictos' + (l ? '?lang=' + l : ''))).filter((p) => p.game === 'Mini-Pixiz');
  const conse = async () => { const c = await json('/api/consecration'); return [c.overall, c.games.find((g) => g.id === 'pixiz')]; };
  assert.deepEqual((await pixiz()).map((p) => [p.id, p.name]), [['$pixiz_acc400', 'Couronne de fraises des bois']]);
  const avant = await conse();
  assert.deepEqual([avant[1].unlocked, avant[1].total], [0, 162], 'un picto en plus, pas une case de l’album');
  assert.equal((await offrir(401))[1].nouvelle, true);
  assert.equal(await poser('2', { trouves: [400], portes: {} }), 'ok=1', 'un onglet qui ne connaît pas encore le cadeau');
  const apres = await pixiz();
  assert.deepEqual(apres.map((p) => p.id), ['$pixiz_acc400', '$pixiz_acc401'], 'chacun une fois');
  assert.deepEqual(await conse(), avant, 'et la consécration n’a pas bougé');
  for (const p of apres) {
    const q = await fetch(BASE + p.url);
    assert.deepEqual([q.status, q.headers.get('content-type')], [200, 'image/png']);
  }
});
