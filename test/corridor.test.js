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
 *     grand d'abord ; la fiche, la trace de l'admin ; LE TUNNEL DU JOUR, le
 *     même pour tous (la graine) ;
 *   · LE CONTRÔLE, invisible pour le joueur (verify.js de l'auteur) : une
 *     partie honnête passe ; un score réécrit, une graine changée, des
 *     statistiques illisibles, un jeu RALENTI sont repérés — et la réponse au
 *     joueur reste exactement la même ; le verdict va dans la trace et les
 *     alertes de l'admin ;
 *   · LES MÉDAILLES à la clôture du jour, comme tout jeu du Challenge ;
 *   · JEU INVITÉ : au repos, il n'a plus d'onglet et ne classe plus ; fermé
 *     par l'admin, il n'existe plus ;
 *   · LE JEU, dans Chromium, AU CLAVIER — sans rien forcer : « Jouer ! »,
 *     Espace pour accélérer, Entrée pour valider ; le panneau écrit la place,
 *     la ligne sous le jeu dit ce que le serveur en a fait ; l'écran Options,
 *     une touche changée ; la pause ; la partie perdue ;
 *     le visiteur sans compte (aucune route de session, puis le panneau
 *     d'inscription) ; l'anglais ;
 *   · LE FORMAT : 400 × 232 comme le SWF sur un écran plus large que haut ;
 *     CARRÉ sur un téléphone tenu debout — la scène en haut, la zone du pouce
 *     dessous — et une partie AU DOIGT que le serveur rejoue à l'identique ;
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
// Le rejeu de l'auteur : de quoi fabriquer des parties pour le contrôle.
const { replay } = require('../sources/minicorridor/tools/replay.js');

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
    // Le roulement dort en ligne ; ces tests-ci le font tourner.
    env: Object.assign({}, process.env, { ROULEMENT_INVITES: '1',
      PORT: String(PORT), DATABASE_URL: '', CORRIDOR_ANCIEN_CLASSEMENT: '1', XMLSOCKET_PORT: String(PORT + 1), FRUTISCORE_PORT: String(PORT + 2),
      FRUTI_DATA_DIR: donnees, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000', ADMIN_KEY: CLE_ADMIN,
    }),
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  for (let i = 0; i < 240 && !pret; i++) {
    try { pret = (await fetch(BASE + '/api/jeux-invites')).ok; } catch { /* pas encore */ }
    if (!pret) await attendre(250);
  }
  // Ce banc parle de MiniCorridor et de Mini-Fever, qui se relaient : Utopiz,
  // l'autre invité du roulement (ouvert d'office lui aussi), est fermé ici.
  if (pret) await fetch(BASE + '/api/admin/jeux-invites', { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-key': CLE_ADMIN }, body: JSON.stringify({ fermer: 'utopiz' }) });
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
  for (const f of ['README.md', 'index.html', 'Corridor.svg', 'src/corridor.js', 'src/assets.js', 'tools/replay.js', 'tools/verify.js', 'NOTES.md']) {
    assert.ok(fs.existsSync(path.join(RACINE, 'sources/minicorridor', f)), f);
  }
  const notes = lire('sources/minicorridor/NOTES.md');
  assert.match(notes, /github\.com\/Sykka\/corridormaj/);
  assert.match(notes, /003e18561e9962fb7b85fa63a89039fe65c24ac5/);
  assert.match(notes, /github\.com\/Sykka\/MiniCorridor/);
  // Le serveur juge les parties avec le contrôle de l'auteur, TEL QU'IL EST livré.
  assert.match(lire('server.js'), /require\('\.\/sources\/minicorridor\/tools\/verify\.js'\)/);
  // assets.js est servi tel quel ; corridor.js ne diffère que par des retouches marquées.
  assert.strictEqual(lire('public/corridor/assets.js'), lire('sources/minicorridor/src/assets.js'));
  const jeu = lire('public/corridor/corridor.js');
  assert.match(jeu, /if\(HOTE\.local\)window\.MiniCorridor\.etat=/, 'la poignée de test : poste local seulement');
  // Le doigt passe par les entrées du clavier — celles que le jeu enregistre, et que le serveur rejoue.
  assert.match(jeu, /const inp=\(keys\[BIND\.up\]\|\|tu\?1:0\)\|\(keys\[BIND\.down\]\|\|td\?2:0\)\|\(keys\[BIND\.boost\]\|\|touch\.boost\?4:0\)\|\(G\.validate\?8:0\);/);
  assert.match(jeu, /rec\.inp\.push\(inp\.toString\(16\)\)/, 'ce qui s’enregistre est ce qui a joué');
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
  // Le jeu : chaque champ en Verdana du SWF qu'il dessine (boutons, titres), chaque tracé — sauf le
  // titre, un nom propre —, et chaque texte qu'il écrit lui-même (Options, pause, touches, zone du pouce).
  const fenetre = {};
  vm.runInNewContext(lire('public/corridor/assets.js'), { window: fenetre });
  const A = fenetre.CORRIDOR_ASSETS;
  const jeu = lire('public/corridor/corridor.js');
  const champs = new Set([...jeu.matchAll(/\bedit\((\d+)/g)].map((m) => m[1]));
  for (const id of ['12', '14', '36', '37']) champs.add(id);      // les boutons d'origine (BTN : retour, jouer)
  for (const id of champs) {
    const e = A.edits[id];
    if (e.f === 7 || !/<P/.test(e.t)) continue;                  // un champ que le jeu remplit lui-même (score, rang)
    assert.ok(dico['corridor.champ.' + id], 'le champ ' + id + ' : ' + e.t.replace(/<[^>]+>/g, ''));
  }
  assert.deepStrictEqual([...champs].sort(), ['12', '14', '22', '25', '36', '37', '45', '48', '57']);
  const tx = [...new Set([...jeu.matchAll(/TX\('([\w.]+)'/g)].map((m) => m[1]))].filter((c) => !c.endsWith('.'));
  assert.ok(tx.length >= 13, 'les textes du code passent par TX : ' + tx.join(', '));
  assert.deepStrictEqual(tx.filter((c) => !dico['corridor.' + c]), [], 'textes du jeu sans anglais');
  for (const a of ['up', 'down', 'boost', 'validate', 'pause']) assert.ok(dico['corridor.v.action.' + a], 'l’action ' + a);
  // Chaque touche que le jeu sait nommer a son nom anglais.
  const noms = vm.runInNewContext('(' + /const KEYNAME=(\{[\s\S]*?\});/.exec(jeu)[1] + ')');
  assert.deepStrictEqual(Object.keys(noms).map((k) => 'corridor.touche.' + (k === ' ' ? 'Space' : k)).filter((c) => !dico[c]), [], 'touches sans nom anglais');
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
  const anonyme = await fetch(BASE + '/api/corridor/etat').then(json);
  assert.strictEqual(anonyme.classe, false, 'sans session, rien ne classe');
  // LE TUNNEL DU JOUR : une graine, la même pour tous — avec ou sans compte —, et celle du jeton.
  assert.ok(Number.isInteger(e.graine) && e.graine >= 0 && e.graine < 2 ** 32, 'une graine : ' + e.graine);
  assert.strictEqual(anonyme.graine, e.graine);
  assert.strictEqual((await fetch(BASE + '/api/corridor/etat?sid=' + sid2).then(json)).graine, e.graine);
  assert.strictEqual((await poster('/api/corridor/partie', {})).error, 'session');
  assert.strictEqual((await poster('/api/corridor/score', { sid, score: 150 })).error, 'jeton', 'pas de score sans jeton');

  // Au-delà de ce que le tunnel permet ; plus vite que la pleine vitesse.
  let p = await poster('/api/corridor/partie', { sid });
  assert.ok(p.ok && p.jeton && p.etat.classe === true);
  assert.strictEqual(p.graine, e.graine, 'le jeton porte la graine du jour');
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
  assert.deepStrictEqual({ id: z.id, name: z.name, section: z.section, bas: z.lowerIsBetter, count: z.count }, { id: MC, name: 'Mini-Corridor', section: 'C', bas: false, count: 2 });
  assert.deepStrictEqual(z.scores.map((s) => [s.pos, s.user, s.score, s.label, s.isMe]), [[1, 'pilote', 150, '150', true], [2, 'copilote', 120, '120', false]]);

  // SA FICHE, le livre des records, la trace de l'admin.
  let fiche = await fetch(`${BASE}/api/light/fiche?sid=${sid}&u=pilote`).then(json);
  assert.deepStrictEqual(fiche.scores.classements.find((x) => x.rk === MC), { titre: 'Mini-Corridor', jeu: 'corridor', rk: MC, score: 150, pos: 1, type: 'point' });
  const livre = (await fetch(BASE + '/api/club/records').then(json)).rankings.find((x) => x.id === MC);
  assert.deepStrictEqual([livre.game, livre.lowerIsBetter, livre.temps, livre.scores.map((x) => [x.user, x.score])], ['corridor', false, undefined, [['pilote', 150], ['copilote', 120]]]);
  const traces = (await fetch(BASE + '/api/admin/parties-tracees?jeu=corridor&joueur=pilote', { headers: { 'x-admin-key': CLE_ADMIN } }).then(json)).parties;
  assert.deepStrictEqual(traces.map((x) => (x.reponse.error || (x.reponse.updated ? 'classée' : 'ok'))).sort(),
    ['classement_arbitre', 'classée', 'jeton', 'jeton_deja_rendu', 'score', 'score', 'score'],
    'les refusées (sans jeton, hors bornes, trop vite, rendue deux fois, zéro, la porte générique) et la classée');
  const classee = traces.find((x) => x.reponse.updated);
  assert.deepStrictEqual({ jeu: classee.jeu, rk: classee.ranking_id, score: classee.score, data: classee.data, jeuMs: classee.duree_jeu_ms, releve: classee.releve },
    { jeu: 'corridor', rk: MC, score: 150, data: '1', jeuMs: 2900, releve: { partie: { chocs: 1 } } });
  assert.ok(classee.duree_serveur_ms >= 3000, 'la durée du serveur borne le score');
  // Rendu SANS statistiques (une page restée sur l'ancienne version du jeu) : classé, mais à regarder.
  assert.deepStrictEqual([classee.verif.niveau, classee.verif.motifs], ['a_verifier', ['statistiques absentes (une ancienne version du jeu restée en cache ?)']]);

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
  assert.deepStrictEqual(fiche.scores.medailles.map((m) => m.jeu), ['Mini-Corridor']);
  // Leurs dessins : ceux du jeu, au light et aux Prunostics.
  assert.match(lire('public/light.html'), /var MEDAL_ASSET_KEY = \{[^}]*corridor: "corridor",[^}]*\};/);
  assert.match(lire('public/paris/index.html'), /var MEDAILLE_JEU = \{[^}]*corridor: 'corridor'[^}]*\};/);
});

