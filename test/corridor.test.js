/*
 * MINICORRIDOR (public/corridor/) — le remake de Sykka, logé dans le light.
 *
 * Ce qu'on tient ici, contre le vrai serveur (en mémoire) et dans un vrai
 * Chromium :
 *
 *   · LES FICHIERS : corridor.js et assets.js sont bien ceux que produit
 *     scripts/minicorridor-integrer.js à partir des fichiers de l'auteur
 *     (personne ne les a édités à la main) ; les dessins d'époque sont là
 *     (médailles, voyant), la jaquette aussi ; le dictionnaire anglais couvre
 *     toute la page et tous les textes du jeu — avec les seules lettres que
 *     la police du SWF sait écrire ;
 *   · LE CLASSEMENT : pas de score sans jeton, ni au-delà de ce que le tunnel
 *     permet, ni plus vite que la pleine vitesse, ni rendu deux fois ; le plus
 *     grand d'abord ; la fiche, la trace de l'admin ;
 *   · LES MÉDAILLES à la clôture du jour, comme tout jeu du Challenge ;
 *   · JEU INVITÉ : au repos, il n'a plus d'onglet et ne classe plus ; fermé
 *     par l'admin, il n'existe plus ;
 *   · LE JEU, dans Chromium, AU CLAVIER — sans rien forcer : « Jouer ! »,
 *     Espace pour accélérer, Entrée pour valider ; le panneau écrit la place,
 *     la ligne sous le jeu dit ce que le serveur en a fait ; la partie perdue ;
 *     le visiteur sans compte (aucune route de session, puis le panneau
 *     d'inscription) ; l'anglais ;
 *   · LE FORMAT : 400 × 232 comme le SWF sur un écran plus large que haut ;
 *     CARRÉ sur un téléphone tenu debout — toute la largeur, l'aire de jeu
 *     étirée, les boutons et le doigt là où on les voit ;
 *   · DANS LE LIGHT : son disque (du light seulement), son cadre, sa vignette
 *     sur l'accueil du téléphone.
 *
 * QUI EST EN CHALLENGE dépend du jour où tourne le test (le roulement des
 * invités) : chaque test pose la semaine dont il a besoin par la route de
 * l'admin (`forcer`).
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
const PORT = 4401;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE_ADMIN = 'cle-admin-de-test';
const MF = 'minifever_arcade', MC = 'corridor_classic';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

function chromium() {
  for (const p of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(p).chromium; } catch { /* suivant */ }
  }
  return null;
}

let proc = null, donnees = null, lien = null, pret = false, navigateur = null;
before(async () => {
  let racine = RACINE;
  // (express refuse de servir depuis un chemin à segment caché — cf. modeInviteJeuxB.)
  if (RACINE.split(path.sep).some((s) => s.startsWith('.'))) {
    lien = path.join(os.tmpdir(), 'fp-corridor-' + process.pid);
    try { fs.unlinkSync(lien); } catch { /* neuf */ }
    fs.symlinkSync(RACINE, lien);
    racine = lien;
  }
  donnees = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-corridor-donnees-'));
  proc = spawn(process.execPath, ['--preserve-symlinks', '--preserve-symlinks-main', path.join(racine, 'server.js')], {
    cwd: racine,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', XMLSOCKET_PORT: String(PORT + 1), FRUTISCORE_PORT: String(PORT + 2),
      FRUTI_DATA_DIR: donnees, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000', ADMIN_KEY: CLE_ADMIN,
    }),
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  for (let i = 0; i < 240 && !pret; i++) {
    try { pret = (await fetch(BASE + '/api/jeux-invites')).ok; } catch { /* pas encore */ }
    if (!pret) await attendre(250);
  }
  const c = chromium();
  if (pret && c) { try { navigateur = await c.launch(); } catch { navigateur = null; } }
});
after(async () => {
  if (navigateur) await navigateur.close().catch(() => {});
  if (proc) proc.kill('SIGKILL');
  if (donnees) fs.rmSync(donnees, { recursive: true, force: true });
  if (lien) { try { fs.unlinkSync(lien); } catch { /* déjà parti */ } }
});

const json = (r) => r.json();
const poster = (chemin, corps, entetes) => fetch(BASE + chemin, { method: 'POST',
  headers: Object.assign({ 'Content-Type': 'application/json' }, entetes || {}), body: JSON.stringify(corps) }).then(json);
const admin = (corps) => (corps
  ? poster('/api/admin/jeux-invites', corps, { 'x-admin-key': CLE_ADMIN })
  : fetch(BASE + '/api/admin/jeux-invites', { headers: { 'x-admin-key': CLE_ADMIN } }).then(json));
// La semaine qu'il faut au test : ces invités-là en Challenge, les autres au repos.
const imposer = (...actifs) => admin({ forcer: actifs });
async function inscrire(pseudo) {
  const corps = { username: pseudo, password: 'secret123' };
  await poster('/api/auth/register', corps);
  const j = await poster('/api/auth/login', corps);
  assert.ok(j.sid, 'session ouverte pour ' + pseudo);
  return j.sid;
}
const challenge = (sid, entetes) => fetch(BASE + '/api/light/challenge?sid=' + (sid || ''), { headers: entetes || {} }).then(json);
const disques = (sid, light) => fetch(`${BASE}/ff/ls?uid=disccollector${light ? '&light=1' : ''}&sid=${sid}`).then((r) => r.text());
const lire = (f) => fs.readFileSync(path.join(RACINE, f), 'utf8');

