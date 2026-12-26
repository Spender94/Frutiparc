/*
 * ZIBAL — le jeu de Frutiparc 1, rejoué depuis son SWF (sources/zibal/), lancé
 * par la CARTOUCHE « Zibal » de la Mini Frusion.
 *
 * Deux modes, et rien dans le navigateur — tout est gardé par le serveur :
 *   · CHALLENGE : les niveaux s'enchaînent sans passer par le menu, la partie
 *     s'arrête à la première chute ; le classement du jour range par niveau
 *     atteint, puis par temps ;
 *   · ENTRAÎNEMENT : un niveau au choix, parmi ceux déjà atteints en Challenge ;
 *     le meilleur temps de chaque niveau est gardé sur la fruticard.
 *
 * L'ancien Zibal du site (« Zibal 2 », public/zibal/, son défi du jour, son
 * disque) n'existe plus. Le menu n'a plus de « Quitter ».
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const DOSSIER = path.join(ROOT, 'sources', 'zibal');
const lire = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SRV = lire('server.js'), LIGHT = lire('public/light.html'), JS = lire('public/bureau-frutiz.js');
const C = require(path.join(DOSSIER, 'src', 'core.js'));

/* ── Le jeu, sous Node ─────────────────────────────────────────────────────── */

function auMenu(options) {
  const st = C.creerScene(options || {});
  for (let i = 0; i < 400; i++) C.pas(st);
  return st;
}
const NIVEAUX = C.niveaux();
const avancer = (st, n) => { for (let i = 0; i < n; i++) C.pas(st); };
const titres = (st) => {
  const out = [];
  for (let i = 0; i < 6; i++) { const b = st.main.ch('bouton' + i); if (b) out.push(b.v.id); }
  return out;
};
// Gagner le niveau en cours : toutes les perles prises, puis laisser le jeu conclure.
function gagner(st) {
  const t0 = st.g.faits;
  for (let i = 0; i < 4000 && st.g.faits === t0 && st.enJeu; i++) {
    if (st.g.running && st.g.time > 1000) C.gagner(st);
    C.pas(st);
  }
}

test('l’intro mène au menu : « Challenge » et « Entraînement », plus de « Quitter »', () => {
  const st = auMenu();
  assert.equal(st.enJeu, false);
  assert.equal(st.main.frame, 18, 'la boucle du menu');
  assert.equal(st.main.v.nom, '', 'l’accueil ne choisit pas de niveau : pas de nom');
  for (const f of ['t1', 't2']) assert.equal(st.main.ch(f).visible, false, 'ni flèches');
  assert.equal(st.g.ecran, 'accueil');
  // 6 challenge, 7 entraînement ; d'origine : 1 jouer, 2 zapper, 4 meilleurs temps, 5 quitter.
  assert.deepEqual(titres(st), [6, 7, 9], '6 challenge, 7 entraînement, 9 options');
  // Le compte des jokers (« JOKER RESTANT : 2 ») est parti avec « zapper ».
  for (const p of [7, 8, 10]) { const n = st.main.kids.get(p); assert.ok(!n || n.visible === false, 'profondeur ' + p); }
  // Le menu du SWF reste dans le code, éteint.
  assert.deepEqual(titres(auMenu({ menuOrigine: true, zapper: true, meilleursTemps: true })), [1, 2, 4, 5]);
});

test('les quatorze niveaux du SWF, dans l’ordre', () => {
  assert.equal(NIVEAUX.length, 14);
  assert.equal(NIVEAUX[0].nom, 'En route !');
  assert.equal(new Set(NIVEAUX.map((n) => n.nom)).size, 14);
});