/* ── Le contrôle : invisible pour le joueur ──────────────────────────────── */

/*
 * Une partie FABRIQUÉE, comme le jeu l'enregistre : `pousse` images
 * d'accélération à 60 images par seconde (le pas de temps vaut alors 0,4 image
 * Flash : 4 000 en dix-millièmes), puis la validation, image après image,
 * jusqu'à ce que le vaisseau sorte du tunnel. Le rejeu de l'auteur dit le
 * score. (Le tunnel part tout droit : pas de paroi en une seconde.)
 */
function partieFabriquee(seed, pousse) {
  const tm = [], inp = [];
  for (let i = 0; i < pousse; i++) { tm.push(4000); inp.push('4'); }
  let r;
  do { tm.push(4000); inp.push('8'); r = replay({ seed, replay: { tm, inp: inp.join('') } }); } while (r.result !== 'valide' && tm.length < 3000);
  assert.strictEqual(r.result, 'valide');
  const sim = tm.reduce((a, b) => a + b, 0) / 1e4 / 24;
  return { score: r.score, stats: { seed, chocs: 0, frames: tm.length, simTime: +sim.toFixed(3), clientTime: +sim.toFixed(3),
    maxDt: 17, pauses: [], pauseTime: 0, replay: { tm, inp: inp.join('') } } };
}
// Les traces (et les alertes) d'un joueur, une fois le contrôle passé : il tourne APRÈS la réponse.
async function tracesControlees(pseudo, n) {
  for (let i = 0; i < 100; i++) {
    const l = (await fetch(BASE + '/api/admin/parties-tracees?jeu=corridor&jours=1&joueur=' + pseudo, { headers: { 'x-admin-key': CLE_ADMIN } }).then(json)).parties;
    if (l.filter((x) => x.verif).length >= n) return l;
    await attendre(100);
  }
  assert.fail('le contrôle de ' + pseudo + ' n’est pas venu');
}
const alertes = (pseudo) => fetch(BASE + '/api/admin/triche/alertes?jeu=corridor&username=' + pseudo, { headers: { 'x-admin-key': CLE_ADMIN } }).then(json).then((d) => d.alertes);

