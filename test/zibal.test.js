/*
 * ZIBAL (public/zibal/) et LES JEUX INVITÉS DU CHALLENGE (server.js :
 * JEUX_INVITES, roulement.js).
 *
 * Zibal est « Zibal 2 », la reproduction de Sykka7, logée dans le light. Ce
 * qu'on tient ici, contre le vrai serveur (en mémoire) et dans un vrai
 * Chromium :
 *
 *   · LES FICHIERS : game.js et assets.js sont bien ceux que produit
 *     scripts/zibal-integrer.js (personne ne les a édités à la main), et le
 *     dictionnaire anglais couvre toutes les clés du code ;
 *   · FERMÉ PAR DÉFAUT : tant que l'admin n'a pas ouvert le jeu, il n'existe
 *     pour personne — ni page, ni routes, ni onglet au Challenge, ni disque —
 *     sauf par le lien d'APERÇU de l'admin ;
 *   · LE DÉFI DU JOUR : le jeton, le temps borné par l'horloge du serveur, le
 *     plancher, le jeton rendu une seule fois, le tableau (le plus petit temps
 *     d'abord, « 12"100 · sans chute ») ;
 *   · LE ROULEMENT : un invité au repos n'a plus d'onglet, son défi ne classe
 *     plus, la page de Mini-Fever le dit ; l'admin choisit la semaine ;
 *   · LE DISQUE : listé pour le bureau du light seulement (`light=1`) ;
 *   · LE JEU, dans Chromium : le menu, le défi mené jusqu'au bout (les
 *     portails pris de force par la poignée de débogage que le jeu ne donne
 *     que sur un poste local), le temps classé ; l'invité, qui ne touche
 *     aucune route de session et reçoit le panneau d'inscription ; l'anglais.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const vm = require('node:vm');
const { spawn, spawnSync } = require('node:child_process');

const RACINE = path.join(__dirname, '..');
const CLE_ADMIN = 'cle-admin-de-test';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

function chromium() {
  for (const p of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(p).chromium; } catch { /* suivant */ }
  }
  return null;
}