/* ── Les fichiers ─────────────────────────────────────────────────────────── */

test('corridor.js et assets.js sont ceux de scripts/minicorridor-integrer.js ; médailles, voyant et jaquette sont là', () => {
  const r = spawnSync(process.execPath, [path.join(RACINE, 'scripts/minicorridor-integrer.js'), '--verifier'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, 'public/corridor/ n’est plus à jour avec sources/minicorridor/ :\n' + r.stdout + r.stderr);
  // Les fichiers de l'auteur sont gardés tels quels, à côté — avec d'où ils viennent.
  for (const f of ['README.md', 'index.html', 'Corridor.svg', 'src/corridor.js', 'src/assets.js', 'NOTES.md']) {
    assert.ok(fs.existsSync(path.join(RACINE, 'sources/minicorridor', f)), f);
  }
  assert.match(lire('sources/minicorridor/NOTES.md'), /github\.com\/Sykka\/MiniCorridor/);
  // assets.js est servi tel quel ; corridor.js ne diffère que par des retouches marquées.
  assert.strictEqual(lire('public/corridor/assets.js'), lire('sources/minicorridor/src/assets.js'));
  const jeu = lire('public/corridor/corridor.js');
  assert.match(jeu, /if\(HOTE\.local\)window\.MiniCorridor\.etat=/, 'la poignée de test : poste local seulement');
  // Les dessins que Frutiparc 2 gardait pour ce jeu, tirés de ses SWF.
  for (const f of ['medal_gold_corridor.png', 'medal_silver_corridor.png', 'medal_bronze_corridor.png', 'voyant_corridor.png']) {
    assert.ok(fs.statSync(path.join(RACINE, 'public/fb', f)).size > 800, f + ' (tiré des SWF d’époque)');
  }
  // La jaquette (le dessin de l'auteur du remake) au gabarit des autres, et la vignette d'accueil.
  assert.match(lire('public/frutiz/sprites/disc_jaquette_corridor.svg'), /viewBox="-30\.5 -30\.5 61 61"/);
  assert.ok(fs.statSync(path.join(RACINE, 'public/images/m/corridor.webp')).size > 2000);
  // La page crédite l'auteur.
  assert.match(lire('public/corridor/index.html'), /Sykka/);
});

test('le dictionnaire anglais couvre la page et tous les textes du jeu, avec les lettres que sa police sait écrire', () => {
  const dico = {};
  vm.runInNewContext(lire('public/corridor/lang/en.js'), { FPI18n: { ajouter: (l, d) => Object.assign(dico, d) } });
  // La page.
  const page = lire('public/corridor/index.html');
  const cles = [...new Set([...page.matchAll(/'(corridor\.[a-zA-Z0-9_.]+)'/g)].map((m) => m[1]))];
  assert.ok(cles.length > 15, 'les clés se lisent dans la page');
  assert.deepStrictEqual(cles.filter((c) => !(c in dico)), [], 'clés de la page sans anglais');
  const marquees = [...page.matchAll(/data-i18n="(corridor\.[a-zA-Z0-9_.]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(marquees, ['corridor.aide.clavier', 'corridor.aide.doigt'], 'la ligne d’aide (data-i18n) : les touches, puis le doigt');
  assert.deepStrictEqual(marquees.filter((c) => !dico[c]), [], 'la ligne d’aide a son anglais');
  // Le jeu : chaque champ en Verdana qui porte un texte, chaque tracé — sauf le titre, un nom propre.
  const fenetre = {};
  vm.runInNewContext(lire('public/corridor/assets.js'), { window: fenetre });
  const A = fenetre.CORRIDOR_ASSETS;
  for (const [id, e] of Object.entries(A.edits)) {
    if (e.f === 7 || !/<P/.test(e.t)) continue;                  // un champ que le jeu remplit lui-même (score, rang)
    assert.ok(dico['corridor.champ.' + id], 'le champ ' + id + ' : ' + e.t.replace(/<[^>]+>/g, ''));
  }
  const lettres = new Set(A.font.c.map((c) => String.fromCharCode(c)));
  const dit = (t) => t.recs.map((r) => r[4].map((g) => String.fromCharCode(A.font.c[g[0]])).join('')).join(' ');
  for (const [id, t] of Object.entries(A.texts)) {
    if (dit(t) === 'Mini Corridor') { assert.strictEqual(dico['corridor.texte.' + id], undefined); continue; }
    const tr = dico['corridor.texte.' + id];
    assert.ok(tr, 'le tracé ' + id + ' : ' + dit(t));
    assert.deepStrictEqual([...tr].filter((ch) => !lettres.has(ch)), [], `« ${tr} » s’écrit avec la police du SWF`);
  }
  assert.deepStrictEqual([...dico['corridor.sansRang']].filter((ch) => !lettres.has(ch)), [], 'ce que le panneau écrit à la place d’un rang');
  for (const ch of 'aucune') assert.ok(lettres.has(ch), 'et son français aussi');
  // Les rangs anglais : 1st, 2nd, 3rd, 4th — tous dans la police.
  for (const ch of '0123456789stndrh') assert.ok(lettres.has(ch), ch);
});

/* ── Le classement du jour ────────────────────────────────────────────────── */

test('le classement : jeton, bornes du jeu, pleine vitesse, une seule remise ; puis les médailles à la clôture du jour', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const [sid, sid2] = [await inscrire('pilote'), await inscrire('copilote')];
  await imposer(MC);
  let e = await fetch(BASE + '/api/corridor/etat?sid=' + sid).then(json);
  assert.deepStrictEqual({ ok: e.ok, classe: e.classe, retour: e.retour, record: e.record }, { ok: true, classe: true, retour: null, record: null });
  assert.strictEqual((await fetch(BASE + '/api/corridor/etat').then(json)).classe, false, 'sans session, rien ne classe');
  assert.strictEqual((await poster('/api/corridor/partie', {})).error, 'session');
  assert.strictEqual((await poster('/api/corridor/score', { sid, score: 150 })).error, 'jeton', 'pas de score sans jeton');

  // Au-delà de ce que le tunnel permet ; plus vite que la pleine vitesse.
  let p = await poster('/api/corridor/partie', { sid });
  assert.ok(p.ok && p.jeton && p.etat.classe === true);
  assert.strictEqual((await poster('/api/corridor/score', { sid, jeton: p.jeton, score: 25000 })).error, 'score', 'hors des bornes du jeu');
  p = await poster('/api/corridor/partie', { sid });
  assert.strictEqual((await poster('/api/corridor/score', { sid, jeton: p.jeton, score: 600 })).error, 'score', '600 points en une seconde');
  // Un jeton rendu, même refusé, ne ressert pas ; celui d'un autre non plus ; ni zéro.
  assert.strictEqual((await poster('/api/corridor/score', { sid, jeton: p.jeton, score: 50 })).error, 'jeton_deja_rendu');
  p = await poster('/api/corridor/partie', { sid });
  assert.strictEqual((await poster('/api/corridor/score', { sid: sid2, jeton: p.jeton, score: 50 })).error, 'jeton');
  assert.strictEqual((await poster('/api/corridor/score', { sid, jeton: p.jeton, score: 0 })).error, 'score', 'une partie perdue ne classe rien');

  // Deux parties plausibles : trois secondes d'horloge, 150 points au plus (48 par seconde, cent de marge).
  const [p1, p2] = [await poster('/api/corridor/partie', { sid }), await poster('/api/corridor/partie', { sid: sid2 })];
  await attendre(3200);
  let r = await poster('/api/corridor/score', { sid, jeton: p1.jeton, score: 150, chocs: 1, duree: 2900 });
  assert.deepStrictEqual(r, { ok: true, score: 150, classe: true, record: 150, rang: 1 });
  r = await poster('/api/corridor/score', { sid: sid2, jeton: p2.jeton, score: 120, chocs: 0, duree: 2800 });
  assert.deepStrictEqual(r, { ok: true, score: 120, classe: true, record: 120, rang: 2 }, 'le plus grand d’abord');
  assert.strictEqual((await fetch(BASE + '/api/corridor/etat?sid=' + sid).then(json)).record, 150);
  // La place qu'un visiteur AURAIT (rien de personnel, rien d'écrit).
  assert.deepStrictEqual(await Promise.all([200, 130, 10, 0, 99999].map((s) => fetch(BASE + '/api/corridor/rang?score=' + s).then(json).then((x) => x.rang))), [1, 2, 3, 0, 0]);
  // Les portes génériques n'écrivent pas dans ce tableau.
  await fetch(`${BASE}/api/saveScore?sid=${sid}&game=corridor&score=99999&rankingId=corridor_classic`).catch(() => null);
  let c = await challenge(sid);
  let z = c.games.find((g) => g.game === 'corridor');
  assert.deepStrictEqual({ id: z.id, name: z.name, section: z.section, bas: z.lowerIsBetter, count: z.count }, { id: MC, name: 'MiniCorridor', section: 'C', bas: false, count: 2 });
  assert.deepStrictEqual(z.scores.map((s) => [s.pos, s.user, s.score, s.label, s.isMe]), [[1, 'pilote', 150, '150', true], [2, 'copilote', 120, '120', false]]);

  // SA FICHE, le livre des records, la trace de l'admin.
  let fiche = await fetch(`${BASE}/api/light/fiche?sid=${sid}&u=pilote`).then(json);
  assert.deepStrictEqual(fiche.scores.classements.find((x) => x.rk === MC), { titre: 'MiniCorridor', jeu: 'corridor', rk: MC, score: 150, pos: 1, type: 'point' });
  const livre = (await fetch(BASE + '/api/club/records').then(json)).rankings.find((x) => x.id === MC);
  assert.deepStrictEqual([livre.game, livre.lowerIsBetter, livre.temps, livre.scores.map((x) => [x.user, x.score])], ['corridor', false, undefined, [['pilote', 150], ['copilote', 120]]]);
  const traces = (await fetch(BASE + '/api/admin/parties-tracees?jeu=corridor&joueur=pilote', { headers: { 'x-admin-key': CLE_ADMIN } }).then(json)).parties;
  assert.deepStrictEqual(traces.map((x) => (x.reponse.error || (x.reponse.updated ? 'classée' : 'ok'))).sort(),
    ['classement_arbitre', 'classée', 'jeton', 'jeton_deja_rendu', 'score', 'score', 'score'],
    'les refusées (sans jeton, hors bornes, trop vite, rendue deux fois, zéro, la porte générique) et la classée');
  const classee = traces.find((x) => x.reponse.updated);
  assert.deepStrictEqual({ jeu: classee.jeu, rk: classee.ranking_id, score: classee.score, data: classee.data, jeuMs: classee.duree_jeu_ms, releve: classee.releve },
    { jeu: 'corridor', rk: MC, score: 150, data: '1', jeuMs: 2900, releve: { chocs: { total: 1 } } });
  assert.ok(classee.duree_serveur_ms >= 3000, 'la durée du serveur borne le score');

  // LA CLÔTURE DU JOUR : l'or et l'argent, leurs kikooz, le podium de la veille, la fiche.
  const solde = async (s) => (await fetch(BASE + '/api/light/kikooz?sid=' + s).then(json)).solde;
  const avant = [await solde(sid), await solde(sid2)];
  assert.ok((await poster('/api/admin/challenge/roll', {}, { 'x-admin-key': CLE_ADMIN })).ok);
  const medailles = (await fetch(BASE + '/api/admin/challenge/medals', { headers: { 'x-admin-key': CLE_ADMIN } }).then(json)).medals;
  assert.deepStrictEqual(medailles.filter((m) => m.ranking_id === MC).map((m) => [m.username, m.game, m.rank, m.medal]),
    [['pilote', 'corridor', 1, 'or'], ['copilote', 'corridor', 2, 'argent']]);
  assert.deepStrictEqual([await solde(sid), await solde(sid2)], [avant[0] + 15, avant[1] + 10]);
  c = await challenge(sid);
  z = c.games.find((g) => g.game === 'corridor');
  assert.strictEqual(z.count, 0, 'le tableau repart de zéro');
  assert.deepStrictEqual(z.podium.map((x) => [x.user, x.rank, x.medal]), [['pilote', 1, 'gold'], ['copilote', 2, 'silver']]);
  fiche = await fetch(`${BASE}/api/light/fiche?sid=${sid}&u=pilote`).then(json);
  assert.deepStrictEqual(fiche.scores.medailles.map((m) => m.jeu), ['MiniCorridor']);
  // Leurs dessins : ceux du jeu, au light et aux Prunostics.
  assert.match(lire('public/light.html'), /zibal: "zibal", corridor: "corridor",\s*\n\s*\};/);
  assert.match(lire('public/paris/index.html'), /corridor: 'corridor' \};/);
});