test('le contrôle : une partie honnête passe ; un score réécrit, une graine changée, des statistiques illisibles sont repérés — et le joueur reçoit la même réponse', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire('controle');
  await imposer(MC);
  const graine = (await fetch(BASE + '/api/corridor/etat').then(json)).graine;
  const honnete = partieFabriquee(graine, 60);
  assert.ok(honnete.score > 5, 'une seconde de poussée : ' + honnete.score);
  // Quatre parties en même temps ; on rend leurs scores quand le temps de jeu s'est écoulé pour de bon.
  const jetons = [];
  for (let i = 0; i < 4; i++) jetons.push((await poster('/api/corridor/partie', { sid })).jeton);
  await attendre(Math.ceil(honnete.stats.simTime * 1000) + 300);
  const rendre = (jeton, score, stats) => poster('/api/corridor/score', { sid, jeton, score, stats, tentative: 1 });

  // L'honnête : classée, verdict « ok ».
  let r = await rendre(jetons[0], honnete.score, honnete.stats);
  assert.deepStrictEqual(r, { ok: true, score: honnete.score, classe: true, record: honnete.score, rang: 1 });
  // Un score RÉÉCRIT : enregistré, classé, la même réponse — rien ne paraît.
  const faux = honnete.score + 40;
  r = await rendre(jetons[1], faux, honnete.stats);
  assert.deepStrictEqual(r, { ok: true, score: faux, classe: true, record: faux, rang: 1 }, 'même un score falsifié est enregistré');
  // Une GRAINE CHANGÉE (un tunnel choisi) : la partie se rejoue, mais pas sur le tunnel du jour.
  const autre = partieFabriquee('mon-tunnel-a-moi', 60);
  r = await rendre(jetons[2], autre.score, autre.stats);
  assert.ok(r.ok && !r.classe, 'compté, sans battre le record');
  // Des statistiques ILLISIBLES (trafiquées à la main).
  r = await rendre(jetons[3], 30, { seed: graine, replay: { tm: [4000, 'x'], inp: '4' } });
  assert.ok(r.ok);

  const l = await tracesControlees('controle', 4);
  const verdict = (score, seedMotif) => l.find((x) => Number(x.score) === score && (!seedMotif || x.verif.motifs.some((m) => /graine/.test(m))));
  const vh = l.find((x) => Number(x.score) === honnete.score && x.verif.niveau === 'ok');
  assert.ok(vh, 'l’honnête est « ok » : ' + JSON.stringify(l.map((x) => [x.score, x.verif.niveau, x.verif.motifs])));
  assert.deepStrictEqual([vh.verif.motifs, vh.verif.details.rejeu.score, vh.verif.details.rejeu.resultat], [[], honnete.score, 'valide']);
  assert.ok(vh.verif.details.serveurSec >= honnete.stats.simTime && vh.verif.details.rapport >= 1 && vh.verif.details.rapport < 1.3, JSON.stringify(vh.verif.details));
  assert.strictEqual(vh.verif.partie, undefined, 'une partie « ok » ne garde pas ses statistiques');
  const vf = verdict(faux).verif;
  assert.deepStrictEqual([vf.niveau, vf.motifs], ['triche_probable', [`score annoncé ${faux}, score rejoué ${honnete.score}`]]);
  assert.strictEqual(vf.partie.replay.tm.length, honnete.stats.frames, 'une partie suspecte garde ses statistiques');
  const vg = l.find((x) => x.verif.motifs.some((m) => /graine différente/.test(m))).verif;
  assert.deepStrictEqual([vg.niveau, vg.motifs], ['triche_probable', ['graine différente de celle fournie par le serveur (mon-tunnel-a-moi)']]);
  const vi = verdict(30).verif;
  assert.deepStrictEqual([vi.niveau, vi.motifs], ['triche_probable', ['statistiques absentes ou illisibles']]);
  // Le relevé et le temps de jeu viennent des statistiques.
  assert.deepStrictEqual(vh.releve.partie, { chocs: 0, images: honnete.stats.frames, jeuSec: honnete.stats.simTime, horlogeSec: honnete.stats.simTime, ecartMaxMs: 17, pauses: 0, pausesSec: 0 });
  assert.strictEqual(vh.duree_jeu_ms, Math.round(honnete.stats.simTime * 1000));
  // Les alertes de l'admin : trois parties suspectes, « graves », aucune pour l'honnête.
  const a = (await alertes('controle')).filter((x) => x.type === 'corridor_controle');
  assert.deepStrictEqual(a.map((x) => x.gravite), ['grave', 'grave', 'grave']);
  assert.ok(a.some((x) => /^\d+ points — triche probable : score annoncé/.test(x.resume)), a.map((x) => x.resume).join(' | '));
});

