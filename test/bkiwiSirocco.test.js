/*
 * BURNING KIWI — SIROCCO, le septième circuit (public/bkiwi/jeu/sirocco.js).
 *
 * Ce que ces tests verrouillent :
 *   · LE CIRCUIT est celui que son générateur dessine, au point près ;
 *   · LE VENT ET LES DUNES ne dépendent que de l'horloge de la course : deux
 *     courses ont le même désert, un fantôme et un temps se comparent ;
 *   · LES ADVERSAIRES passent, du premier tour au dernier : leurs points de
 *     passage sont sur la route et hors des dunes arrivées ;
 *   · LA PASSE, le raccourci, est ouverte au départ et prise à la fin ;
 *   · LES SIX AUTRES n'en savent rien : ni vent, ni sable, ni coupe ;
 *   · LE SERVEUR lui donne son tableau — un temps de Sirocco ne va pas se
 *     ranger chez le dernier circuit couru — et garde son fantôme ;
 *   · LE CHALLENGE fait tourner les sept circuits, sans en clouer un à un jour
 *     de la semaine, et relit l'archive de 2026 sous les six d'alors ;
 *   · LE DÉCOR : tout ce qui est posé est sur la planche.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const lire = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

globalThis.window = undefined;
for (const f of ['public/kaluga/moteur/formes.js', 'public/kaluga/moteur/flash.js', 'public/kaluga/moteur/texte.js',
  'public/bkiwi/jeu/scripts-images.js', 'public/bkiwi/jeu/fantome.js', 'public/bkiwi/jeu/biblio.js', 'public/bkiwi/jeu/donnees.js',
  'public/bkiwi/jeu/sirocco-donnees.js', 'public/bkiwi/jeu/sirocco.js', 'public/bkiwi/jeu/moteur.js']) require(path.join(ROOT, f));
const K = globalThis.KalugaMoteur;
const J = globalThis.BkiwiJeu;
const S = J.sirocco;
const PISTE = JSON.parse(lire('public/bkiwi/data/track06.json'));

// ── lire une zone du circuit ──
const sub = PISTE.perso[PISTE.perso[0].frames[0].ops[0].c].frames[0].ops;
const enfant = (liste, nom) => liste.find((o) => o.n === nom);
function traces(id) {                            // les contours fermés sous un clip, aplatis
  const d = PISTE.perso[id];
  if (d.t === 'clip') return d.frames[0].ops.flatMap((o) => traces(o.c));
  return d.ops.flatMap((o) => o.d.split('M').filter(Boolean).map((s) => s.match(/-?\d+(?:\.\d+)?/g).map(Number)
    .reduce((t, v, i, n) => (i % 2 ? t : t.concat([[v, n[i + 1]]])), [])));
}
function dedans(contours, x, y) {
  let c = false;
  for (const p of contours) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  }
  return c;
}
const TERRE = traces(enfant(sub, 'borderZone').c);
const DUNES = J.SIROCCO.dunes.map((d) => {
  const clip = PISTE.perso[enfant(PISTE.perso[enfant(sub, 'dunes').c].frames[0].ops, d.nom).c];
  return Object.assign({ corps: traces(enfant(clip.frames[0].ops, 'zone').c) }, d);
});
// Une dune à l'instant t, comme J.sirocco.placer la pose.
const sousDune = (d, x, y, t) => {
  const a = S.avancee(t), m = d.a.map((v, i) => v + (d.b[i] - v) * a);
  return dedans(d.corps, (x - m[0]) / m[2], (y - m[1]) / m[2]);
};

test('le circuit publié est celui que le générateur dessine', () => {
  const ou = fs.mkdtempSync(path.join(os.tmpdir(), 'sirocco-'));
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts/bkiwi-sirocco/generer.js'), ou], { stdio: 'pipe' });
    assert.strictEqual(fs.readFileSync(path.join(ou, 'track06.json'), 'utf8'), lire('public/bkiwi/data/track06.json'), 'data/track06.json');
    assert.strictEqual(fs.readFileSync(path.join(ou, 'sirocco-donnees.js'), 'utf8'), lire('public/bkiwi/jeu/sirocco-donnees.js'), 'jeu/sirocco-donnees.js');
  } finally { fs.rmSync(ou, { recursive: true, force: true }); }
  // Ses images sont là, et la page charge ses deux fichiers avant le moteur.
  for (const i of Object.values(PISTE.images)) assert.ok(fs.existsSync(path.join(ROOT, 'public/bkiwi/data/img', i.f)), i.f);
  assert.match(lire('public/bkiwi/index.html'), /jeu\/sirocco-donnees\.js[\s\S]*jeu\/sirocco\.js[\s\S]*jeu\/moteur\.js/);
});

test('le vent : il pousse vers l\'est, souffle en rafales annoncées, et toujours les mêmes', () => {
  assert.ok(S.DIR.x > 0.9, 'd\'ouest en est');
  assert.ok(Math.abs(Math.hypot(S.DIR.x, S.DIR.y) - 1) < 0.01);
  const forces = [];
  for (let t = 0; t < 150; t += 0.1) forces.push(S.force(t));
  assert.deepStrictEqual(forces, forces.map((_, i) => S.force([...Array(i)].reduce((t) => t + 0.1, 0))), 'la même seconde, le même vent');
  assert.ok(Math.min(...forces) > 0, 'il ne tombe jamais tout à fait');
  assert.ok(Math.max(...forces) < 4, 'et n\'emporte pas une voiture qui en fait dix : ' + Math.max(...forces));
  assert.ok(S.rafale(0).v === 0 && S.rafale(5).v === 0, 'le départ se prend par temps calme');
  let n = 0;
  for (let i = 1; i < forces.length; i++) if (S.rafale((i - 1) / 10).v === 0 && S.rafale(i / 10).v > 0) n++;
  assert.ok(n >= 10 && n <= 18, n + ' rafales en deux minutes et demie');
});

test('les dunes avancent sans jamais reculer, puis s\'arrêtent : trois tours, trois circuits', () => {
  assert.strictEqual(S.avancee(0), 0);
  assert.strictEqual(S.avancee(S.DUREE), 1);
  assert.strictEqual(S.avancee(S.DUREE * 3), 1);
  // Ce qu'elles prennent de la route, à chacun des trois tours.
  const pris = [0, 32, 64, 96].map((t) => {
    let n = 0;
    for (let x = 6; x < 2270; x += 12) for (let y = 6; y < 2150; y += 12) if (!dedans(TERRE, x, y) && DUNES.some((d) => sousDune(d, x, y, t))) n++;
    return n;
  });
  for (let i = 1; i < pris.length; i++) assert.ok(pris[i] > pris[i - 1] * 1.05, 'plus de sable au tour suivant : ' + pris.join(' → '));
});

test('les adversaires passent, du premier tour au dernier', () => {
  const { CP, startPoints } = J.SIROCCO;
  assert.ok(CP.length > 30);
  assert.strictEqual(startPoints.length, 4);
  for (const p of startPoints) assert.ok(!dedans(TERRE, p.x, p.y) && !DUNES.some((d) => sousDune(d, p.x, p.y, 0)), 'place ' + p.id);
  CP.forEach((c, i) => {
    assert.ok(!dedans(TERRE, c.x, c.y), 'le point ' + i + ' est sur la route');
    for (const t of [0, 48, 96]) assert.ok(!DUNES.some((d) => sousDune(d, c.x, c.y, t)), 'le point ' + i + ' est hors du sable à ' + t + ' s');
  });
});

test('la Passe : ouverte au départ, prise à la fin — et l\'épingle ne l\'est jamais', () => {
  const passe = DUNES.find((d) => d.portance);
  assert.ok(passe && passe.portance < 1, 'le sable frais y porte moins que le bas-côté');
  // Ce qu'il reste de route en travers du raccourci, à son point le plus serré.
  const G = require(path.join(ROOT, 'scripts/bkiwi-sirocco/geometrie.js')), T = require(path.join(ROOT, 'scripts/bkiwi-sirocco/trace.js'));
  const axe = G.habiller(G.courbe(T.PASSE, false, 12), false).slice(6, -6);
  const libre = (t) => Math.min(...axe.map((p) => {
    let w = 0;
    for (let o = -p.l / 2; o <= p.l / 2; o += 3) {
      const x = p.x + p.nx * o, y = p.y + p.ny * o;
      if (!dedans(TERRE, x, y) && !DUNES.some((d) => sousDune(d, x, y, t))) w += 3;
    }
    return w;
  }));
  const [un, deux, trois] = [6, 42, 78].map(libre);   // l'instant où l'on y passe, à chacun des trois tours
  assert.ok(un > deux && deux > trois, [un, deux, trois].join(' → '));
  assert.ok(un >= 45, 'au premier tour, on y tient : ' + un);
  assert.ok(trois <= 6, 'au troisième, le sable la barre : ' + trois);
  // Ses points de passage s'élargissent pour le joueur, et pour lui seul.
  assert.ok(J.SIROCCO.CP.some((c) => c.raccourci > 1));
  assert.match(lire('public/bkiwi/jeu/moteur.js'), /if \(idCar == 0 && CPt\[car\.currentCP\] && CPt\[car\.currentCP\]\.raccourci\)/);
});

test('les six circuits d\'origine n\'en savent rien', () => {
  const M = {}; J.initialiserDonnees(M);
  assert.strictEqual(M.nbTracks, 6, 'le palmarès et les tournois en comptent toujours six');
  const avant = JSON.stringify([M.tracks.slice(0, 6), M.CP.slice(0, 6)]);
  S.installer(M);
  assert.strictEqual(JSON.stringify([M.tracks.slice(0, 6), M.CP.slice(0, 6)]), avant, 'leurs données ne bougent pas');
  assert.strictEqual(M.tracks[6].title, 'Sirocco');
  assert.strictEqual(M.tracks[6].totalLaps, 3);
  for (const CP of M.CP.slice(0, 6)) for (const c of CP || []) assert.ok(!c.raccourci);
  J.M = {};
  for (const id of [0, 1, 2, 3, 4, 5]) {
    S.entrer(id);
    assert.strictEqual(S.actif, false);
    assert.strictEqual(S.pousser({ speed: 16 }, false), 0, 'pas de vent sur le circuit ' + id);
    assert.strictEqual(S.ensable(100, 100), false);
    assert.strictEqual(S.portance, 1);
  }
});

test('les menus : la vignette, la ligne du palmarès, le bouton, l\'anglais', () => {
  const json = JSON.parse(lire('public/bkiwi/data/bkiwi.json'));
  const biblio = { perso: json.perso, images: {} };
  const charger = K.chargerImage; let vue = null;
  K.chargerImage = (src) => { vue = src; };
  try { S.greffer(biblio); S.greffer(biblio); } finally { K.chargerImage = charger; }   // deux fois : une seule greffe
  assert.ok(fs.existsSync(path.join(ROOT, 'public', vue.replace(/^\//, ''))), vue);
  assert.strictEqual(biblio.perso[267].frames[0].ops.filter((o) => o.n === 'track6').length, 1);
  const tableau = biblio.perso[501].frames;
  const ligne = tableau[5].ops.filter((o) => o.p >= 900);
  assert.deepStrictEqual(ligne.filter((o) => o.n).map((o) => o.n), ['lapCar_6', 'totalCar_6']);
  assert.deepStrictEqual(tableau[6].ops.filter((o) => o.x >= 900).map((o) => o.x).sort(), ligne.map((o) => o.p).sort(), 'la ligne s\'en va avec son image');
  for (const o of ligne) assert.ok(biblio.perso[o.c], 'le dessin ' + o.c + ' existe');
  assert.strictEqual(biblio.perso.siroccoNom.ops.length, 7, 's, i, r, o, c, c, o');
  // Il est dans la liste des courses, ouvert à tous ; les deux extras, eux, se
  // gagnent toujours à la coupe élite.
  const menu = lire('public/bkiwi/jeu/menu.js');
  assert.match(menu, /\[0, 1, 2, 3, 6\]\.forEach\(function \(n, rang\) \{\s*\n\s*if \(M\.tracks\[n\]\) J\.attachButton\(n == 6 \? 36 : 31 \+ n/);
  assert.match(menu, /if \(M\.vs\.selectedTrack > 3 && M\.vs\.selectedTrack != 6 && !M\.vs\.\$wss\) M\.vs\.selectedTrack = 0;/);
  assert.match(menu, /if \(J\.checkMode\(M\.SURVIVOR\) && M\.vs\.\$wss\) \{/);
  assert.match(lire('public/bkiwi/lang/en.js'), /'bkiwi\.resume\.6'/);
  assert.strictEqual(require(path.join(ROOT, 'public/bkiwi/server/net.js')).NB_PISTES, 7, 'le salon en ligne le propose');
});

test('la fruticard ne montre Sirocco qu\'une fois couru', () => {
  const F = require(path.join(ROOT, 'fruticard.js'));
  const carte = (c) => JSON.stringify(F.lignes('bkiwi', c));
  const ts = (n, t) => Array.from({ length: n }, () => ({ $fcLap: 31000, $fcTotal: 95000 })).concat(t ? [t] : []);
  assert.ok(!carte({ $ts: ts(6) }).includes('sirocco'), 'une carte d\'avant');
  assert.ok(!carte({ $ts: ts(6, { $fcLap: 9999999, $fcTotal: 9999999 }) }).includes('sirocco'), 'un record vierge');
  assert.ok(carte({ $ts: ts(6, { $fcLap: 34000, $fcTotal: 105000 }) }).includes('sirocco'), 'une course bouclée');
});

// ── Le serveur ────────────────────────────────────────────────────────────

const PORT = 3467;
const BASE = `http://127.0.0.1:${PORT}`;
let serveur;
before(async () => {
  serveur = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: 'cle-de-test', XMLSOCKET_PORT: '5166', FRUTISCORE_PORT: '5167',
    }),
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(BASE + '/api/loadFrutiSlots?game=bkiwi')).ok) return; } catch { /* pas encore */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('serveur indisponible');
});
after(() => { if (serveur) serveur.kill('SIGKILL'); });