/* ── Jeu invité : le repos, l'interrupteur ────────────────────────────────── */

test('jeu invité : au repos il n’a plus d’onglet et ne classe plus ; fermé par l’admin, il n’existe plus', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire('navigant');
  // Il est du roulement, lui (Zibal, à l'essai, n'en est pas).
  const inv = await fetch(BASE + '/api/jeux-invites').then(json);
  assert.deepStrictEqual([inv.ouverts, inv.horsChallenge], [['minifever', 'zibal', 'corridor'], ['zibal']]);
  let etat = await admin();
  const moi = () => etat.jeux.find((j) => j.jeu === 'corridor');
  assert.deepStrictEqual({ aOuvrir: moi().aOuvrir, ouvert: moi().ouvert, auChallenge: moi().auChallenge }, { aOuvrir: true, ouvert: true, auChallenge: true });
  assert.strictEqual(etat.semaine.tourne, true, 'Mini-Fever et MiniCorridor : deux invités pour une place');
  // Mini-Fever seul cette semaine : MiniCorridor se repose.
  etat = await imposer(MF);
  assert.ok(!moi().enChallenge && /^\d{4}-\d{2}-\d{2}$/.test(moi().retour));
  let e = await fetch(BASE + '/api/corridor/etat?sid=' + sid).then(json);
  assert.deepStrictEqual({ classe: e.classe, retour: e.retour }, { classe: false, retour: moi().retour });
  const p = await poster('/api/corridor/partie', { sid });
  assert.deepStrictEqual([p.ok, p.error, p.etat.classe], [false, 'repos', false], 'pas de jeton au repos');
  assert.strictEqual((await fetch(BASE + '/api/corridor/rang?score=100').then(json)).rang, 0);
  let c = await challenge(sid);
  assert.ok(!c.games.some((g) => g.game === 'corridor') && c.games.some((g) => g.game === 'minifever'));
  assert.deepStrictEqual(c.invites.repos.map((x) => [x.jeu, x.nom, x.retour]), [['corridor', 'MiniCorridor', moi().retour]]);
  // À son tour.
  etat = await imposer(MC);
  assert.strictEqual((await fetch(BASE + '/api/corridor/etat?sid=' + sid).then(json)).classe, true);
  c = await challenge(sid);
  assert.ok(c.games.some((g) => g.game === 'corridor') && !c.games.some((g) => g.game === 'minifever'));
  assert.strictEqual((await fetch(BASE + '/api/minifever/bareme').then(json)).repos, true, 'et c’est Mini-Fever qui se repose');
  // Le disque : pour le bureau du light, pas pour celui d'époque.
  assert.match(await disques(sid, true), /u="corridorlight"[^>]*>3\ncorridor</);
  assert.doesNotMatch(await disques(sid, false), /corridorlight/, 'le bureau Flash ne le liste pas');

  // L'INTERRUPTEUR : fermé, le jeu n'existe plus pour personne.
  etat = await admin({ fermer: 'corridor' });
  assert.strictEqual(moi().ouvert, false);
  for (const chemin of ['/corridor/', '/corridor/corridor.js', '/api/corridor/etat', '/api/corridor/rang?score=10']) {
    assert.strictEqual((await fetch(BASE + chemin)).status, 404, chemin);
  }
  assert.strictEqual((await poster('/api/corridor/partie', { sid })).error, 'ferme');
  assert.strictEqual((await poster('/api/corridor/score', { sid, score: 10 })).error, 'ferme');
  assert.deepStrictEqual((await fetch(BASE + '/api/jeux-invites').then(json)).ouverts, ['minifever', 'zibal']);
  assert.ok(!(await challenge(sid)).games.some((g) => g.game === 'corridor'));
  assert.doesNotMatch(await disques(sid, true), /corridorlight/);
  // Rouvert.
  etat = await admin({ ouvrir: 'corridor' });
  assert.strictEqual(moi().ouvert, true);
  assert.strictEqual((await fetch(BASE + '/corridor/')).status, 200);
});