/* ── Jeu invité : le repos, l'interrupteur ────────────────────────────────── */

test('jeu invité : au repos il n’a plus d’onglet et ne classe plus ; fermé par l’admin, il n’existe plus', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire('navigant');
  // Il est du roulement, avec Mini-Fever. Zibal, lui, est en sommeil au Challenge (26 décembre 2026) :
  // ouvert, mais hors du roulement.
  const inv = await fetch(BASE + '/api/jeux-invites').then(json);
  assert.deepStrictEqual([inv.ouverts, inv.horsChallenge], [['minifever', 'zibal', 'corridor'], ['zibal']]);
  let etat = await admin();
  const moi = () => etat.jeux.find((j) => j.jeu === 'corridor');
  assert.deepStrictEqual({ aOuvrir: moi().aOuvrir, ouvert: moi().ouvert, auChallenge: moi().auChallenge }, { aOuvrir: true, ouvert: true, auChallenge: true });
  assert.strictEqual(etat.semaine.tourne, true, 'Mini-Fever et Mini-Corridor : plusieurs invités pour une place');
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
  assert.deepStrictEqual(c.invites.repos.filter((x) => x.jeu === 'corridor').map((x) => [x.jeu, x.nom, x.retour]), [['corridor', 'Mini-Corridor', moi().retour]]);
  // À son tour.
  etat = await imposer(MC);
  assert.strictEqual((await fetch(BASE + '/api/corridor/etat?sid=' + sid).then(json)).classe, true);
  c = await challenge(sid);
  assert.ok(c.games.some((g) => g.game === 'corridor') && !c.games.some((g) => g.game === 'minifever'));
  assert.strictEqual((await fetch(BASE + '/api/minifever/bareme').then(json)).repos, true, 'et c’est Mini-Fever qui se repose');
  // Son disque est retiré (25 décembre 2026) : ni au bureau du light, ni à celui d'époque.
  assert.doesNotMatch(await disques(sid, true), /corridorlight|\ncorridor</, 'plus de disque Mini-Corridor');
  assert.doesNotMatch(await disques(sid, false), /corridorlight/);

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
const JOUER = [350, 216.5], OPTIONS = [250, 216.5], RETOUR_PANNEAU = [195, 135.8];
/*
 * Un écran est PRÊT quand ses boutons sont dessinés : le jeu les redessine à
 * l'image suivante (16 ms), pas au clic — un clic tombé entre les deux ne
 * trouverait que ceux de l'écran d'avant. (Un humain ne clique pas si vite.)
 */
// (Le menu a deux boutons, en bas — « Retour » des Options est à la place de « Jouer ! » : on compte.)
const MENU_PRET = () => { const e = window.MiniCorridor.etat(); return e.scene === 'menu' && e.boutons.length === 2 && e.boutons.every((b) => b.y === 216.5); };
const OPTIONS_PRET = () => { const e = window.MiniCorridor.etat(); return e.scene === 'options' && e.boutons.some((b) => b.x === 390 && b.y === 110); };
// Dans l'écran Options : le bouton de la touche « valider » (colonne de droite), « Par défaut ».
const TOUCHE_VALIDER = [345, 110], PAR_DEFAUT = [250, 216.5];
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
  const forme = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(), e = window.MiniCorridor.etat(); return { rapport: r.width / r.height, hauteur: e.hauteur, pad: e.pad }; });
  assert.ok(Math.abs(forme.rapport - 400 / 232) < 0.01, 'la toile est au format du SWF : ' + forme.rapport);
  assert.deepStrictEqual([forme.hauteur, forme.pad], [232, null], 'pas de zone du pouce');
  // L'écran Options : le but du jeu, les touches ; puis retour au menu.
  await o.clic(...OPTIONS);
  await page.waitForFunction(OPTIONS_PRET);
  await attendre(200);
  let ecrits = await page.evaluate(() => [...window.__ecrits]);
  for (const mot of ['Jouer !', 'Options', 'BUT DU JEU :', 'CONTROLES :', 'Accélérez pour gagner du score.', 'Monter :', 'Accélérer :',
    'Valider la partie :', 'Pause :', 'Flèche haut', 'Espace', 'Entrée', 'P', 'Par défaut', 'Retour']) assert.ok(ecrits.includes(mot), mot + ' à l’écran : ' + ecrits.join(' | '));
  await o.clic(...JOUER);                                // « Retour » est à la place de « Jouer ! »
  await page.waitForFunction(MENU_PRET);
  assert.match(await page.textContent('#aide'), /Touches par défaut : .*Entrée pour valider, P pour la pause — elles se changent dans Options\./);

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
  await page.waitForFunction(MENU_PRET);
  const fin2 = await jouerEtValider(o, 450);
  assert.ok(fin2.score > 0 && fin2.score < fin.score);
  await page.waitForFunction(() => /ton meilleur du jour reste/.test(document.getElementById('etat').textContent), null, { timeout: 10000 });
  assert.match(await page.textContent('#etat'), new RegExp(`^${fin2.score} pts — ton meilleur du jour reste ${fin.score} :`));

  // ENTRÉE FAIT DÉBAT : on valide avec « v ». L'écran Options capte la touche, et le jeu s'en souvient.
  await o.clic(...RETOUR_PANNEAU);
  await page.waitForFunction(MENU_PRET);
  await o.clic(...OPTIONS);
  await page.waitForFunction(OPTIONS_PRET);
  await o.clic(...TOUCHE_VALIDER);
  await page.waitForFunction(() => window.__ecrits.has('Appuyez…'));
  await page.keyboard.press('v');
  await page.waitForFunction(() => window.MiniCorridor.etat().touches.validate === 'v');
  assert.strictEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('mini-corridor-keys'))).validate, 'v');
  await o.clic(...JOUER);
  await page.waitForFunction(MENU_PRET);
  // Une partie avec une PAUSE (P) au départ : le terrain se cache, le temps de jeu s'arrête.
  await o.clic(...JOUER);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'jeu', null, { timeout: 15000 });
  await page.keyboard.press('p');
  await page.waitForFunction(() => window.MiniCorridor.etat().G.paused === true);
  const gele = await page.evaluate(() => window.MiniCorridor.etat().G.rec.tm.length);
  await attendre(700);
  assert.strictEqual(await page.evaluate(() => window.MiniCorridor.etat().G.rec.tm.length), gele, 'en pause, pas une image de jeu');
  await page.keyboard.press('p');
  await page.keyboard.down(' ');
  await attendre(500);
  await page.keyboard.up(' ');
  await page.keyboard.press('Enter');                    // Entrée ne valide plus…
  await attendre(250);
  assert.strictEqual(await page.evaluate(() => window.MiniCorridor.etat().G.validate), false, 'Entrée ne valide plus');
  await page.keyboard.press('v');                        // … « v », si
  await page.waitForFunction(() => { const e = window.MiniCorridor.etat(); return e.panel && e.panel.f >= 5; }, null, { timeout: 30000 });
  const fin3 = await page.evaluate(() => { const e = window.MiniCorridor.etat(); return { kind: e.panel.kind, score: Math.round(e.G.score), pauses: e.G.rec.pauses.length }; });
  assert.deepStrictEqual([fin3.kind, fin3.pauses], ['score', 1]);
  // Les trois parties, jugées au serveur : « ok », la pause comprise.
  const l = await tracesControlees('ailier', 3);
  assert.deepStrictEqual(l.filter((x) => x.verif).map((x) => [Number(x.score), x.verif.niveau, x.verif.motifs]).sort((a, b) => a[0] - b[0]),
    [[fin3.score, 'ok', []], [fin2.score, 'ok', []], [fin.score, 'ok', []]].sort((a, b) => a[0] - b[0]));
  const avecPause = l.find((x) => Number(x.score) === fin3.score);
  assert.strictEqual(avecPause.releve.partie.pauses, 1);
  assert.ok(avecPause.verif.details.pausesSec >= 0.6, 'la pause est comptée : ' + avecPause.verif.details.pausesSec);
  assert.deepStrictEqual((await alertes('ailier')).filter((x) => x.type === 'corridor_controle'), [], 'pas d’alerte pour un joueur honnête');

  // Une partie PERDUE : on monte dans la paroi sans valider — rien ne part au serveur.
  await o.clic(...RETOUR_PANNEAU);
  await page.waitForFunction(MENU_PRET);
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
  // Le jeu parle anglais : ses champs en Verdana, ses tracés, l'écran Options, sa ligne d'aide.
  await o.clic(...OPTIONS);
  await page.waitForFunction(OPTIONS_PRET);
  await attendre(200);
  const ecrits = await page.evaluate(() => [...window.__ecrits]);
  for (const mot of ['Play!', 'Options', 'GOAL:', 'CONTROLS:', 'Accelerate to score points.', 'Climb:', 'Accelerate:', 'Bank the run:',
    'Up arrow', 'Space', 'Enter', 'Default', 'Back']) assert.ok(ecrits.includes(mot), mot + ' à l’écran : ' + ecrits.join(' | '));
  assert.ok(!ecrits.includes('Jouer !') && !ecrits.includes('Entrée'));
  assert.deepStrictEqual(await page.evaluate(() => [T('corridor.texte.20', ''), T('corridor.texte.16', ''), T('corridor.texte.42', '')]), ['Congrats !', 'Crashed !', '']);
  assert.match(await page.textContent('#aide'), /Default keys: .*Enter to bank your score, P to pause — change them in Options\./);
  await o.clic(...JOUER);
  await page.waitForFunction(MENU_PRET);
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
 * donne à la toile un cadre CARRÉ : la scène en haut, à sa proportion, et
 * dessous la ZONE DU POUCE (« LE DOIGT », scripts/minicorridor-integrer.js) —
 * sa hauteur est celle du tunnel en réduction. On y joue pour de vrai, au
 * doigt, un membre : le serveur REJOUE la partie et retombe sur le même score,
 * ce qui prouve que le doigt passe bien par les entrées que le jeu enregistre.
 */