test('Challenge : les niveaux s’enchaînent sans repasser par le menu ; la chute arrête la partie', () => {
  const ev = [];
  const st = auMenu({ surDebut: (d) => ev.push(['debut', d.mode, d.niveau]), surProgres: (n) => ev.push(['progres', n]), surFin: (d) => ev.push(['fin', d]) });
  C.clic(st, 300, 258);                              // « Challenge », la première ligne
  for (let i = 0; i < 400 && !st.enJeu; i++) C.pas(st);
  assert.equal(st.enJeu, true);
  // LE DÉCOMPTE : 3, 2, 1 à l'écran, le niveau immobile, le chrono à zéro.
  const vus = [];
  for (let i = 0; i < 4000 && st.g.decompte > 0; i++) {
    const n = st.main.kids.get(300002);
    if (n && vus[vus.length - 1] !== n.libre.t) vus.push(n.libre.t);
    assert.equal(st.g.time, 0, 'le chrono attend la fin du décompte');
    C.pas(st);
  }
  assert.deepEqual(vus, ['3', '2', '1']);
  for (const k of [300000, 300001, 300002]) assert.ok(!st.main.kids.has(k), 'le voile et le chiffre s’effacent');
  avancer(st, 60);
  assert.ok(st.g.time > 0 && st.g.time < 1000, 'le chrono part ensuite, de zéro : ' + st.g.time);
  assert.equal(st.g.mode, 'challenge');
  assert.equal(st.g.niveau, 0);
  assert.equal(st.g.cordeList.length, 4, 'quatre pattes accrochées');
  gagner(st);
  avancer(st, 400);
  assert.equal(st.enJeu, true, 'toujours en jeu : pas de bouton à cliquer');
  assert.deepEqual([st.g.niveau, st.g.faits], [1, 1], 'le niveau 2 a démarré seul');
  assert.equal(st.g.decompte, 0, 'pas de décompte entre deux niveaux');
  gagner(st);
  avancer(st, 400);
  assert.equal(st.g.niveau, 2);
  C.tuer(st);
  avancer(st, 600);
  assert.equal(st.enJeu, false, 'la chute ramène au menu');
  const fin = ev.find((e) => e[0] === 'fin')[1];
  assert.deepEqual([fin.mode, fin.niveaux, fin.detail.length], ['challenge', 2, 2]);
  assert.equal(fin.temps, fin.detail[0] + fin.detail[1], 'le temps : celui des niveaux franchis');
  assert.deepEqual(ev.filter((e) => e[0] === 'progres').map((e) => e[1]), [1, 2], 'chaque niveau atteint s’ouvre à l’entraînement');
  assert.deepEqual(ev[0], ['debut', 'challenge', 0]);
  assert.match(st.g.bilan, /^Challenge : niveau 3 \u00e0 0 % en \d\d'\d\d"\d{3}$/);
});

test('Challenge : la progression — le niveau atteint, et le pourcentage fait de CE niveau', () => {
  const N = C.niveaux(), P = C.PROGRES;
  assert.deepEqual(P, { parNiveau: 60, total: 60 * N.length });
  for (const n of N) assert.equal(60 % (n.f.length + 1), 0, 'la part d’un niveau se divise par ses étapes : ' + n.nom);
  assert.equal(C.progression(0, 0), 0);
  assert.deepEqual(C.lireProgression(C.progression(2, 0)), { niveaux: 2, pourcent: 0 });
  assert.equal(C.progressionLisible(C.progression(2, 0)), 'niveau 3 \u00e0 0 %');
  // Tomber au troisième niveau (un fruit, puis le portail) : son fruit en fait la moitié.
  assert.deepEqual(C.lireProgression(C.progression(2, 1)), { niveaux: 2, pourcent: 50 });
  assert.equal(C.progressionLisible(C.progression(2, 1)), 'niveau 3 \u00e0 50 %');
  assert.equal(C.progression(2, 99), C.progression(2, 1), 'jamais plus de fruits que le niveau n’en a');
  assert.ok(C.progression(2, 1) < C.progression(3, 0), 'le niveau franchi vaut plus que ses fruits');
  // Un niveau à quatre fruits : 20 % par fruit, jamais 100 % sans le portail.
  const quatre = N.findIndex((n) => n.f.length === 4);
  assert.deepEqual([1, 2, 3, 4].map((k) => C.lireProgression(C.progression(quatre, k)).pourcent), [20, 40, 60, 80]);
  // Le jeu fini.
  assert.equal(C.progression(N.length, 0), P.total);
  assert.equal(C.progressionLisible(P.total), 'jeu termin\u00e9');
});
test('Options : chaque action a sa touche, réglable ; un doublon échange', () => {
  let dites = null;
  const st = auMenu({ surTouches: (t) => { dites = t; } });
  assert.equal(C.codeTouche(st, 'ArrowLeft'), C.R.GAUCHE);
  assert.equal(C.codeTouche(st, ' '), C.R.ESPACE);
  assert.equal(C.regler(st, 'q'), false, 'hors du menu Options, le réglage ne prend rien');
  C.clic(st, 300, 314);                              // « Options », la troisième ligne
  assert.equal(st.g.ecran, 'options');
  assert.deepEqual(titres(st), [10, 8], '« Touches d’origine » et « Retour »');
  const lignes = () => [...st.main.kids.values()].filter((n) => n.zone);
  assert.deepEqual(lignes().map((n) => n.zone.action), [0, 1, 2, 3, 4], 'cinq actions');
  assert.ok(!C.ACTIONS.some((a) => a.cle === 'bas'), 'pas de ligne pour « Bas »');
  assert.equal(C.codeTouche(st, 'ArrowDown'), C.R.BAS, 'la flèche du bas garde son rôle en vol');
  const textes = () => [...st.main.kids.values()].filter((n) => n.libre).map((n) => n.libre.t);
  for (const t of ['Options', 'Rotation \u00e0 gauche', 'Rotation \u00e0 droite', 'Fl\u00e8che gauche', 'Espace', 'Maj']) assert.ok(textes().includes(t), t);
  // Un clic sur « Rotation à gauche », puis Q : la touche est prise, la page prévenue.
  const l0 = lignes()[0];
  C.clic(st, l0.m[4] + 20, l0.m[5] + 10);
  assert.equal(st.g.attente, 0);
  assert.equal(C.regler(st, 'Q'), true);
  assert.equal(st.reglage.gauche, 'q');
  assert.deepEqual([C.codeTouche(st, 'q'), C.codeTouche(st, 'Q'), C.codeTouche(st, 'ArrowLeft')], [C.R.GAUCHE, C.R.GAUCHE, 0]);
  assert.equal(dites.gauche, 'q');
  assert.ok(textes().includes('Q'));
  // La touche d'une autre action : les deux échangent (jamais deux actions sur une touche).
  const l1 = lignes()[1];
  C.clic(st, l1.m[4] + 20, l1.m[5] + 10);
  C.regler(st, 'q');
  assert.deepEqual([st.reglage.droite, st.reglage.gauche], ['q', 'ArrowRight']);
  // Échap annule ; « Touches d'origine » remet tout.
  C.clic(st, l1.m[4] + 20, l1.m[5] + 10);
  assert.equal(C.regler(st, 'Escape'), true);
  assert.equal(st.reglage.droite, 'q');
  C.clic(st, 300, 326);
  assert.deepEqual(st.reglage, C.reglagePropre(null));
  assert.equal(st.reglage.gauche, 'ArrowLeft');
  // Un réglage reçu abîmé reprend ses touches d'origine, sans doublon.
  const p = C.reglagePropre({ gauche: 'a', droite: 'a', tir: 12, haut: 'Escape' });
  assert.equal(new Set(Object.values(p)).size, 5);
  assert.deepEqual([p.gauche, p.droite, p.tir, p.haut], ['a', 'ArrowRight', ' ', 'ArrowUp']);
  // Et « Retour » ramène à l'accueil.
  C.clic(st, 300, 366);
  assert.equal(st.g.ecran, 'accueil');
});

test('Entraînement : le niveau choisi, parmi ceux ouverts ; il n’ouvre rien', () => {
  const ev = [];
  const st = auMenu({ niveauMax: 2, surDebut: (d) => ev.push(['debut', d.mode, d.niveau]), surProgres: (n) => ev.push(['progres', n]), surFin: (d) => ev.push(['fin', d]) });
  let grilles = 0;
  st.o.surGrille = () => grilles++;
  st.o.temps = null;
  C.renseigner(st, [null, 12345, null], [null, { rang: 3, sur: 12 }, null]);
  // Les flèches du jeu d'origine ne choisissent plus rien : c'est la grille qui choisit.
  for (let k = 0; k < 3; k++) { C.touche(st, C.R.GAUCHE); avancer(st, 30); }
  assert.equal(st.g.niveau, 2);
  C.clic(st, 300, 286);                              // « Entraînement », la seconde ligne : la grille
  avancer(st, 30);
  assert.deepEqual([st.enJeu, st.g.ecran, grilles], [false, 'grille', 1]);
  assert.deepEqual(titres(st), [8], 'un seul bouton : « Retour »');
  assert.equal(st.main.kids.get(1).visible, true, 'le fond brun reste');
  for (const k of [2, 3, 5]) assert.equal(st.main.kids.get(k).visible, false, 'le nom et les flèches du menu sont cachés : ' + k);
  // Une case par niveau OUVERT (trois), pas une de plus ; le temps et le rang sur celle qui en a.
  const cases = [...st.main.kids.values()].filter((n) => n.zone);
  assert.deepEqual(cases.map((n) => n.zone.niveau), [0, 1, 2]);
  const textes = [...st.main.kids.values()].filter((n) => n.libre).map((n) => n.libre.t);
  for (const t of ['Entra\u00eenement', NIVEAUX[0].nom, NIVEAUX[2].nom, '1', '3', C.toTime(12345), '3e sur 12', 'pas encore de temps']) assert.ok(textes.includes(t), t);
  assert.ok(!textes.includes(NIVEAUX[3].nom) && !textes.includes('4'), 'ni le nom ni le numéro d’un niveau fermé');
  // Chaque carte montre son niveau : le décor réduit, tenu dans la carte, avec Zibal à son départ.
  for (const n of cases) {
    const vue = st.main.ch('carte' + n.zone.niveau);
    assert.ok(vue && !vue.removed, 'l’aperçu du niveau ' + (n.zone.niveau + 1));
    assert.ok(vue._width <= 100.5 && vue._height <= 40.5, 'il tient dans la carte');
    assert.ok(vue._x >= n.m[4] && vue._x + vue._width <= n.m[4] + n.zone.w + 0.5, 'et ne déborde pas');
    assert.ok(vue.ch('zibal'), 'Zibal y est');
    // Zibal y a la proportion de la grande carte du menu d'origine (haute de 165), pas sa taille d'écran.
    const attendu = 100 / (vue._xscale / 100) * (vue._height / 165);
    assert.ok(Math.abs(vue.ch('zibal')._xscale - attendu) < 0.5, 'réduit comme le décor');
  }
  assert.equal(st.main.ch('carte3'), undefined, 'pas d’aperçu pour un niveau fermé');
  assert.equal(textes.filter((t) => t === 'pas encore de temps').length, 2);
  for (const t of textes) assert.doesNotMatch(t, /[°·]/, 'la fonte du jeu n’a pas ces signes : ' + t);
  // « Retour » ramène à l'accueil ; puis la grille, et un clic sur la case du niveau 2 le lance.
  C.clic(st, 300, 378);
  avancer(st, 30);
  assert.deepEqual([st.g.ecran, titres(st)], ['accueil', [6, 7, 9]]);
  for (let i = 0; i < 5; i++) assert.equal(st.main.ch('carte' + i), undefined, 'les aperçus partent avec la grille : ' + i);
  assert.ok(![...st.main.kids.values()].some((n) => n.zone), 'plus de cases à l’accueil');
  C.clic(st, 300, 286);
  avancer(st, 30);
  const c2 = [...st.main.kids.values()].find((n) => n.zone && n.zone.niveau === 1);
  assert.equal(C.survol(st, c2.m[4] + 10, c2.m[5] + 10), true, 'la case se survole');
  C.clic(st, c2.m[4] + 10, c2.m[5] + 10);
  // Le décompte 3, 2, 1 ouvre aussi un niveau d'entraînement : Zibal attend, le chrono ne part qu'après.
  for (let i = 0; i < 400 && !st.enJeu; i++) C.pas(st);
  assert.deepEqual([st.enJeu, st.g.mode, st.g.niveau], [true, 'entrainement', 1]);
  assert.ok(st.g.decompte > 0, 'le décompte tourne');
  assert.ok([...st.main.kids.values()].some((n) => n.libre && n.libre.t === '3'), 'le « 3 » est à l’écran');
  avancer(st, 240);
  assert.equal(st.g.decompte, 0, 'puis le niveau part');
  C.tuer(st);
  avancer(st, 600);
  assert.deepEqual([st.enJeu, st.g.ecran], [false, 'grille'], 'on revient à la grille');
  const c3 = [...st.main.kids.values()].find((n) => n.zone && n.zone.niveau === 2);
  C.clic(st, c3.m[4] + 10, c3.m[5] + 10);
  avancer(st, 240);
  assert.deepEqual([st.enJeu, st.g.mode, st.g.niveau], [true, 'entrainement', 2]);
  ev.length = 0;
  gagner(st);
  avancer(st, 600);
  const fin = ev.find((e) => e[0] === 'fin')[1];
  assert.deepEqual([fin.mode, fin.niveau, fin.victoire], ['entrainement', 2, true]);
  assert.equal(st.g.niveau, 2, 'un seul niveau : il ne passe pas au suivant');
  assert.ok(fin.temps > 0);
  assert.deepEqual(ev.filter((e) => e[0] === 'progres'), [], 'l’entraînement n’ouvre aucun niveau');
  assert.equal(st.niveauMax === undefined ? 2 : st.niveauMax, 2);
});

test('les dessins sont ceux que scripts/extract-zibal.js sort du SWF', () => {
  const swf = path.join(DOSSIER, 'origine', 'zibal.swf');
  assert.equal(fs.statSync(swf).size, 70318, 'le SWF d’origine, intact');
  const tmp = path.join(os.tmpdir(), 'zibal-assets-' + process.pid + '.js');
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'extract-zibal.js'), '--sortie', tmp], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.readFileSync(tmp).equals(fs.readFileSync(path.join(DOSSIER, 'src', 'assets.js'))), 'assets.js est à jour');
  fs.rmSync(tmp, { force: true });
});