/* ── Le jeu, dans Chromium, au clavier ────────────────────────────────────── */

async function ouvrir(chemin, locale) {
  const contexte = await navigateur.newContext({ viewport: { width: 820, height: 560 }, locale: locale || 'fr-FR' });
  const page = await contexte.newPage();
  const requetes = [], erreurs = [];
  page.on('request', (r) => requetes.push(r.url().replace(BASE, '')));
  page.on('pageerror', (e) => erreurs.push(e.message));
  // Ce que le jeu ÉCRIT en Verdana (boutons, aide) : relevé au passage.
  await page.addInitScript(() => {
    window.__ecrits = new Set();
    const f = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (txt) { window.__ecrits.add(String(txt)); return f.apply(this, arguments); };
  });
  await page.goto(BASE + chemin);
  await page.waitForFunction(() => window.MiniCorridor && window.MiniCorridor.etat && window.MiniCorridor.etat().boutons.length >= 2, null, { timeout: 30000 });
  const b = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  // Un clic sur la scène du SWF (400 × 232).
  const clic = (sx, sy) => page.mouse.click(b.x + sx / 400 * b.w, b.y + sy / 232 * b.h);
  const scene = () => page.evaluate(() => window.MiniCorridor.etat().scene);
  return { page, contexte, requetes, erreurs, clic, scene };
}
const JOUER = [350, 216.5], AIDE = [250, 216.5], RETOUR_PANNEAU = [195, 135.8];
/*
 * Une partie : « Jouer ! », Espace pour accélérer, Entrée pour valider.
 *
 * LE TUNNEL PART TOUT DROIT — ses six premiers points sont à mi-hauteur, soit
 * 600 pixels sans virage — puis il se tire au hasard. Le test ne pilote pas :
 * il pousse MOINS D'UNE SECONDE (à pleine poussée, la ligne droite dure un peu
 * plus) et valide. Une fois validée, la partie ne peut plus toucher une paroi :
 * le vaisseau sort du tunnel tout seul.
 */