test('sur un téléphone tenu debout la toile est carrée : la scène en haut, la zone du pouce dessous — une partie au doigt que le serveur rejoue', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  const sid = await inscrire('pouce');
  await imposer(MC);
  const contexte = await navigateur.newContext({ viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true, locale: 'fr-FR' });
  const page = await contexte.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.addInitScript(() => {
    window.__ecrits = new Set();
    const f = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (txt) { window.__ecrits.add(String(txt)); return f.apply(this, arguments); };
  });
  await page.goto(BASE + '/corridor/?sid=' + sid);
  await page.waitForFunction(() => window.MiniCorridor && window.MiniCorridor.etat && window.MiniCorridor.etat().boutons.length >= 2, null, { timeout: 30000 });
  const etat = () => page.evaluate(() => { const e = window.MiniCorridor.etat(); return { scene: e.scene, hauteur: e.hauteur, pad: e.pad, boutons: e.boutons,
    panneau: e.panel && { kind: e.panel.kind, f: e.panel.f }, vaisseau: e.G && { y: e.G.ship.y, flamme: e.G.ship.flamme }, chocs: e.G && e.G.chocs, score: e.G && e.G.score }; });
  const b = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  assert.deepStrictEqual([Math.round(b.x), Math.round(b.w), Math.round(b.h)], [0, 390, 390], 'un carré, d’un bord à l’autre de l’écran');
  assert.ok(b.y >= 0 && b.y + b.h <= 700, 'tout entier à l’écran');
  let e = await etat();
  assert.ok(Math.abs(e.hauteur - 400) < 0.5, 'la scène et la zone du pouce : 400 unités de haut — ' + e.hauteur);
  assert.ok(e.pad && e.pad.haut > 232 && e.pad.bas < e.hauteur && e.pad.bas - e.pad.haut > 100, 'la zone du pouce, sous la scène : ' + JSON.stringify(e.pad));
  assert.deepStrictEqual(e.boutons.map((x) => [x.x, x.y]), [[392.7, 216.5], [292.6, 216.5]], 'les boutons restent dans le bandeau de la scène');
  for (const mot of ['viser', 'viser et accélérer', 'deux doigts : valider la partie']) assert.ok(await page.evaluate((m) => window.__ecrits.has(m), mot), mot);
  // Sans clavier, l'aide ne garde que la moitié « au doigt ».
  assert.deepStrictEqual(await page.$$eval('#aide span', (l) => l.map((x) => [x.className, getComputedStyle(x).display !== 'none'])), [['clavier', false], ['doigt', true]]);

  // Un point de la scène (unités du jeu : la même échelle dans les deux sens) → un point de l'écran.
  const k = b.w / 400;
  const ecran = (sx, sy) => ({ x: b.x + sx * k, y: b.y + sy * k });
  // Une hauteur du tunnel (0 à 200), visée depuis la zone du pouce ; à gauche, ou à droite (accélérer).
  const pouce = (ty, droite) => ecran(droite ? 300 : 100, e.pad.haut + ty / 200 * (e.pad.bas - e.pad.haut));
  const cdp = await contexte.newCDPSession(page);
  const doigts = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((pt, i) => ({ x: pt.x, y: pt.y, id: i })) });
  const taper = (sx, sy) => { const pt = ecran(sx, sy); return page.touchscreen.tap(pt.x, pt.y); };

  // « Options » puis « Retour », au doigt.
  await taper(292.6 - 45, 216.5);
  await page.waitForFunction(OPTIONS_PRET);
  await taper(392.7 - 45, 216.5);
  await page.waitForFunction(MENU_PRET);

  // LA PARTIE (le tunnel part tout droit, à mi-hauteur : on reste bref — voir jouerEtValider).
  await taper(392.7 - 45, 216.5);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'jeu', null, { timeout: 15000 });
  // Le pouce, dans la zone, à mi-hauteur, à gauche : le vaisseau y est déjà — il reste, sans accélérer.
  await doigts('touchStart', [pouce(100)]);
  await attendre(350);
  e = await etat();
  assert.ok(Math.abs(e.vaisseau.y - 100) <= 6 && e.chocs === 0 && !e.vaisseau.flamme, 'le pouce à mi-hauteur tient le vaisseau au milieu du tunnel : ' + JSON.stringify(e.vaisseau));
  // Plus haut, à droite : le vaisseau monte vers lui, et accélère — le score vient.
  await doigts('touchMove', [pouce(84, true)]);
  await page.waitForFunction(() => { const g = window.MiniCorridor.etat().G; return g.ship.y < 96 && g.ship.flamme && g.score > 4; }, null, { timeout: 5000 });
  // Deux doigts : on valide.
  await doigts('touchMove', [pouce(84, true), pouce(120)]);
  await doigts('touchEnd', []);
  await page.waitForFunction(() => { const x = window.MiniCorridor.etat(); return x.panel && x.panel.f >= 5; }, null, { timeout: 30000 });
  e = await etat();
  assert.strictEqual(e.panneau.kind, 'score', 'la partie est validée, pas perdue');
  const score = Math.round(e.score);
  await page.waitForFunction(() => /au classement du jour/.test(document.getElementById('etat').textContent), null, { timeout: 10000 });
  // Le serveur l'a REJOUÉE : même score, partie validée, verdict « ok ».
  const [trace] = await tracesControlees('pouce', 1);
  assert.deepStrictEqual([Number(trace.score), trace.verif.niveau, trace.verif.motifs, trace.verif.details.rejeu.score, trace.verif.details.rejeu.resultat],
    [score, 'ok', [], score, 'valide']);
  assert.deepStrictEqual(erreurs, []);
  await contexte.close();

  // Le même téléphone, COUCHÉ : le format du SWF, sans zone du pouce.
  const couche = await navigateur.newContext({ viewport: { width: 700, height: 390 }, isMobile: true, hasTouch: true, locale: 'fr-FR' });
  const p2 = await couche.newPage();
  await p2.goto(BASE + '/corridor/?invite=1');
  await p2.waitForFunction(() => window.MiniCorridor && window.MiniCorridor.etat && window.MiniCorridor.etat().boutons.length >= 2, null, { timeout: 30000 });
  const f2 = await p2.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(), x = window.MiniCorridor.etat(); return { rapport: r.width / r.height, hauteur: x.hauteur, pad: x.pad }; });
  assert.ok(Math.abs(f2.rapport - 400 / 232) < 0.01 && Math.abs(f2.hauteur - 232) < 0.5 && f2.pad === null, 'couché : ' + JSON.stringify(f2));
  await couche.close();
});