/* ── Sur le serveur ────────────────────────────────────────────────────────── */

const PORT = 5747, BASE = 'http://127.0.0.1:' + PORT;
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-zibal-'));
let proc = null;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', ESSAI_LOCAL: '1', ADMIN_KEY: 'cle-zibal',
      // Le Challenge de Zibal est en sommeil (ni scores ni médailles) ; ces essais le rallument,
      // pour garder en état ce qui dort. Le sommeil lui-même : test/roulementSommeil.test.js.
      ZIBAL_AU_CHALLENGE: '1',
      XMLSOCKET_PORT: '5748', FRUTISCORE_PORT: '5749', FRUTI_DATA_DIR: DONNEES,
    }),
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(BASE + '/light')).ok) return; } catch { /* pas prêt */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('serveur indisponible');
});
after(() => {
  if (proc) proc.kill('SIGKILL');
  try { fs.rmSync(DONNEES, { recursive: true, force: true }); } catch { /* déjà parti */ }
});
let hote = 0;
const poster = (route, corps) => fetch(BASE + route, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.1.' + (++hote) }, body: JSON.stringify(corps),
});
const json = (r) => r.json();
// Plus personne n’est servi d’office (26 décembre 2026) : comme n’importe quel joueur, les comptes de ces essais
// ont la console et les cartouches parce qu'ils les ont — ici, données par l'admin à leur inscription.
const EQUIPES = new Set();
async function equiper(username) {
  if (!/^(sykka|kobbs|kasparov|lama1)$/i.test(username) || EQUIPES.has(username)) return;
  EQUIPES.add(username);
  for (const feature of ['miniFrusion', 'cartoucheCorridor', 'cartoucheZibal', 'cartouchePoulpi', 'cartoucheCostomate']) {
    const r = await fetch(BASE + '/api/admin/users/' + username.toLowerCase() + '/game-feature', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': 'cle-zibal' }, body: JSON.stringify({ feature, owned: true }),
    });
    assert.equal(r.status, 200, feature + ' donnée à ' + username);
  }
}
async function connecter(username) {
  const compte = { username, password: 'essai-local-1' };
  await poster('/api/auth/register', compte);
  const { sid } = await (await poster('/api/auth/login', compte)).json();
  assert.ok(sid, username + ' est connecté');
  await equiper(username);
  return sid;
}
const zz = (f, sid) => fetch(BASE + '/zibal/' + f + (sid === null ? '' : '?sid=' + encodeURIComponent(sid)));
const etat = (sid) => fetch(BASE + '/api/zibal/etat?sid=' + encodeURIComponent(sid)).then(json);
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
// Une partie de Challenge : `detail` = le temps de chaque niveau franchi.
async function challenge(sid, detail, plus) {
  const p = await poster('/api/zibal/partie', { sid, mode: 'challenge' }).then(json);
  assert.equal(p.ok, true, JSON.stringify(p));
  const temps = detail.reduce((a, x) => a + x, 0);
  if (temps > 1900) await attendre(temps - 1900);
  return poster('/api/zibal/score', Object.assign({ sid, jeton: p.jeton, niveaux: detail.length, temps, detail }, plus || {})).then(json);
}
const carte = async (sid, u) => {
  const c = await fetch(`${BASE}/api/light/fruticard?sid=${encodeURIComponent(sid)}&g=zibal&u=${u}`).then(json);
  return c.lignes.flatMap((l) => (l.list || []).filter((m) => m.type === 'text').map((m) => m.param.text));
};