test('le serveur : son tableau à lui, pas celui d\'un autre circuit ; et son fantôme', async () => {
  // (Un pseudo neuf à chaque passage : sans base, le serveur garde ses records dans data/.)
  const nom = 'sable' + Date.now().toString(36).slice(-6);
  const body = JSON.stringify({ username: nom, password: 'secret123' });
  const poste = (u) => fetch(BASE + u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  await poste('/api/auth/register');
  const { sid } = await (await poste('/api/auth/login')).json();
  assert.ok(sid);
  const score = (track, temps) => fetch(`${BASE}/api/saveScore?` + new URLSearchParams({ sid, game: 'bkiwi', score: temps, data: 'Kiwix:2:1', track, gm: 3, doigt: 0 })).then((r) => r.json());

  const vert = await score(0, 90000);
  assert.strictEqual(vert.rankingId, 'bkiwi_track0_classic');
  const sable = await score(6, 61000);            // meilleur que son temps de Green Hill
  assert.deepStrictEqual([sable.ok, sable.updated, sable.rankingId, sable.oldScore], [true, true, 'bkiwi_track6_classic', 0]);
  const encore = await score(0, 89000);
  assert.deepStrictEqual([encore.updated, encore.oldScore, encore.newScore], [true, 90000, 89000], 'Green Hill n\'a pas vu passer Sirocco');
  // Un huitième circuit n'existe pas : il ne se range pas chez Sirocco pour autant.
  assert.strictEqual((await score(7, 1000)).rankingId, 'bkiwi_track0_classic', 'un rang inconnu garde le dernier circuit couru');

  const livre = (await fetch(BASE + '/api/club/records?limit=50').then((r) => r.json())).rankings;
  const tableau = livre.find((r) => r.id === 'bkiwi_track6_classic');
  assert.strictEqual(tableau.name, 'Burning Kiwi - Sirocco');
  assert.ok(tableau.scores.some((s) => s.user.toLowerCase() === nom && s.score === 61000), 'le livre des records le tient');
  assert.ok(livre.some((r) => r.id === 'bkiwi_track6_challenge'), 'et son Challenge aussi');

  const trace = J.encoderFantome({ moves: [{ x: 700, y: 300, r: 0 }, { x: 710, y: 300, r: 2 }] });
  const pose = await fetch(BASE + '/api/bkiwi/ghost', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ sid, track: 6, car: 3, time: 105000, data: trace }).toString() }).then((r) => r.json());
  assert.deepStrictEqual(pose, { ok: true, saved: true, t: 105000 });
  const lu = await fetch(`${BASE}/api/bkiwi/ghost?sid=${sid}&track=6`).then((r) => r.json());
  assert.strictEqual(lu.ghost.t, 105000);
});