/* ── Le jeu RALENTI ──────────────────────────────────────────────────────── */

/*
 * La triche qu'on soupçonnait : ralentir le jeu pour mieux viser. On la joue
 * pour de vrai — l'horloge de la page tourne au sixième de sa vitesse (ce que
 * fait un « speedhack » au navigateur) — et le joueur ne voit RIEN : classé,
 * sa place sur le panneau, la ligne ordinaire sous le jeu. Le serveur, lui,
 * mesure la partie à SON horloge, et l'admin lit « triche probable ».
 *
 * (Le test reste dans la ligne droite du départ : quelques secondes de jeu.
 * Sur une partie si courte, les marges du contrôle — le réseau, la sortie du
 * vaisseau : treize secondes — absorbent un ralentissement léger, que
 * l'horloge du navigateur trahit quand même : « à vérifier ». Au sixième, la
 * partie dépasse les marges. Sur une vraie partie d'une minute, la moitié de
 * la vitesse suffit à les dépasser.)
 */
test('un jeu ralenti au sixième : le joueur est classé comme d’habitude — l’admin lit « triche probable », partie plus lente que le temps réel', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  const sid = await inscrire('tortue');
  await imposer(MC);
  const contexte = await navigateur.newContext({ viewport: { width: 820, height: 560 }, locale: 'fr-FR' });
  await contexte.addInitScript(() => {
    const k = 1 / 6, vrai = performance.now.bind(performance), p0 = vrai();
    performance.now = () => p0 + (vrai() - p0) * k;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => raf((t) => f(p0 + (t - p0) * k));
  });
  const page = await contexte.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto(BASE + '/corridor/?sid=' + sid);
  await page.waitForFunction(() => window.MiniCorridor && window.MiniCorridor.etat && window.MiniCorridor.etat().boutons.length >= 2, null, { timeout: 30000 });
  const b = await page.evaluate(() => { const r = document.getElementById('cv').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });
  await page.mouse.click(b.x + 350 / 400 * b.w, b.y + 216.5 / 400 * b.w);
  await page.waitForFunction(() => window.MiniCorridor.etat().scene === 'jeu', null, { timeout: 15000 });
  // 5,1 secondes de poussée à l'horloge… 0,85 seconde de jeu : le tunnel est encore tout droit.
  await page.keyboard.down(' ');
  await attendre(5100);
  await page.keyboard.up(' ');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => { const e = window.MiniCorridor.etat(); return e.panel && e.panel.f >= 5; }, null, { timeout: 90000 });
  const fin = await page.evaluate(() => { const e = window.MiniCorridor.etat(); return { kind: e.panel.kind, pos: e.panel.pos, score: Math.round(e.G.score) }; });
  assert.strictEqual(fin.kind, 'score');
  await page.waitForFunction(() => /au classement du jour/.test(document.getElementById('etat').textContent), null, { timeout: 10000 });
  assert.match(await page.textContent('#etat'), new RegExp('^' + fin.score + ' pts — au classement du jour$'), 'rien ne paraît');
  const moi = (await challenge(sid)).games.find((g) => g.game === 'corridor').me;
  assert.strictEqual(moi.score, fin.score, 'le score est enregistré');
  assert.strictEqual(fin.pos, moi.pos + (moi.pos === 1 ? 'er' : 'ème'), 'sa place sur le panneau, comme d’habitude');

  const [trace] = await tracesControlees('tortue', 1);
  const v = trace.verif;
  assert.strictEqual(v.niveau, 'triche_probable', JSON.stringify(v));
  assert.ok(v.motifs.some((m) => /^partie plus lente que le temps réel \(×\d+\.\d\d\)$/.test(m)), v.motifs.join(' | '));
  assert.ok(v.details.rapport > 4, 'le rapport du chronomètre au temps de jeu : ' + v.details.rapport);
  assert.ok(v.motifs.includes('horloge du navigateur plus lente que celle du serveur'), v.motifs.join(' | '));
  assert.deepStrictEqual([v.details.rejeu.score, v.details.rejeu.resultat], [fin.score, 'valide'], 'la partie, elle, se rejoue : seul le temps la trahit');
  assert.ok(v.details.serveurSec > 4 * v.details.jeuSec, JSON.stringify(v.details));
  const a = (await alertes('tortue')).filter((x) => x.type === 'corridor_controle');
  assert.deepStrictEqual(a.map((x) => x.gravite), ['grave']);
  assert.match(a[0].resume, /triche probable : partie plus lente que le temps réel/);
  assert.deepStrictEqual(erreurs, []);
  await contexte.close();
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
  await p.waitForFunction(() => [...document.querySelectorAll('#disques-grid .lbl')].some((x) => x.textContent === 'Mini-Corridor'), null, { timeout: 10000 });
  const noms = await p.$$eval('#disques-grid .lbl', (l) => l.map((x) => x.textContent));
  assert.ok(noms.includes('Mini-Corridor') && noms.includes('Zibal'), 'les deux disques : ' + noms.join(', '));
  assert.match(await p.getAttribute('#disques-grid .fd-item:has-text("Mini-Corridor") img.jaq', 'src'), /disc_jaquette_corridor\.svg/);
  await p.click('#disques-grid .fd-item:has-text("Mini-Corridor")');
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
  assert.strictEqual(jeux.indexOf('Mini-Corridor'), jeux.length - 3, 'Mini-Corridor, juste avant les deux jeux à plusieurs');
  assert.ok(!jeux.includes('Zibal'), 'un jeu à l’essai n’est pas en vitrine');
  const carte = p.locator('#m-grille .m-jeu', { hasText: 'Mini-Corridor' });
  assert.match(await carte.locator('img').getAttribute('src'), /\/images\/m\/corridor\.webp$/);
  assert.ok(await carte.locator('img').evaluate((img) => img.complete && img.naturalWidth === 300), 'la vignette se charge');
  await carte.scrollIntoViewIfNeeded();
  await p.evaluate(() => window.scrollBy(0, 160));
  await p.waitForFunction(() => getComputedStyle([...document.querySelectorAll('#m-grille .m-jeu')].find((j) => /Mini-Corridor/.test(j.textContent))).opacity === '1', null, { timeout: 5000 });
  await carte.click();
  await p.waitForFunction(() => /\/corridor\/\?invite=1$/.test(document.querySelector('#jeu-invite iframe').src), null, { timeout: 10000 });
  assert.deepStrictEqual(erreurs, []);
  await ctx.close();
});