test('la page et ses fichiers : à qui a la cartouche, à personne d’autre', async () => {
  const sid = await connecter('Sykka'), autre = await connecter('joueur');
  for (const f of ['', 'src/style.css', 'src/assets.js', 'src/core.js', 'src/game.js']) {
    const r = await zz(f, sid);
    assert.equal(r.status, 200, f || 'la page');
    const octets = Buffer.from(await r.arrayBuffer());
    assert.ok(octets.equals(fs.readFileSync(path.join(DOSSIER, f || 'page-parc.html'))), (f || 'la page') + ' est servi tel quel');
    assert.equal((await zz(f, autre)).status, 404, (f || 'la page') + ' : pas sans la cartouche');
    assert.equal((await zz(f, null)).status, 404, (f || 'la page') + ' : pas sans session');
  }
  for (const f of ['README.md', 'index.html', 'page-parc.html', 'origine/zibal.swf', 'tools/original.html', 'src/', 'game.js', 'assets.js', 'lang/en.js']) {
    assert.equal((await zz(f, sid)).status, 404, f);
  }
  // Les routes du jeu non plus, sans la cartouche.
  assert.equal((await fetch(BASE + '/api/zibal/etat?sid=' + autre)).status, 404);
  assert.equal((await poster('/api/zibal/partie', { sid: autre, mode: 'challenge' })).status, 404);
  assert.equal((await poster('/api/zibal/score', { sid: autre, jeton: 'x' })).status, 404);
});