// Deux serveurs : A, tel qu'il sort du dépôt (Zibal FERMÉ) ; B, Zibal ouvert
// d'office par l'environnement, pour le navigateur.
const serveurs = [];
let lien = null;
async function lancer(port, env) {
  let racine = RACINE;
  // (express refuse de servir depuis un chemin à segment caché — cf. modeInviteJeuxB.)
  if (RACINE.split(path.sep).some((s) => s.startsWith('.'))) {
    if (!lien) { lien = path.join(os.tmpdir(), 'fp-zibal-' + process.pid); try { fs.unlinkSync(lien); } catch { /* neuf */ } fs.symlinkSync(RACINE, lien); }
    racine = lien;
  }
  const donnees = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-zibal-donnees-'));
  const proc = spawn(process.execPath, ['--preserve-symlinks', '--preserve-symlinks-main', path.join(racine, 'server.js')], {
    cwd: racine,
    env: Object.assign({}, process.env, {
      PORT: String(port), DATABASE_URL: '', XMLSOCKET_PORT: String(port + 1), FRUTISCORE_PORT: String(port + 2),
      FRUTI_DATA_DIR: donnees, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000', ADMIN_KEY: CLE_ADMIN, JEU_OUVERT_ZIBAL: '',
    }, env || {}),
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  const base = `http://127.0.0.1:${port}`;
  const s = { proc, donnees, base, pret: false };
  serveurs.push(s);
  for (let i = 0; i < 240 && !s.pret; i++) {
    try { s.pret = (await fetch(base + '/api/jeux-invites')).ok; } catch { /* pas encore */ }
    if (!s.pret) await attendre(250);
  }
  return s;
}

let A = null, B = null, navigateur = null;
before(async () => {
  [A, B] = await Promise.all([lancer(4391), lancer(4395, { JEU_OUVERT_ZIBAL: '1' })]);
  const c = chromium();
  if (B.pret && c) { try { navigateur = await c.launch(); } catch { navigateur = null; } }
});
after(async () => {
  if (navigateur) await navigateur.close().catch(() => {});
  for (const s of serveurs) { s.proc.kill('SIGKILL'); fs.rmSync(s.donnees, { recursive: true, force: true }); }
  if (lien) { try { fs.unlinkSync(lien); } catch { /* déjà parti */ } }
});

const json = (r) => r.json();
const poster = (base, chemin, corps, entetes) => fetch(base + chemin, { method: 'POST',
  headers: Object.assign({ 'Content-Type': 'application/json' }, entetes || {}), body: JSON.stringify(corps) }).then(json);
const admin = (base, corps) => (corps
  ? poster(base, '/api/admin/jeux-invites', corps, { 'x-admin-key': CLE_ADMIN })
  : fetch(base + '/api/admin/jeux-invites', { headers: { 'x-admin-key': CLE_ADMIN } }).then(json));
async function inscrire(base, pseudo) {
  const corps = { username: pseudo, password: 'secret123' };
  await poster(base, '/api/auth/register', corps);
  const j = await poster(base, '/api/auth/login', corps);
  assert.ok(j.sid, 'session ouverte pour ' + pseudo);
  return j.sid;
}
const ongletZibal = async (base, sid) => (await fetch(base + '/api/light/challenge?sid=' + (sid || '')).then(json));
const disques = (base, sid, light) => fetch(`${base}/ff/ls?uid=disccollector${light ? '&light=1' : ''}&sid=${sid}`).then((r) => r.text());

/* ── Les fichiers ─────────────────────────────────────────────────────────── */

test('game.js et assets.js sont ceux de scripts/zibal-integrer.js ; le disque a sa jaquette', () => {
  const r = spawnSync(process.execPath, [path.join(RACINE, 'scripts/zibal-integrer.js'), '--verifier'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, 'public/zibal/ n’est plus à jour avec sources/zibal-itch/ :\n' + r.stdout + r.stderr);
  // Les fichiers de l'auteur sont gardés tels quels, à côté.
  for (const f of ['game.js', 'assets.js', 'index.html']) assert.ok(fs.existsSync(path.join(RACINE, 'sources/zibal-itch/jeu', f)), f);
  const jaquette = fs.readFileSync(path.join(RACINE, 'public/frutiz/sprites/disc_jaquette_zibal.svg'), 'utf8');
  assert.match(jaquette, /viewBox="-30\.5 -30\.5 61 61"/, 'le gabarit des jaquettes du bureau');
  for (const f of ['medal_gold_zibal.png', 'medal_silver_zibal.png', 'medal_bronze_zibal.png', 'voyant_zibal.png']) {
    assert.ok(fs.existsSync(path.join(RACINE, 'public/fb', f)), f + ' (tiré des SWF d’époque)');
  }
});

test('le dictionnaire anglais couvre toutes les clés du jeu et de sa page', () => {
  const dico = {};
  vm.runInNewContext(fs.readFileSync(path.join(RACINE, 'public/zibal/lang/en.js'), 'utf8'), { FPI18n: { ajouter: (l, d) => Object.assign(dico, d) } });
  const code = fs.readFileSync(path.join(RACINE, 'public/zibal/index.html'), 'utf8') + fs.readFileSync(path.join(RACINE, 'public/zibal/game.js'), 'utf8');
  const cles = [...new Set([...code.matchAll(/'(zibal\.[a-zA-Z0-9_.]+)'/g)].map((m) => m[1]))].filter((c) => !c.endsWith('.'));
  assert.ok(cles.length > 50, 'les clés se lisent dans le code');
  assert.deepStrictEqual(cles.filter((c) => !(c in dico)), [], 'clés sans anglais');
  // Les noms des papillons passent par une clé composée (zibal.papillon.<type>).
  for (const t of ['heal', 'shield', 'door', 'star', 'magnet', 'stamina']) assert.ok(dico['zibal.papillon.' + t], t);
  // La page du jeu ne garde aucun outil de l'auteur ouvert à tous, et crédite l'auteur.
  const page = fs.readFileSync(path.join(RACINE, 'public/zibal/index.html'), 'utf8');
  assert.match(page, /Sykka7/);
  const jeu = fs.readFileSync(path.join(RACINE, 'public/zibal/game.js'), 'utf8');
  assert.match(jeu, /if \(HOTE\.local \|\| !window\.ZIBAL_HOTE\) window\.ZIBAL = /, 'la poignée de débogage : poste local seulement');
});

/* ── Fermé par défaut, l'aperçu, l'ouverture ──────────────────────────────── */

test('fermé : ni page, ni routes, ni onglet, ni disque — sauf par le lien d’aperçu ; puis l’admin ouvre', async (t) => {
  if (!A.pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire(A.base, 'grotton');
  assert.strictEqual((await fetch(A.base + '/zibal/')).status, 404, 'la page');
  assert.strictEqual((await fetch(A.base + '/zibal/game.js')).status, 404, 'ses fichiers');
  assert.strictEqual((await fetch(A.base + '/api/zibal/defi')).status, 404, 'ses routes');
  assert.strictEqual((await poster(A.base, '/api/zibal/partie', { sid })).error, 'ferme');
  assert.deepStrictEqual((await fetch(A.base + '/api/jeux-invites').then(json)).ouverts, ['minifever']);
  let c = await ongletZibal(A.base, sid);
  assert.ok(c.games.some((g) => g.game === 'minifever'), 'Mini-Fever, seul invité ouvert, est au Challenge');
  assert.ok(!c.games.some((g) => g.game === 'zibal'), 'pas d’onglet Zibal');
  assert.doesNotMatch(await disques(A.base, sid, true), /ziballight/, 'pas de disque');
  assert.strictEqual((await fetch(A.base + '/api/admin/jeux-invites')).status, 403, 'l’admin seul');

  // L'aperçu : la clé pose un témoin, et ce navigateur-là voit le jeu.
  let etat = await admin(A.base);
  const z = etat.jeux.find((j) => j.jeu === 'zibal');
  assert.ok(z && z.aOuvrir && !z.ouvert && /^\/zibal\/\?apercu=[0-9a-f]+$/.test(z.apercu), 'fermé, avec son lien d’aperçu');
  assert.strictEqual(etat.semaine.tourne, false, 'un seul invité ouvert : pas de roulement');
  const r = await fetch(A.base + z.apercu);
  assert.strictEqual(r.status, 200, 'la page, par le lien');
  const temoin = String(r.headers.get('set-cookie') || '').split(';')[0];
  assert.match(temoin, /^fp_apercu=[0-9a-f]+$/);
  const avec = { headers: { Cookie: temoin } };
  assert.strictEqual((await fetch(A.base + '/zibal/game.js', avec)).status, 200);
  const d = await fetch(A.base + '/api/zibal/defi?sid=' + sid, avec).then(json);
  assert.ok(d.ok && d.graine > 0 && d.grottes === 3, 'le défi du jour');
  assert.strictEqual(d.classe, false, 'en aperçu, rien ne se classe');
  assert.ok((await fetch(A.base + '/api/jeux-invites', avec).then(json)).ouverts.includes('zibal'));
  assert.match(await fetch(`${A.base}/ff/ls?uid=disccollector&light=1&sid=${sid}`, avec).then((x) => x.text()), /ziballight/);
  assert.strictEqual((await fetch(A.base + '/zibal/', { headers: { Cookie: 'fp_apercu=0000000000' } })).status, 404, 'une fausse clé n’ouvre rien');

  // L'ouverture : Zibal arrive EN PLUS cette semaine (il aura son tour lundi).
  etat = await admin(A.base, { ouvrir: 'zibal' });
  assert.ok(etat.ok && etat.jeux.find((j) => j.jeu === 'zibal').ouvert);
  assert.strictEqual(etat.semaine.tourne, true, 'deux invités pour une place : le roulement commence');
  assert.deepStrictEqual(etat.semaine.actifs.slice().sort(), ['minifever_arcade', 'zibal_classic'], 'la semaine de l’arrivée, les deux jouent');
  assert.strictEqual((await fetch(A.base + '/zibal/')).status, 200);
  c = await ongletZibal(A.base, sid);
  const onglet = c.games.find((g) => g.game === 'zibal');
  assert.ok(onglet && onglet.id === 'zibal_classic' && onglet.lowerIsBetter === true && onglet.section === 'C');
  assert.deepStrictEqual(c.invites.repos, []);
  // Le disque : pour le bureau du light, pas pour celui d'époque.
  assert.match(await disques(A.base, sid, true), /u="ziballight"[^>]*>3\nzibal</);
  assert.doesNotMatch(await disques(A.base, sid, false), /ziballight/, 'le bureau Flash ne le liste pas');
});

/* ── Le défi du jour : ce que le serveur accepte ──────────────────────────── */

test('le défi : pas de temps sans jeton, ni plus long que la partie, ni rendu deux fois, ni par un autre', async (t) => {
  if (!B.pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire(B.base, 'chrono');
  const d = await fetch(B.base + '/api/zibal/defi?sid=' + sid).then(json);
  assert.ok(d.ok && d.classe === true && d.record === null);
  assert.strictEqual((await fetch(B.base + '/api/zibal/defi').then(json)).classe, false, 'sans session, rien ne classe');
  assert.strictEqual((await poster(B.base, '/api/zibal/partie', {})).error, 'session');
  assert.strictEqual((await poster(B.base, '/api/zibal/score', { sid, temps: 60000, morts: 0 })).error, 'jeton', 'pas de temps sans jeton');

  const p = await poster(B.base, '/api/zibal/partie', { sid });
  assert.ok(p.ok && p.jeton && p.defi.graine === d.graine);
  // Aussitôt rendu : le temps déclaré dépasse ce qui s'est écoulé depuis le jeton.
  assert.strictEqual((await poster(B.base, '/api/zibal/score', { sid, jeton: p.jeton, temps: 60000, morts: 0 })).error, 'temps');
  // Un jeton rendu, même refusé, ne ressert pas ; celui d'un autre non plus.
  assert.strictEqual((await poster(B.base, '/api/zibal/score', { sid, jeton: p.jeton, temps: 60000, morts: 0 })).error, 'jeton_deja_rendu');
  const autre = await inscrire(B.base, 'emprunteur');
  const q = await poster(B.base, '/api/zibal/partie', { sid });
  assert.strictEqual((await poster(B.base, '/api/zibal/score', { sid: autre, jeton: q.jeton, temps: 60000, morts: 0 })).error, 'jeton');
});

test('le défi : un temps plausible se classe, le même jeton ne se rend pas deux fois', async (t) => {
  if (!B.pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire(B.base, 'sprinteuse');
  // Trop court pour trois grottes : refusé (et le jeton est consommé).
  let p = await poster(B.base, '/api/zibal/partie', { sid });
  assert.strictEqual((await poster(B.base, '/api/zibal/score', { sid, jeton: p.jeton, temps: 3000, morts: 0 })).error, 'temps', 'sous le plancher');
  // Plus long que le temps écoulé depuis le départ : refusé.
  p = await poster(B.base, '/api/zibal/partie', { sid });
  assert.strictEqual((await poster(B.base, '/api/zibal/score', { sid, jeton: p.jeton, temps: 90000, morts: 0 })).error, 'temps', 'plus long que la partie');
  // Une partie « jouée » : treize secondes d'horloge, 12,1 s déclarées.
  p = await poster(B.base, '/api/zibal/partie', { sid });
  await attendre(12600);
  const r = await poster(B.base, '/api/zibal/score', { sid, jeton: p.jeton, temps: 12100, morts: 0, grottes: [4000, 8000, 12100] });
  assert.deepStrictEqual({ ok: r.ok, classe: r.classe, record: r.record, rang: r.rang }, { ok: true, classe: true, record: 12100, rang: 1 });
  assert.strictEqual((await poster(B.base, '/api/zibal/score', { sid, jeton: p.jeton, temps: 12050, morts: 0 })).error, 'jeton_deja_rendu');
  assert.strictEqual((await fetch(B.base + '/api/zibal/defi?sid=' + sid).then(json)).record, 12100);
  // Les portes génériques n'écrivent pas dans ce tableau.
  await fetch(`${B.base}/api/saveScore?sid=${sid}&game=zibal&score=1&rankingId=zibal_classic`).catch(() => null);
  const c = await ongletZibal(B.base, sid);
  const z = c.games.find((g) => g.game === 'zibal');
  assert.strictEqual(z.count, 1);
  assert.deepStrictEqual({ pos: z.scores[0].pos, score: z.scores[0].score, label: z.scores[0].label, moi: z.scores[0].isMe },
    { pos: 1, score: 12100, label: '12"100 · sans chute', moi: true });
  const en = await fetch(B.base + '/api/light/challenge?lang=en&sid=' + sid, { headers: { 'Accept-Language': 'en' } }).then(json);
  assert.match(en.games.find((g) => g.game === 'zibal').scores[0].label, /^12"100 · (no falls|sans chute)$/);
});

/* ── Le roulement ─────────────────────────────────────────────────────────── */

test('un invité au repos : plus d’onglet, plus de classement, et sa page le dit ; l’admin choisit la semaine', async (t) => {
  if (!B.pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire(B.base, 'relayeur');
  let etat = await admin(B.base);
  assert.strictEqual(etat.semaine.tourne, true);
  // L'admin met Mini-Fever seul cette semaine : Zibal se repose.
  etat = await admin(B.base, { forcer: ['minifever_arcade'] });
  assert.deepStrictEqual(etat.semaine.actifs, ['minifever_arcade']);
  assert.strictEqual(etat.semaine.force, true);
  const z = etat.jeux.find((j) => j.jeu === 'zibal');
  assert.ok(!z.enChallenge && /^\d{4}-\d{2}-\d{2}$/.test(z.retour), 'au repos, avec son lundi de retour');
  assert.strictEqual(new Date(z.retour + 'T12:00:00Z').getUTCDay(), 1, 'un lundi');
  let d = await fetch(B.base + '/api/zibal/defi?sid=' + sid).then(json);
  assert.deepStrictEqual({ classe: d.classe, retour: d.retour }, { classe: false, retour: z.retour });
  assert.strictEqual((await poster(B.base, '/api/zibal/partie', { sid })).error, 'repos');
  let c = await ongletZibal(B.base, sid);
  assert.ok(!c.games.some((g) => g.game === 'zibal'), 'pas d’onglet pour l’invité au repos');
  assert.deepStrictEqual(c.invites.repos.map((x) => [x.jeu, x.retour]), [['zibal', z.retour]]);
  assert.strictEqual((await fetch(B.base + '/api/minifever/bareme').then(json)).repos, undefined);
  // L'inverse : Zibal seul, Mini-Fever se repose — sa page l'apprend par son barème.
  etat = await admin(B.base, { forcer: ['zibal_classic'] });
  const b = await fetch(B.base + '/api/minifever/bareme').then(json);
  assert.ok(b.repos === true && /^\d{4}-\d{2}-\d{2}$/.test(b.retour));
  c = await ongletZibal(B.base, sid);
  assert.ok(c.games.some((g) => g.game === 'zibal') && !c.games.some((g) => g.game === 'minifever'));
  d = await fetch(B.base + '/api/zibal/defi?sid=' + sid).then(json);
  assert.strictEqual(d.classe, true);
  // La main rendue au roulement : la semaine d'installation, les deux jouent.
  etat = await admin(B.base, { forcer: [] });
  assert.strictEqual(etat.semaine.force, false);
  assert.deepStrictEqual(etat.semaine.actifs.slice().sort(), ['minifever_arcade', 'zibal_classic']);
  // Deux places par semaine pour deux invités : plus de roulement du tout.
  etat = await admin(B.base, { parSemaine: 2 });
  assert.strictEqual(etat.semaine.tourne, false);
  etat = await admin(B.base, { parSemaine: 1 });
  assert.strictEqual((await admin(B.base, { ouvrir: 'minifever' })).error, 'jeu', 'Mini-Fever n’a pas d’interrupteur : il est ouvert');
});

/* ── Le jeu, dans Chromium ────────────────────────────────────────────────── */

async function ouvrir(chemin, locale) {
  const contexte = await navigateur.newContext({ viewport: { width: 820, height: 700 }, locale: locale || 'fr-FR' });
  const page = await contexte.newPage();
  const requetes = [], erreurs = [];
  page.on('request', (r) => requetes.push(r.url().replace(B.base, '')));
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto(B.base + chemin);
  await page.waitForSelector('#ui .card button.defi:not([disabled])', { timeout: 30000 });
  return { page, contexte, requetes, erreurs };
}
// Les grottes du défi, finies de force : le portail ouvert, Zibal dedans.
async function finirLesGrottes(page, pause) {
  for (let k = 0; k < 3; k++) {
    await page.waitForFunction((n) => { const G = window.ZIBAL && window.ZIBAL.G; return G && G.mode === 'play' && G.run && G.run.n === n && G.zibal && !G.zibal.dead && !G.zibal.win; }, k, { timeout: 30000 });
    await attendre(pause);
    await page.evaluate(() => { const G = window.ZIBAL.G; G.door.open = true; G.door.frame = 17; G.zibal.x = G.level.door.x; G.zibal.y = G.level.door.y; G.zibal.vx = 0; G.zibal.vy = 0; });
  }
  await page.waitForSelector('#ui .temps', { timeout: 30000 });
}

test('un membre joue le défi du jour jusqu’au bout : chutes comptées, temps classé', async (t) => {
  if (!B.pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  const sid = await inscrire(B.base, 'zibalou');
  const { page, contexte, requetes, erreurs } = await ouvrir('/zibal/?sid=' + sid);
  const menu = (await page.textContent('#ui .card')).replace(/\s+/g, ' ');
  for (const mot of ['Challenge du jour', 'Jouer', 'Eau qui monte', 'Grands espaces', 'Sykka7']) assert.ok(menu.includes(mot), mot + ' au menu');
  assert.match(await page.textContent('#defi-sous'), /les 3 grottes du jour/);
  assert.ok(!page.url().includes('sid='), 'le sid ne reste pas dans l’adresse');
  await page.click('button.defi');
  await page.waitForFunction(() => window.ZIBAL && window.ZIBAL.G.mode === 'play' && window.ZIBAL.G.zibal, null, { timeout: 30000 });
  const run = await page.evaluate(() => window.ZIBAL.G.run);
  assert.ok(run.defi === true && run.kind === 'gen' && run.n === 0 && run.grottes === 3);
  assert.strictEqual(run.seed, (await fetch(B.base + '/api/zibal/defi').then(json)).graine, 'la graine est celle du serveur');
  assert.ok(await page.evaluate(() => window.__zibal.essai.jeton.length > 20), 'le jeton de partie est là');
  // Le défi se joue sans les outils d'essai de l'auteur.
  assert.deepStrictEqual(await page.evaluate(() => [window.ZIBAL.G.god, window.ZIBAL.G.freeCam]), [false, false]);
  // Une chute : la grotte recommence, le compteur monte, le chrono ne revient pas à zéro.
  await attendre(600);
  const avant = await page.evaluate(() => window.ZIBAL.G.run.timeMs);
  await page.evaluate(() => window.ZIBAL.hurt(1000, 0));
  await page.waitForFunction(() => window.__zibal.essai.morts === 1, null, { timeout: 10000 });
  await page.waitForFunction(() => { const G = window.ZIBAL.G; return G.mode === 'play' && G.zibal && !G.zibal.dead && G.run.n === 0; }, null, { timeout: 20000 });
  assert.ok(await page.evaluate(() => window.ZIBAL.G.run.timeMs) > avant, 'le chrono a continué');
  // Le menu en plein défi : le chrono tourne, on reprend.
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-a="reprendre"]');
  assert.match(await page.textContent('#ui .card'), /Le chrono tourne toujours/);
  await page.click('[data-a="reprendre"]');
  await finirLesGrottes(page, 4200);
  await page.waitForFunction(() => /classement du jour/.test(document.getElementById('suite').textContent), null, { timeout: 20000 });
  const fin = (await page.textContent('#ui .card')).replace(/\s+/g, ' ');
  assert.match(fin, /Bravo ! Les 3 grottes du jour en \d\d:\d\d:\d\d\d/);
  assert.match(fin, /1 chute en route/);
  const z = (await ongletZibal(B.base, sid)).games.find((g) => g.game === 'zibal');
  assert.ok(z.me && z.me.score >= 12000 && / · 1 chute$/.test(z.me.label), 'au tableau : ' + JSON.stringify(z.me));
  assert.ok(requetes.some((u) => u.startsWith('/api/zibal/partie')) && requetes.some((u) => u.startsWith('/api/zibal/score')));
  assert.deepStrictEqual(erreurs, []);
  await contexte.close();
});

test('un invité joue le défi sans toucher une route de session, et reçoit le panneau ; la page parle anglais', async (t) => {
  if (!B.pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  // En anglais (le navigateur du visiteur le demande).
  const { page, contexte, requetes, erreurs } = await ouvrir('/zibal/?invite=1', 'en-US');
  const menu = (await page.textContent('#ui .card')).replace(/\s+/g, ' ');
  for (const mot of ['Daily Challenge', 'Rising water', 'Open skies', 'a remake by Sykka7']) assert.ok(menu.includes(mot), mot + ' au menu');
  await page.evaluate(() => { window.__panneaux = []; const f = window.FPInvite.finDePartie; window.FPInvite.finDePartie = function (o) { window.__panneaux.push({ score: o.score, libelle: o.libelle, libelleEn: o.libelleEn, rejouer: typeof o.surRejouer }); return f.apply(this, arguments); }; });
  await page.click('button.defi');
  await page.waitForFunction(() => window.ZIBAL && window.ZIBAL.G.mode === 'play' && window.ZIBAL.G.zibal, null, { timeout: 30000 });
  assert.match(await page.evaluate(() => window.ZIBAL.G.run.defi && document.title), /Zibal/);
  await finirLesGrottes(page, 300);
  await page.waitForFunction(() => window.__panneaux.length === 1, null, { timeout: 10000 });
  const p = await page.evaluate(() => window.__panneaux[0]);
  assert.match(p.score, /^\d\d:\d\d:\d\d\d$/);
  assert.deepStrictEqual([p.libelle, p.libelleEn, p.rejouer], ['Ton temps', 'Your time', 'function']);
  assert.match(await page.textContent('#ui .card'), /Well done! Today’s 3 caves in/);
  const api = requetes.filter((u) => u.startsWith('/api/') || u.startsWith('/ff/'));
  assert.ok(api.length > 0 && api.every((u) => u.startsWith('/api/zibal/defi')), 'un invité ne lit que le défi : ' + api.join(' '));
  assert.ok(requetes.every((u) => !/[?&]sid=/.test(u)), 'aucun sid');
  assert.deepStrictEqual(erreurs, []);
  await contexte.close();
});

/* ── L'accueil du téléphone ───────────────────────────────────────────────── */

test('ouvert, Zibal a sa vignette sur l’accueil mobile et s’y essaie en invité', async (t) => {
  if (!B.pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  const ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-FR' });
  const p = await ctx.newPage();
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  await p.goto(B.base + '/?lang=fr', { waitUntil: 'networkidle' });
  // (Fermé, la grille garde ses onze jeux : test/accueilMobile.test.js.)
  const noms = await p.$$eval('#m-grille .m-jeu .m-jeu-nom', (l) => l.map((x) => x.textContent));
  assert.strictEqual(noms.length, 12, 'douze jeux : ' + noms.join(', '));
  const i = noms.indexOf('Zibal');
  assert.ok(i > 0 && i === noms.length - 3, 'Zibal, juste avant les deux jeux à plusieurs : ' + noms.join(', '));
  const carte = p.locator('#m-grille .m-jeu').nth(i);
  assert.match(await carte.locator('img').getAttribute('src'), /\/images\/m\/zibal\.webp$/);
  assert.ok(await carte.locator('img').evaluate((img) => img.complete && img.naturalWidth === 300), 'la vignette se charge');
  assert.strictEqual(await carte.getAttribute('data-familles'), 'action');
  // Arrivée après les autres (le serveur a répondu entre-temps), elle PARAÎT comme elles.
  await carte.scrollIntoViewIfNeeded();
  await p.evaluate(() => window.scrollBy(0, 160));
  await p.waitForFunction((k) => getComputedStyle(document.querySelectorAll('#m-grille .m-jeu')[k]).opacity === '1', i, { timeout: 5000 });
  await carte.click();
  await p.waitForFunction(() => /\/zibal\/\?invite=1$/.test(document.querySelector('#jeu-invite iframe').src), null, { timeout: 10000 });
  const cadre = p.frames().find((f) => /\/zibal\//.test(f.url()));
  await cadre.waitForSelector('#ui .card button.defi:not([disabled])', { timeout: 30000 });
  assert.match(await cadre.textContent('#defi-sous'), /les 3 grottes du jour, au chrono/);
  assert.deepStrictEqual(erreurs, []);
  await ctx.close();
});