async function jouerEtValider(o, ms) {
  assert.ok(ms <= 950, 'au-delà, le tunnel tourne et la partie dépend du hasard');
  await o.clic(...JOUER);
  await o.page.waitForFunction(() => window.MiniCorridor.etat().scene === 'jeu', null, { timeout: 15000 });
  await o.page.keyboard.down(' ');
  await attendre(ms);
  await o.page.keyboard.up(' ');
  await o.page.keyboard.press('Enter');
  await o.page.waitForFunction(() => { const e = window.MiniCorridor.etat(); return e.panel && e.panel.f >= 5; }, null, { timeout: 30000 });
  assert.strictEqual(await o.page.evaluate(() => window.MiniCorridor.etat().panel.kind), 'score', 'la partie est validée, pas perdue');
  return o.page.evaluate(() => { const e = window.MiniCorridor.etat(); return { pos: e.panel.pos, score: Math.round(e.G.score), chocs: e.G.chocs }; });
}

test('un membre joue au clavier : accélérer, valider — le panneau écrit sa place, le serveur classe ; puis une partie perdue', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  const sid = await inscrire('ailier');
  await imposer(MC);
  const o = await ouvrir('/corridor/?sid=' + sid);
  const { page, requetes } = o;
  assert.ok(!page.url().includes('sid='), 'le sid ne reste pas dans l’adresse');
  assert.strictEqual(await o.scene(), 'menu');
  // Un écran plus large que haut : la scène du SWF, 400 × 232, sans rien d'étiré.
  const forme = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(), e = window.MiniCorridor.etat(); return { rapport: r.width / r.height, hauteur: e.hauteur, etire: e.etire }; });
  assert.ok(Math.abs(forme.rapport - 400 / 232) < 0.01, 'la toile est au format du SWF : ' + forme.rapport);
  assert.deepStrictEqual([forme.hauteur, forme.etire], [232, 1]);
  // L'aide, telle que le SWF l'écrit ; puis retour au menu.
  await o.clic(...AIDE);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'aide');
  await attendre(200);
  let ecrits = await page.evaluate(() => [...window.__ecrits]);
  for (const mot of ['Jouer !', 'Aide', 'BUT DU JEU :', 'Touche espace :', 'accelerer', 'Retour']) assert.ok(ecrits.includes(mot), mot + ' à l’écran : ' + ecrits.join(' | '));
  await o.clic(...JOUER);                                // « Retour » est à la place de « Jouer ! »
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'menu');
  assert.match(await page.textContent('#aide'), /Espace : accélérer · Entrée : valider/);

  const fin = await jouerEtValider(o, 900);
  assert.ok(fin.score >= 6 && fin.score < 48 + 100, 'le score d’une seconde de poussée : ' + fin.score);
  assert.strictEqual(fin.chocs, 0, 'le tunnel part tout droit');
  await page.waitForFunction(() => /au classement du jour/.test(document.getElementById('etat').textContent), null, { timeout: 10000 });
  assert.match(await page.textContent('#etat'), new RegExp('^' + fin.score + ' pts — au classement du jour$'));
  const moi = (await challenge(sid)).games.find((g) => g.game === 'corridor').me;
  assert.deepStrictEqual({ score: moi.score, label: moi.label }, { score: fin.score, label: String(fin.score) });
  // La place que le jeu a écrite sur son panneau est celle du serveur (« 1er », « 3ème »).
  assert.strictEqual(fin.pos, moi.pos + (moi.pos === 1 ? 'er' : 'ème'), 'la place, écrite par le jeu');
  for (const debut of ['/api/corridor/etat', '/api/corridor/partie', '/api/corridor/score', '/api/light/jeu-en-cours']) {
    assert.ok(requetes.some((u) => u.startsWith(debut)), debut);
  }
  assert.ok(requetes.some((u) => u.startsWith('/api/check-ejected?fd=0') && u.includes('game=corridor')), 'le battement (voyant, éjection)');

  // Une seconde partie, moins bonne : le classement garde la meilleure, et la page le dit.
  await o.clic(...RETOUR_PANNEAU);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'menu');
  const fin2 = await jouerEtValider(o, 450);
  assert.ok(fin2.score > 0 && fin2.score < fin.score);
  await page.waitForFunction(() => /ton meilleur du jour reste/.test(document.getElementById('etat').textContent), null, { timeout: 10000 });
  assert.match(await page.textContent('#etat'), new RegExp(`^${fin2.score} pts — ton meilleur du jour reste ${fin.score} :`));

  // Une partie PERDUE : on monte dans la paroi sans valider — rien ne part au serveur.
  await o.clic(...RETOUR_PANNEAU);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'menu');
  const avant = requetes.filter((u) => u.startsWith('/api/corridor/score')).length;
  await o.clic(...JOUER);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'jeu', null, { timeout: 15000 });
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => { const e = window.MiniCorridor.etat(); return e.panel && e.panel.kind === 'perdu' && e.panel.f >= 5; }, null, { timeout: 30000 });
  await page.keyboard.up('ArrowUp');
  assert.ok(await page.evaluate(() => window.MiniCorridor.etat().G.chocs) >= 1, 'les chocs sont comptés');
  assert.match(await page.textContent('#etat'), /vaisseau détruit : rien à classer/);
  assert.strictEqual(requetes.filter((u) => u.startsWith('/api/corridor/score')).length, avant, 'pas de score pour une partie perdue');
  assert.deepStrictEqual(o.erreurs, []);
  await o.contexte.close();
});