// ── La rotation du Challenge ──────────────────────────────────────────────

test('sept circuits se relaient : chacun son tour, jamais cloué à un jour de la semaine', () => {
  const src = /function getBkiwiDailyTrack\([\s\S]*?\n\}/.exec(lire('server.js'))[0];
  const circuit = new Function('BKIWI_NB_CIRCUITS', src + '\nreturn getBkiwiDailyTrack;')(7);   // eslint-disable-line no-new-func
  const le = (a, m, j) => circuit(new Date(Date.UTC(a, m - 1, j, 12)));
  // L'archive de 2026 se relit sous les circuits de 2026 : le quantième modulo six.
  assert.deepStrictEqual([26, 27, 28, 29, 30, 31].map((j) => le(2026, 12, j)), [0, 1, 2, 3, 4, 5]);
  // Les premiers jours de janvier n'ont pas bougé à l'arrivée de Sirocco, le 6.
  assert.deepStrictEqual([1, 2, 3, 4, 5, 6, 7].map((j) => le(2027, 1, j)), [1, 2, 3, 4, 5, 6, 0]);
  const semaine = new Set(), vus = {};
  for (let j = 1; j <= 364; j++) {
    const t = le(2027, 1, j);
    assert.ok(t >= 0 && t < 7);
    assert.notStrictEqual(t, le(2027, 1, j - 1), 'jamais deux jours de suite');
    vus[t] = (vus[t] || 0) + 1;
    if (t === 6) semaine.add(new Date(Date.UTC(2027, 0, j)).getUTCDay());
  }
  assert.deepStrictEqual(Object.values(vus), [52, 52, 52, 52, 52, 52, 52], 'autant de jours pour chacun');
  assert.strictEqual(semaine.size, 7, 'Sirocco passe par tous les jours de la semaine');
  // Il change à minuit, heure de Paris.
  assert.deepStrictEqual([circuit(new Date('2027-01-05T22:59:00Z')), circuit(new Date('2027-01-05T23:01:00Z'))], [5, 6]);
});

test('le décor : ce qui est posé existe sur la planche, et rien n\'y dort', () => {
  const noms = Object.keys(JSON.parse(lire('scripts/bkiwi-sirocco/planche.json')).objets);
  const inedits = Object.keys(require(path.join(ROOT, 'scripts/bkiwi-sirocco/objets.js')));
  const src = ['decor.js', 'generer.js', 'dunes.js'].map((f) => lire('scripts/bkiwi-sirocco/' + f)).join('\n');
  for (const n of inedits) assert.ok(noms.includes(n), n + ' est sur la planche');
  for (const n of noms) assert.ok(src.includes("'" + n + "'"), n + ' est posé quelque part');
  // L'atelier est tiré de graines : deux passages, la même image.
  const A = require(path.join(ROOT, 'scripts/bkiwi-sirocco/atelier.js')), O = require(path.join(ROOT, 'scripts/bkiwi-sirocco/objets.js'));
  const [un, deux] = [A.peindre(O.scarabee()), A.peindre(O.scarabee())];
  assert.deepStrictEqual([un.l, un.h], JSON.parse(lire('scripts/bkiwi-sirocco/planche.json')).objets.scarabee.slice(2));
  assert.ok(Buffer.from(un.im).equals(Buffer.from(deux.im)));
});