test('rien dans le navigateur : la page prend ses niveaux au serveur et lui rend chaque partie', () => {
  const page = lire('sources/zibal/page-parc.html');
  assert.doesNotMatch(page, /localStorage|sessionStorage|document\.cookie/);
  for (const r of ['/api/zibal/etat', '/api/zibal/partie', '/api/zibal/score']) assert.ok(page.includes(r), r);
  assert.match(page, /<script src="\/js\/eject-watch\.js" data-jeu="zibal"><\/script>/);
  assert.doesNotMatch(page, /Quitter/i);
  assert.doesNotMatch(lire('sources/zibal/src/game.js'), /localStorage/);
});

test('Challenge : classé à la progression, puis au temps ; le niveau atteint s’ouvre à l’entraînement', async () => {
  const sykka = await connecter('Sykka'), kobbs = await connecter('Kobbs'), kasparov = await connecter('Kasparov');
  const e0 = await etat(sykka);
  assert.deepEqual([e0.ok, e0.niveauMax, e0.challenge, e0.entrainement], [true, 0, null, new Array(14).fill(null)]);
  // Sykka : deux niveaux en 3,4 s. Kobbs : un niveau, plus vite. Kasparov : deux niveaux, plus lentement.
  let r = await challenge(sykka, [1600, 1800]);
  // Deux niveaux franchis, tombée d'entrée au troisième : « niveau 3 à 0 % ».
  assert.deepEqual([r.ok, r.niveaux, r.temps, r.pourcent, r.classe, r.rang, r.record, r.niveauMax], [true, 2, 3400, 0, true, 1, true, 2]);
  r = await challenge(kobbs, [1500]);
  assert.deepEqual([r.ok, r.niveaux, r.rang, r.niveauMax], [true, 1, 2, 1], 'un niveau de moins : derrière, même plus rapide');
  // Kasparov : les deux mêmes niveaux, bien plus lentement — mais UN FRUIT ramassé au troisième, où il tombe.
  r = await challenge(kasparov, [2500, 2500], { fruits: 1 });
  assert.deepEqual([r.ok, r.niveaux, r.pourcent, r.rang], [true, 2, 50, 1], 'aller plus loin passe devant, quel que soit le temps');
  // À progression égale (deux niveaux, comme Sykka), le temps le plus court passe devant.
  r = await challenge(kobbs, [1500, 1600]);
  assert.deepEqual([r.ok, r.pourcent, r.rang], [true, 0, 2], 'plus rapide que Sykka : devant elle, derrière Kasparov');
  // Plus de fruits que le niveau n'en a : refusé.
  assert.equal((await challenge(kobbs, [1500, 1500], { fruits: 2 })).error, 'fruits');
  assert.equal((await challenge(kobbs, [], { fruits: 1 })).error, 'fruits', 'le premier niveau n’a pas de fruit');
  // Moins bien que son score du jour : rien ne bouge.
  r = await challenge(sykka, [1900]);
  assert.deepEqual([r.ok, r.classe, r.record, r.niveauMax], [true, false, false, 2]);
  // Une partie sans niveau franchi ne classe pas.
  assert.deepEqual(await challenge(kobbs, []), { ok: true, niveaux: 0 });
  // Le classement du jour, à l'onglet « Zibal » du Challenge.
  const c = await fetch(BASE + '/api/light/challenge?sid=' + sykka).then(json);
  assert.ok(c.games.some((g) => g.game === 'zibal'), 'son onglet');
  const s = await fetch(`${BASE}/api/light/scores?sid=${sykka}&rk=zibal_challenge`).then(json).catch(() => null);
  const e = await etat(sykka);
  assert.deepEqual([e.niveauMax, e.challenge], [2, { pourcent: 0, niveaux: 2, temps: 3400 }]);
  assert.match(SRV, /zibal_challenge:\s+\{ name: 'Zibal',\s+game: 'zibal',\s+type: 'C'/);
  assert.match(SRV, /if \(rankingId === 'zibal_challenge'\) return zibalEtiquette\(n, lang\);/);
  void s;
});

test('le serveur refuse ce qui ne tient pas : jeton, temps, détail', async () => {
  const sid = await connecter('Lama1');
  const p = await poster('/api/zibal/partie', { sid, mode: 'challenge' }).then(json);
  // Plus de temps de jeu que de temps écoulé ; un niveau en moins d'une seconde et demie ; un détail qui ne fait pas le total.
  for (const corps of [{ niveaux: 3, temps: 60000, detail: [20000, 20000, 20000] }, { niveaux: 1, temps: 900, detail: [900] }, { niveaux: 2, temps: 1900, detail: [1600] }]) {
    const q = await poster('/api/zibal/partie', { sid, mode: 'challenge' }).then(json);
    assert.equal((await poster('/api/zibal/score', Object.assign({ sid, jeton: q.jeton }, corps)).then(json)).error, 'temps', JSON.stringify(corps));
  }
  assert.equal((await poster('/api/zibal/score', { sid, jeton: 'faux', niveaux: 1, temps: 1600, detail: [1600] }).then(json)).error, 'jeton');
  assert.equal((await poster('/api/zibal/score', { sid, jeton: p.jeton, niveaux: 1, temps: 1600, detail: [1600] }).then(json)).ok, true);
  assert.equal((await poster('/api/zibal/score', { sid, jeton: p.jeton, niveaux: 1, temps: 1600, detail: [1600] }).then(json)).error, 'jeton_deja_rendu', 'un jeton ne sert qu’une fois');
  assert.equal((await poster('/api/zibal/partie', { sid, mode: 'autre' }).then(json)).error, 'mode');
});

test('Entraînement : seulement sur un niveau atteint en Challenge ; le meilleur temps de chaque niveau est gardé', async () => {
  const sid = await connecter('Sykka');                // niveauMax 2 depuis le Challenge plus haut
  assert.equal((await poster('/api/zibal/partie', { sid, mode: 'entrainement', niveau: 3 }).then(json)).error, 'niveau', 'pas un niveau jamais atteint');
  assert.equal((await poster('/api/zibal/partie', { sid, mode: 'entrainement', niveau: -1 }).then(json)).error, 'niveau');
  const jouer = async (niveau, corps) => {
    const p = await poster('/api/zibal/partie', { sid, mode: 'entrainement', niveau }).then(json);
    assert.equal(p.ok, true);
    return poster('/api/zibal/score', Object.assign({ sid, jeton: p.jeton }, corps)).then(json);
  };
  const court = (x) => ({ ok: x.ok, niveau: x.niveau, temps: x.temps, record: x.record, meilleur: x.meilleur });
  assert.deepEqual(court(await jouer(2, { victoire: true, temps: 1800 })), { ok: true, niveau: 2, temps: 1800, record: true, meilleur: 1800 });
  assert.deepEqual(court(await jouer(2, { victoire: true, temps: 1900 })), { ok: true, niveau: 2, temps: 1900, record: false, meilleur: 1800 });
  const dernier = await jouer(2, { victoire: true, temps: 1700 });
  assert.deepEqual(court(dernier), { ok: true, niveau: 2, temps: 1700, record: true, meilleur: 1700 });
  // LE RANG de ce temps parmi ceux des autres joueurs : seul pour l'instant.
  assert.deepEqual(dernier.rang, { rang: 1, sur: 1 });
  assert.deepEqual([dernier.entrainement[2], dernier.rangs[2], dernier.rangs[0]], [1700, { rang: 1, sur: 1 }, null]);
  assert.deepEqual(await jouer(0, { victoire: false, temps: 500 }), { ok: true, niveau: 0, record: false }, 'une chute n’écrit rien');
  assert.equal((await jouer(1, { victoire: true, temps: 400 })).error, 'temps');
  const e = await etat(sid);
  assert.deepEqual(e.entrainement.slice(0, 4), [null, null, 1700, null]);
  assert.deepEqual([e.niveauMax, e.challenge], [2, { pourcent: 0, niveaux: 2, temps: 3400 }], 'l’entraînement n’ouvre rien et ne classe pas');
  assert.deepEqual(e.rangs.slice(0, 4), [null, null, { rang: 1, sur: 1 }, null]);
  // Un nouveau venu : le premier niveau seulement.
  const neuf = await connecter('Kasparov');
  assert.equal((await etat(neuf)).niveauMax, 2);
  // Un autre joueur fait mieux sur le même niveau : il passe devant, et Sykka devient 2e sur 2.
  const jouerEn = async (s, niveau, temps) => {
    const p = await poster('/api/zibal/partie', { sid: s, mode: 'entrainement', niveau }).then(json);
    await new Promise((ok) => setTimeout(ok, 1));
    return poster('/api/zibal/score', { sid: s, jeton: p.jeton, victoire: true, temps }).then(json);
  };
  const mieux = await jouerEn(neuf, 2, 1600);
  assert.deepEqual(mieux.rang, { rang: 1, sur: 2 });
  assert.deepEqual((await etat(sid)).rangs[2], { rang: 2, sur: 2 });
});

test('la fruticard : le record du Challenge, puis le meilleur temps de chaque niveau à l’entraînement', async () => {
  const sid = await connecter('Sykka'), autre = await connecter('joueur');
  const f = await fetch(`${BASE}/api/light/fiche?sid=${sid}&u=sykka`).then(json);
  assert.ok(f.scores.fcards.some((c) => c.id === 'zibal' && c.nom === 'Zibal'), 'le titre « Zibal » dans la liste');
  const g = await fetch(`${BASE}/api/light/fiche?sid=${autre}&u=joueur`).then(json);
  assert.ok(!g.scores.fcards.some((c) => c.id === 'zibal'), 'pas chez qui n’a pas la cartouche');
  const t = await carte(sid, 'sykka');
  assert.equal(t[0], 'mode challenge');
  assert.equal(t[1], 'niveau 3 à 0 %');
  assert.equal(t[2], 'en 0\'03"400');
  assert.match(t[3], /^le \d\d\/\d\d\/\d{4}$/);
  assert.equal(t[4], 'entraînement');
  const reste = t.slice(5);
  assert.equal(reste.length, 42, 'quatorze niveaux : le nom, le temps, le rang');
  // À droite du temps, le rang parmi ceux qui ont un temps sur ce niveau (un autre joueur y est plus rapide).
  assert.deepEqual(reste.slice(0, 9), ['1. En route !', '—', '', '2. ' + NIVEAUX[1].nom, '—', '', '3. ' + NIVEAUX[2].nom, '0\'01"700', '2e/2']);
});

test('l’ancien Zibal n’existe plus : ni dossier, ni défi du jour, ni disque, ni vitrine', async () => {
  const sid = await connecter('Kobbs');
  for (const f of ['public/zibal', 'sources/zibal-itch', 'scripts/zibal-integrer.js', 'public/images/m/zibal.webp', 'sources/jaquettes/zibal.png', 'public/frutiz/sprites/disc_jaquette_zibal.svg']) {
    assert.ok(!fs.existsSync(path.join(ROOT, f)), f);
  }
  assert.equal((await fetch(BASE + '/api/zibal/defi?sid=' + sid)).status, 404);
  for (const light of ['&light=1', '']) {
    const xml = await fetch(`${BASE}/ff/ls?uid=disccollector${light}&sid=${sid}`).then((r) => r.text());
    assert.doesNotMatch(xml, /ziballight|corridorlight|\nzibal<|\ncorridor</, 'Mes disques' + light);
  }
  const disques = LIGHT.slice(LIGHT.indexOf('var DISCS = ['), LIGHT.indexOf('\n  ];', LIGHT.indexOf('var DISCS = [')));
  assert.ok(disques.length > 200);
  assert.doesNotMatch(disques, /tab: "(zibal|corridor)"/);
  assert.doesNotMatch(SRV, /ziballight: \{|corridorlight: \{|\/api\/zibal\/defi'|RANKINGS\.zibal_classic|zibal_classic: \{/);
  assert.doesNotMatch(lire('public/login-bis.html'), /zibal:|zibal\.(png|webp)/i, 'pas de vignette à l’accueil : le jeu se lance par sa cartouche');
  // Son épreuve de quête est retirée : plus proposée nulle part.
  const Q = require(path.join(ROOT, 'quetes.js'));
  assert.equal(Q.MESURES['zibal-temps'].retiree, true);
  assert.ok(!Q.catalogueDefis().some((x) => x.groupe === 'Zibal'));
});

test('la cartouche lance le jeu, et sa page allume le voyant', async () => {
  assert.match(JS, /\{ jeu: 'zibal', nom: 'Zibal', teinte: '#FFFFFF', lueur: '255,170,60', bulle: '#FFD08A' \},/);
  assert.match(JS, /zibal:\s+\{ panneau: '#zibal-panel',\s+titre: 'Zibal',\s+l: 612, h: 426 \}/);
  assert.match(LIGHT, /zibal: "#zibal-frame"/);
  assert.match(LIGHT, /zibal: "\/zibal\/"/);
  assert.match(SRV, /\n  zibal:     15,\n/);
  const sid = await connecter('Kasparov');
  const r = await (await fetch(`${BASE}/api/check-ejected?fd=0&sid=${sid}&game=zibal`)).json();
  assert.equal(r.ejected, false);
  // (Le voyant se lit sur la socket du joueur : hors ligne, le battement est
  // accepté et c'est tout — on vérifie ici que le serveur connaît le jeu.)
  assert.match(SRV, /zibal: \{ voyant: 'zibal', nom: 'Zibal' \}/);
});