test('un visiteur joue sans toucher une route de session : la place qu’il aurait, puis le panneau d’inscription — en anglais', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  await imposer(MC);
  const o = await ouvrir('/corridor/?invite=1', 'en-US');
  const { page, requetes } = o;
  // Le jeu parle anglais : ses champs en Verdana, ses tracés, sa ligne d'aide.
  await o.clic(...AIDE);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'aide');
  await attendre(200);
  const ecrits = await page.evaluate(() => [...window.__ecrits]);
  for (const mot of ['Play!', 'Help', 'GOAL:', 'Space bar:', 'accelerate', 'Back']) assert.ok(ecrits.includes(mot), mot + ' à l’écran : ' + ecrits.join(' | '));
  assert.ok(!ecrits.includes('Jouer !'));
  assert.deepStrictEqual(await page.evaluate(() => [T('corridor.texte.20', ''), T('corridor.texte.16', ''), T('corridor.texte.42', '')]), ['Congrats !', 'Crashed !', '']);
  assert.match(await page.textContent('#aide'), /Space: accelerate · Enter: bank your score/);
  await o.clic(...JOUER);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'menu');
  await page.evaluate(() => { window.__panneaux = []; const f = window.FPInvite.finDePartie; window.FPInvite.finDePartie = function (x) { window.__panneaux.push({ score: x.score, libelle: x.libelle, libelleEn: x.libelleEn, rejouer: typeof x.surRejouer }); return f.apply(this, arguments); }; });

  const fin = await jouerEtValider(o, 900);
  assert.match(fin.pos, /^\d+(st|nd|rd|th)$/, 'la place qu’il aurait : ' + fin.pos);
  assert.match(await page.textContent('#etat'), new RegExp(`^${fin.score} pts — sign up to enter today’s ranking$`));
  await page.waitForFunction(() => window.__panneaux.length === 1, null, { timeout: 10000 });
  assert.deepStrictEqual(await page.evaluate(() => window.__panneaux[0]), { score: String(fin.score), libelle: 'Ton score', libelleEn: 'Your score', rejouer: 'function' });
  const api = requetes.filter((u) => u.startsWith('/api/') || u.startsWith('/ff/'));
  assert.ok(api.length >= 2 && api.every((u) => u.startsWith('/api/corridor/etat') || u.startsWith('/api/corridor/rang?score=')), 'un visiteur ne lit que l’état et la place : ' + api.join(' '));
  assert.ok(requetes.every((u) => !/[?&]sid=/.test(u)), 'aucun sid');
  assert.deepStrictEqual(o.erreurs, []);
  await o.contexte.close();
});

/* ── Le format carré : un téléphone tenu debout ───────────────────────────── */

/*
 * 400 × 232 n'est qu'une bande au milieu d'un téléphone. Tenu debout, la page
 * donne à la toile un cadre CARRÉ et le jeu en prend la forme (« le format
 * carré », scripts/minicorridor-integrer.js) : 400 unités de haut, l'aire de
 * jeu étirée de 1,84, le bandeau descendu. On joue AU DOIGT, pour de vrai — si
 * le toucher n'était pas ramené en unités de jeu, le doigt posé au milieu de
 * l'aire enverrait le vaisseau dans la paroi du bas.
 */
test('sur un téléphone tenu debout la scène est carrée : toute la largeur, l’aire étirée, les boutons et le doigt là où on les voit', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  await imposer(MC);
  const contexte = await navigateur.newContext({ viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true, locale: 'fr-FR' });
  const page = await contexte.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto(BASE + '/corridor/?invite=1');
  await page.waitForFunction(() => window.MiniCorridor && window.MiniCorridor.etat && window.MiniCorridor.etat().boutons.length >= 2, null, { timeout: 30000 });
  const etat = () => page.evaluate(() => { const e = window.MiniCorridor.etat(); return { scene: e.scene, hauteur: e.hauteur, etire: e.etire, boutons: e.boutons, panneau: e.panel && { kind: e.panel.kind, f: e.panel.f },
    vaisseau: e.G && { y: e.G.ship.y, flamme: e.G.ship.flamme }, chocs: e.G && e.G.chocs, score: e.G && e.G.score }; });
  const b = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  assert.deepStrictEqual([Math.round(b.x), Math.round(b.w), Math.round(b.h)], [0, 390, 390], 'un carré, d’un bord à l’autre de l’écran');
  assert.ok(b.y >= 0 && b.y + b.h <= 700, 'tout entier à l’écran');
  let e = await etat();
  assert.ok(Math.abs(e.hauteur - 400) < 0.5 && Math.abs(e.etire - 1.84) < 0.005, `la scène suit sa toile : ${e.hauteur} de haut, aire étirée de ${e.etire}`);
  assert.deepStrictEqual(e.boutons.map((x) => [x.x, Math.round(x.y * 10) / 10]), [[392.7, 384.5], [292.6, 384.5]], 'le bandeau du bas est descendu avec ses boutons');
  // Sans clavier, l'aide ne garde que la moitié « au doigt ».
  assert.deepStrictEqual(await page.$$eval('#aide span', (l) => l.map((x) => [x.className, getComputedStyle(x).display !== 'none'])), [['clavier', false], ['doigt', true]]);

  // Un point de la scène (400 × hauteur) → un point de l'écran ; `jeu` : un point de l'aire, en unités de jeu.
  const ecran = (sx, sy) => ({ x: b.x + sx / 400 * b.w, y: b.y + sy / e.hauteur * b.h });
  const jeu = (x, y) => ecran(x, y * e.etire);
  const cdp = await contexte.newCDPSession(page);
  const doigts = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((pt, i) => ({ x: pt.x, y: pt.y, id: i })) });
  const taper = (sx, sy) => { const pt = ecran(sx, sy); return page.touchscreen.tap(pt.x, pt.y); };

  // « Aide » puis « Retour », là où on les voit — en bas du carré.
  await taper(292.6 - 45, 384.5);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'aide');
  await taper(392.7 - 45, 384.5);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'menu');
  // À l'ancienne place du bandeau (216,5 sur 232), il n'y a plus rien.
  await taper(392.7 - 45, 216.5);
  await attendre(200);
  assert.strictEqual((await etat()).scene, 'menu');

  // LA PARTIE (le tunnel part tout droit, à mi-hauteur : on reste bref — voir jouerEtValider).
  await taper(392.7 - 45, 384.5);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'jeu', null, { timeout: 15000 });
  // Le doigt au MILIEU de l'aire, moitié gauche : le vaisseau y est déjà — il ne bouge pas, et n'accélère pas.
  await doigts('touchStart', [jeu(100, 100)]);
  await attendre(400);
  e = await etat();
  assert.ok(Math.abs(e.vaisseau.y - 100) <= 6 && e.chocs === 0 && !e.vaisseau.flamme, 'le doigt au milieu de l’aire tient le vaisseau au milieu du tunnel : ' + JSON.stringify(e.vaisseau));
  // Il glisse plus haut, moitié droite : le vaisseau monte vers lui, et accélère — le score vient.
  await doigts('touchMove', [jeu(300, 80)]);
  await page.waitForFunction(() => { const g = window.MiniCorridor.etat().G; return g.ship.y < 95 && g.ship.flamme && g.score > 5; }, null, { timeout: 5000 });
  // Deux doigts : on valide.
  await doigts('touchMove', [jeu(300, 80), jeu(150, 120)]);
  await doigts('touchEnd', []);
  await page.waitForFunction(() => { const x = window.MiniCorridor.etat(); return x.panel && x.panel.f >= 5; }, null, { timeout: 30000 });
  e = await etat();
  assert.strictEqual(e.panneau.kind, 'score', 'la partie est validée, pas perdue');
  assert.strictEqual(e.chocs, 0);
  // Le panneau s'arrête au milieu de l'aire : son bouton est 84 unités plus bas qu'au format du SWF.
  assert.deepStrictEqual(e.boutons.map((x) => [x.x, Math.round(x.y * 10) / 10]), [[239.8, 219.8]]);
  await page.waitForFunction(() => /inscris-toi pour entrer au classement du jour/.test(document.getElementById('etat').textContent), null, { timeout: 10000 });
  // La scène n'a pas bougé quand la ligne d'état s'est écrite (sa place était gardée).
  assert.strictEqual(await page.evaluate(() => Math.round(document.getElementById('cv').getBoundingClientRect().top)), Math.round(b.y));
  assert.deepStrictEqual(erreurs, []);
  await contexte.close();

  // Le même téléphone, COUCHÉ : le format du SWF.
  const couche = await navigateur.newContext({ viewport: { width: 700, height: 390 }, isMobile: true, hasTouch: true, locale: 'fr-FR' });
  const p2 = await couche.newPage();
  await p2.goto(BASE + '/corridor/?invite=1');
  await p2.waitForFunction(() => window.MiniCorridor && window.MiniCorridor.etat && window.MiniCorridor.etat().boutons.length >= 2, null, { timeout: 30000 });
  const f2 = await p2.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(), x = window.MiniCorridor.etat(); return { rapport: r.width / r.height, hauteur: x.hauteur, etire: x.etire }; });
  assert.ok(Math.abs(f2.rapport - 400 / 232) < 0.01 && f2.hauteur === 232 && f2.etire === 1, 'couché : ' + JSON.stringify(f2));
  await couche.close();
});

/* ── Dans le light, et sur l'accueil du téléphone ─────────────────────────── */

test('au light : son disque ouvre son cadre ; sur l’accueil mobile : sa vignette, en invité (Zibal, à l’essai, n’y est pas)', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  const tel = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-FR' };
  // ── Le light ──
  const sid = await inscrire('passager');
  let ctx = await navigateur.newContext(tel);
  let p = await ctx.newPage();
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  await p.goto(BASE + '/light?sid=' + sid);
  await p.waitForFunction(() => document.querySelector('#home-pseudo') && document.querySelector('#home-pseudo').textContent !== '…', null, { timeout: 20000 });
  for (let i = 0; i < 20; i++) {
    if (await p.isVisible('#fb-editor-valider')) { await p.click('#fb-editor-valider'); await p.waitForSelector('#fb-editor-valider', { state: 'hidden', timeout: 10000 }); break; }
    await attendre(250);
  }
  await p.click('.home-tile[data-go="disques"]');
  await p.waitForSelector('#disques-sheet.show');
  await p.waitForFunction(() => [...document.querySelectorAll('#disques-grid .lbl')].some((x) => x.textContent === 'MiniCorridor'), null, { timeout: 10000 });
  const noms = await p.$$eval('#disques-grid .lbl', (l) => l.map((x) => x.textContent));
  assert.ok(noms.includes('MiniCorridor') && noms.includes('Zibal'), 'les deux disques : ' + noms.join(', '));
  assert.match(await p.getAttribute('#disques-grid .fd-item:has-text("MiniCorridor") img.jaq', 'src'), /disc_jaquette_corridor\.svg/);
  await p.click('#disques-grid .fd-item:has-text("MiniCorridor")');
  await p.waitForFunction(() => /\/corridor\/\?sid=/.test(document.querySelector('#corridor-frame').src || ''), null, { timeout: 10000 });
  assert.ok(await p.evaluate(() => document.querySelector('#corridor-panel').classList.contains('active')));
  const cadre = await (async () => { for (let i = 0; i < 80; i++) { const f = p.frames().find((x) => /\/corridor\//.test(x.url())); if (f) return f; await attendre(250); } })();
  await cadre.waitForFunction(() => window.MiniCorridor && window.MiniCorridor.etat && window.MiniCorridor.etat().scene === 'menu', null, { timeout: 30000 });
  // Le téléphone est tenu debout : dans son cadre, la scène est carrée et prend toute la largeur.
  const toile = await cadre.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), r.top >= 0 && r.bottom <= innerHeight]; });
  assert.deepStrictEqual(toile, [390, 390, true], 'la scène dans le cadre du light');
  assert.deepStrictEqual(erreurs, []);
  await ctx.close();

  // ── L'accueil du téléphone ──
  ctx = await navigateur.newContext(tel);
  p = await ctx.newPage();
  p.on('pageerror', (e) => erreurs.push(e.message));
  await p.goto(BASE + '/?lang=fr', { waitUntil: 'networkidle' });
  const jeux = await p.$$eval('#m-grille .m-jeu .m-jeu-nom', (l) => l.map((x) => x.textContent));
  assert.strictEqual(jeux.length, 12, 'douze jeux : ' + jeux.join(', '));
  assert.strictEqual(jeux.indexOf('MiniCorridor'), jeux.length - 3, 'MiniCorridor, juste avant les deux jeux à plusieurs');
  assert.ok(!jeux.includes('Zibal'), 'un jeu à l’essai n’est pas en vitrine');
  const carte = p.locator('#m-grille .m-jeu', { hasText: 'MiniCorridor' });
  assert.match(await carte.locator('img').getAttribute('src'), /\/images\/m\/corridor\.webp$/);
  assert.ok(await carte.locator('img').evaluate((img) => img.complete && img.naturalWidth === 300), 'la vignette se charge');
  await carte.scrollIntoViewIfNeeded();
  await p.evaluate(() => window.scrollBy(0, 160));
  await p.waitForFunction(() => getComputedStyle([...document.querySelectorAll('#m-grille .m-jeu')].find((j) => /MiniCorridor/.test(j.textContent))).opacity === '1', null, { timeout: 5000 });
  await carte.click();
  await p.waitForFunction(() => /\/corridor\/\?invite=1$/.test(document.querySelector('#jeu-invite iframe').src), null, { timeout: 10000 });
  assert.deepStrictEqual(erreurs, []);
  await ctx.close();
});
