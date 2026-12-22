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
 *   · À L'ESSAI (décembre 2026 : le jeu n'est pas fini) : ouvert, son disque
 *     est là, on y joue — mais HORS CHALLENGE : ni onglet, ni classement, ni
 *     médaille, ni vitrine sur l'accueil ; le défi du jour se joue pour
 *     s'entraîner. L'admin peut le faire entrer au Challenge : tout le reste
 *     de ce fichier se passe alors comme pour n'importe quel jeu invité ;
 *   · OUVERT D'OFFICE, avec un INTERRUPTEUR : l'admin peut fermer le jeu, qui
 *     n'existe alors plus pour personne — ni page, ni routes, ni onglet au
 *     Challenge, ni disque, ni page au livre des records — sauf par son lien
 *     d'APERÇU ; puis le rouvrir ;
 *   · LE DÉFI DU JOUR : le jeton, le temps borné par l'horloge du serveur, le
 *     plancher, le jeton rendu une seule fois, le tableau (le plus petit temps
 *     d'abord, « 12"100 · sans chute ») ;
 *   · LES MÉDAILLES : à la clôture du jour, le podium de Zibal reçoit les
 *     siennes — kikooz, podium de la veille, fiche — comme tout jeu du
 *     Challenge ; et chaque partie laisse sa trace chez l'admin ;
 *   · LE ROULEMENT : un invité au repos n'a plus d'onglet, son défi ne classe
 *     plus, la page de Mini-Fever le dit ; l'admin choisit la semaine (le
 *     calendrier du lancement, lui, se vérifie jour par jour dans
 *     test/roulement.test.js) ;
 *   · LE VOYANT « joue à Zibal » : allumé par la page, lu par le light et par
 *     le bureau d'époque (main.swf en connaît le nom) ;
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
const zlib = require('node:zlib');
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

// Deux serveurs, tels qu'ils sortent du dépôt : A pour l'état par défaut et
// l'interrupteur (on y ferme le jeu), B pour jouer. Sur B, l'admin fait ENTRER
// Zibal au Challenge (il en est sorti par défaut : un jeu à l'essai) et ferme
// MiniCorridor, l'autre invité à interrupteur (test/corridor.test.js) : restent
// Mini-Fever et Zibal, deux invités pour une place.
//
// QUI EST EN CHALLENGE dépend du JOUR où tourne le test (le calendrier du
// lancement, puis le roulement) : chaque test POSE donc la semaine dont il a
// besoin, par la route de l'admin (`forcer`), au lieu de lire celle du jour.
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
    // Le roulement dort en ligne ; ces tests-ci le font tourner.
    env: Object.assign({}, process.env, { ROULEMENT_INVITES: '1',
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
  [A, B] = await Promise.all([lancer(4391), lancer(4395)]);
  if (B.pret) {
    // (Les autres invités du roulement, ouverts d'office, sont fermés ici :
    // ce serveur-là fait se relayer Zibal et Mini-Fever.)
    await admin(B.base, { fermer: 'corridor' });
    await admin(B.base, { fermer: 'utopiz' });
    await admin(B.base, { challenge: 'zibal', on: true });
  }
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
const MF = 'minifever_arcade', Z = 'zibal_classic';
// La semaine qu'il faut au test : ces invités-là en Challenge, les autres au repos.
const imposer = (base, ...actifs) => admin(base, { forcer: actifs });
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

/* ── Ouvert d'office ; l'interrupteur, l'aperçu ───────────────────────────── */

test('à l’essai : le disque et la page sont là, mais ni onglet, ni classement, ni médaille — jusqu’à ce que l’admin le fasse entrer au Challenge', async (t) => {
  if (!A.pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire(A.base, 'testeuse');
  // Tel qu'il démarre : Zibal est OUVERT — la page, le disque du light.
  assert.strictEqual((await fetch(A.base + '/zibal/')).status, 200, 'la page');
  assert.match(await disques(A.base, sid, true), /u="ziballight"[^>]*>3\nzibal</, 'le disque, pour qui veut l’essayer');
  // …mais HORS CHALLENGE : les pages le savent, et il n'est pas au roulement.
  const inv = await fetch(A.base + '/api/jeux-invites').then(json);
  assert.deepStrictEqual([inv.ouverts, inv.horsChallenge], [['minifever', 'zibal', 'corridor', 'utopiz'], ['zibal']]);
  assert.ok(!inv.actifs.concat(inv.repos).some((x) => x.jeu === 'zibal'), 'ni en Challenge, ni « au repos » : il n’est pas du roulement');
  let etat = await admin(A.base);
  let z = etat.jeux.find((j) => j.jeu === 'zibal');
  assert.deepStrictEqual({ ouvert: z.ouvert, auChallenge: z.auChallenge, horsChallengeParDefaut: z.horsChallengeParDefaut, enChallenge: z.enChallenge, retour: z.retour },
    { ouvert: true, auChallenge: false, horsChallengeParDefaut: true, enChallenge: false, retour: null });
  assert.ok(!etat.semaine.actifs.includes(Z) && !etat.semaine.repos.includes(Z));
  // Pas d'onglet, pas de page au livre des records, pas de pari.
  let c = await ongletZibal(A.base, sid);
  assert.ok(!c.games.some((g) => g.game === 'zibal'), 'pas d’onglet au Challenge');
  assert.ok(!c.invites.repos.some((x) => x.jeu === 'zibal'), 'et pas de « retour le… » : il ne revient pas, il n’y est pas');
  assert.ok(!(await fetch(A.base + '/api/club/records').then(json)).rankings.some((r) => r.id === Z));
  // Le défi du jour se joue pour s'entraîner : rien ne se classe.
  const d = await fetch(A.base + '/api/zibal/defi?sid=' + sid).then(json);
  assert.deepStrictEqual({ ok: d.ok, grottes: d.grottes, classe: d.classe, retour: d.retour, horsChallenge: d.horsChallenge },
    { ok: true, grottes: 3, classe: false, retour: null, horsChallenge: true });
  assert.strictEqual((await poster(A.base, '/api/zibal/partie', { sid })).error, 'repos', 'pas de jeton : pas de score');
  // L'admin ne peut pas l'imposer au roulement tant qu'il n'y est pas entré.
  etat = await admin(A.base, { forcer: [Z] });
  assert.ok(!etat.semaine.actifs.includes(Z) && etat.semaine.programme === null);
  // La page le dit (et son anglais existe).
  const page = fs.readFileSync(path.join(RACINE, 'public/zibal/index.html'), 'utf8');
  assert.match(page, /if \(defi\.horsChallenge\) return T\('zibal\.defi\.sousEssai'/);
  assert.match(page, /T\('zibal\.essai', 'Version expérimentale : le jeu n’est pas terminé\./);
  // L'ADMIN LE FAIT ENTRER : il prend sa place au roulement.
  etat = await admin(A.base, { challenge: 'zibal', on: true });
  z = etat.jeux.find((j) => j.jeu === 'zibal');
  assert.strictEqual(z.auChallenge, true);
  assert.ok((await fetch(A.base + '/api/zibal/defi?sid=' + sid).then(json)).horsChallenge === undefined);
  await imposer(A.base, Z);
  assert.ok((await ongletZibal(A.base, sid)).games.some((g) => g.game === 'zibal'), 'l’onglet');
  assert.strictEqual((await fetch(A.base + '/api/zibal/defi?sid=' + sid).then(json)).classe, true);
  // …et l'en ressort : l'onglet s'en va, la semaine qu'on lui avait donnée aussi.
  etat = await admin(A.base, { challenge: 'zibal', on: false });
  assert.deepStrictEqual([etat.jeux.find((j) => j.jeu === 'zibal').auChallenge, etat.semaine.programme, etat.semaine.actifs.includes(Z)], [false, null, false]);
  assert.ok(!(await ongletZibal(A.base, sid)).games.some((g) => g.game === 'zibal'));
  assert.strictEqual((await admin(A.base, { challenge: 'inconnu', on: true })).error, 'jeu');
});

test('ouvert d’office ; fermé par l’admin : ni page, ni routes, ni onglet, ni disque — sauf par le lien d’aperçu ; puis rouvert', async (t) => {
  if (!A.pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire(A.base, 'grotton');
  // (Pour ce test : Zibal au Challenge, MiniCorridor et Utopiz fermés — deux invités pour une place.)
  await admin(A.base, { fermer: 'corridor' });
  await admin(A.base, { fermer: 'utopiz' });
  await admin(A.base, { challenge: 'zibal', on: true });
  assert.strictEqual((await fetch(A.base + '/zibal/')).status, 200, 'la page');
  assert.deepStrictEqual((await fetch(A.base + '/api/jeux-invites').then(json)).ouverts, ['minifever', 'zibal']);
  assert.strictEqual((await fetch(A.base + '/api/admin/jeux-invites')).status, 403, 'l’admin seul');
  let etat = await admin(A.base);
  let z = etat.jeux.find((j) => j.jeu === 'zibal');
  assert.deepStrictEqual({ aOuvrir: z.aOuvrir, ouvert: z.ouvert, ouvertParDefaut: z.ouvertParDefaut, ouvertLe: z.ouvertLe },
    { aOuvrir: true, ouvert: true, ouvertParDefaut: true, ouvertLe: null });
  assert.strictEqual(etat.semaine.tourne, true, 'deux invités pour une place : ils se relaient');
  etat = await imposer(A.base, MF, Z);
  let c = await ongletZibal(A.base, sid);
  const onglet = c.games.find((g) => g.game === 'zibal');
  assert.ok(onglet && onglet.id === Z && onglet.lowerIsBetter === true && onglet.section === 'C');
  assert.ok(c.games.some((g) => g.game === 'minifever'));
  assert.deepStrictEqual(c.invites.repos, []);
  // Le disque : pour le bureau du light, pas pour celui d'époque.
  assert.match(await disques(A.base, sid, true), /u="ziballight"[^>]*>3\nzibal</);
  assert.doesNotMatch(await disques(A.base, sid, false), /ziballight/, 'le bureau Flash ne le liste pas');
  const livre = (await fetch(A.base + '/api/club/records').then(json)).rankings;
  assert.deepStrictEqual((({ id, game, lowerIsBetter, temps }) => ({ id, game, lowerIsBetter, temps }))(livre.find((r) => r.id === Z)),
    { id: Z, game: 'zibal', lowerIsBetter: true, temps: true }, 'au livre des records, comme un chrono');

  // L'INTERRUPTEUR : fermé, le jeu n'existe plus pour personne.
  etat = await admin(A.base, { fermer: 'zibal' });
  z = etat.jeux.find((j) => j.jeu === 'zibal');
  assert.ok(etat.ok && !z.ouvert && /^\/zibal\/\?apercu=[0-9a-f]+$/.test(z.apercu), 'fermé, avec son lien d’aperçu');
  assert.strictEqual(etat.semaine.tourne, false, 'un seul invité ouvert : plus de roulement');
  assert.strictEqual((await fetch(A.base + '/zibal/')).status, 404, 'la page');
  assert.strictEqual((await fetch(A.base + '/zibal/game.js')).status, 404, 'ses fichiers');
  assert.strictEqual((await fetch(A.base + '/api/zibal/defi')).status, 404, 'ses routes');
  assert.strictEqual((await poster(A.base, '/api/zibal/partie', { sid })).error, 'ferme');
  assert.strictEqual((await poster(A.base, '/api/zibal/score', { sid, temps: 60000 })).error, 'ferme');
  assert.deepStrictEqual((await fetch(A.base + '/api/jeux-invites').then(json)).ouverts, ['minifever']);
  c = await ongletZibal(A.base, sid);
  assert.ok(c.games.some((g) => g.game === 'minifever'), 'Mini-Fever, seul invité ouvert, est au Challenge');
  assert.ok(!c.games.some((g) => g.game === 'zibal'), 'pas d’onglet Zibal');
  assert.doesNotMatch(await disques(A.base, sid, true), /ziballight/, 'pas de disque');
  assert.ok(!(await fetch(A.base + '/api/club/records').then(json)).rankings.some((r) => r.id === Z), 'pas de page au livre');

  // L'aperçu : la clé pose un témoin, et ce navigateur-là voit le jeu.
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

  // Rouvert : il revient pour tout le monde.
  etat = await admin(A.base, { ouvrir: 'zibal' });
  z = etat.jeux.find((j) => j.jeu === 'zibal');
  assert.ok(etat.ok && z.ouvert && /^\d{4}-/.test(z.ouvertLe));
  assert.strictEqual((await fetch(A.base + '/zibal/')).status, 200);
  assert.strictEqual((await admin(A.base, { ouvrir: 'minifever' })).error, 'jeu', 'Mini-Fever n’a pas d’interrupteur : il est ouvert');
});

/* ── Le défi du jour : ce que le serveur accepte ──────────────────────────── */

test('le défi : pas de temps sans jeton, ni plus long que la partie, ni rendu deux fois, ni par un autre', async (t) => {
  if (!B.pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire(B.base, 'chrono');
  await imposer(B.base, Z);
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

test('un temps plausible se classe ; à la clôture du jour il vaut sa médaille, comme tout jeu du Challenge', async (t) => {
  if (!B.pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire(B.base, 'sprinteuse');
  await imposer(B.base, Z);
  // Trop court pour trois grottes : refusé (et le jeton est consommé).
  let p = await poster(B.base, '/api/zibal/partie', { sid });
  assert.strictEqual((await poster(B.base, '/api/zibal/score', { sid, jeton: p.jeton, temps: 3000, morts: 0 })).error, 'temps', 'sous le plancher');
  // Plus long que le temps écoulé depuis le départ : refusé.
  p = await poster(B.base, '/api/zibal/partie', { sid });
  assert.strictEqual((await poster(B.base, '/api/zibal/score', { sid, jeton: p.jeton, temps: 90000, morts: 0 })).error, 'temps', 'plus long que la partie');
  // Une partie « jouée » : treize secondes d'horloge, 12,1 s déclarées.
  p = await poster(B.base, '/api/zibal/partie', { sid });
  await attendre(12600);
  const r = await poster(B.base, '/api/zibal/score', { sid, jeton: p.jeton, temps: 12100, morts: 2, grottes: [4000, 8000, 12100] });
  assert.deepStrictEqual({ ok: r.ok, classe: r.classe, record: r.record, rang: r.rang }, { ok: true, classe: true, record: 12100, rang: 1 });
  assert.strictEqual((await poster(B.base, '/api/zibal/score', { sid, jeton: p.jeton, temps: 12050, morts: 0 })).error, 'jeton_deja_rendu');
  assert.strictEqual((await fetch(B.base + '/api/zibal/defi?sid=' + sid).then(json)).record, 12100);
  // Les portes génériques n'écrivent pas dans ce tableau.
  await fetch(`${B.base}/api/saveScore?sid=${sid}&game=zibal&score=1&rankingId=zibal_classic`).catch(() => null);
  let c = await ongletZibal(B.base, sid);
  let z = c.games.find((g) => g.game === 'zibal');
  assert.strictEqual(z.count, 1);
  assert.deepStrictEqual({ pos: z.scores[0].pos, score: z.scores[0].score, label: z.scores[0].label, moi: z.scores[0].isMe },
    { pos: 1, score: 12100, label: '12"100 · 2 chutes', moi: true });
  const en = await fetch(B.base + '/api/light/challenge?sid=' + sid, { headers: { 'Accept-Language': 'en' } }).then(json);
  assert.match(en.games.find((g) => g.game === 'zibal').scores[0].label, /^12"100 · 2 (falls|chutes)$/);

  // SA FICHE : la ligne de Zibal, un chrono, avec son rang — et le livre des records.
  let fiche = await fetch(`${B.base}/api/light/fiche?sid=${sid}&u=sprinteuse`).then(json);
  assert.deepStrictEqual(fiche.scores.classements.find((x) => x.rk === Z),
    { titre: 'Zibal', jeu: 'zibal', rk: Z, score: 12100, pos: 1, type: 'millisecond' });
  const livre = (await fetch(B.base + '/api/club/records').then(json)).rankings.find((x) => x.id === Z);
  assert.deepStrictEqual(livre.scores.map((x) => [x.user, x.score]), [['sprinteuse', 12100]]);

  // CHAQUE PARTIE LAISSE SA TRACE chez l'admin : les refusées (et pourquoi), la
  // classée — et la tentative par la porte générique, refusée elle aussi
  // (« classement_arbitre » : ce tableau ne s'écrit que par sa route).
  const traces = (await fetch(B.base + '/api/admin/parties-tracees?jeu=zibal&joueur=sprinteuse', { headers: { 'x-admin-key': CLE_ADMIN } }).then(json)).parties;
  assert.deepStrictEqual(traces.map((x) => (x.reponse.error || (x.reponse.updated ? 'classée' : 'ok'))).sort(),
    ['classement_arbitre', 'classée', 'jeton_deja_rendu', 'temps', 'temps']);
  const classee = traces.find((x) => x.reponse.updated);
  assert.deepStrictEqual({ jeu: classee.jeu, rk: classee.ranking_id, score: classee.score, data: classee.data, jeuMs: classee.duree_jeu_ms },
    { jeu: 'zibal', rk: Z, score: 12100, data: '2', jeuMs: 12100 });
  assert.ok(classee.duree_serveur_ms >= 12100, 'la durée du serveur borne le temps déclaré');
  assert.deepStrictEqual(classee.releve, { chutes: { total: 2 }, grottes: { g1: 4000, g2: 8000, g3: 12100 } });

  // LA CLÔTURE DU JOUR (celle de minuit, ici déclenchée par l'admin) : la
  // médaille d'or, ses kikooz, le podium de la veille, la fiche — et un
  // tableau remis à zéro pour le jour neuf.
  const avant = (await fetch(B.base + '/api/light/kikooz?sid=' + sid).then(json)).solde;
  const roll = await poster(B.base, '/api/admin/challenge/roll', {}, { 'x-admin-key': CLE_ADMIN });
  assert.ok(roll.ok && roll.hadScores);
  const medailles = (await fetch(B.base + '/api/admin/challenge/medals', { headers: { 'x-admin-key': CLE_ADMIN } }).then(json)).medals;
  assert.deepStrictEqual(medailles.filter((m) => m.ranking_id === Z).map((m) => [m.username, m.game, m.rank, m.medal]),
    [['sprinteuse', 'zibal', 1, 'or']]);
  assert.strictEqual((await fetch(B.base + '/api/light/kikooz?sid=' + sid).then(json)).solde, avant + 15, 'quinze kikooz pour l’or');
  c = await ongletZibal(B.base, sid);
  z = c.games.find((g) => g.game === 'zibal');
  assert.strictEqual(z.count, 0, 'le tableau repart de zéro');
  assert.deepStrictEqual(z.podium.map((x) => [x.user, x.rank, x.medal]), [['sprinteuse', 1, 'gold']], 'le podium de la veille');
  fiche = await fetch(`${B.base}/api/light/fiche?sid=${sid}&u=sprinteuse`).then(json);
  assert.deepStrictEqual(fiche.scores.medailles.map((m) => m.jeu), ['Zibal'], 'la médaille sur sa fiche : ' + JSON.stringify(fiche.scores.medailles));
  assert.strictEqual(fiche.scores.classements.find((x) => x.rk === Z), undefined);
  assert.strictEqual((await fetch(B.base + '/api/zibal/defi?sid=' + sid).then(json)).record, null);
  // Et les dessins des médailles sont ceux du jeu (tirés d'awards.swf, étiquette « zibal »).
  const LIGHT = fs.readFileSync(path.join(RACINE, 'public/light.html'), 'utf8');
  assert.match(LIGHT, /var MEDAL_ASSET_KEY = \{[^}]*minipixiz: "minipixiz", miniwave: "miniwave", minifever: "minifever",\s*\n\s*zibal: "zibal",[^}]*\};/);
  assert.match(fs.readFileSync(path.join(RACINE, 'public/paris/index.html'), 'utf8'), /var MEDAILLE_JEU = \{[^}]*minifever: 'minifever', zibal: 'zibal',[^}]*\};/);
});

/* ── Le voyant « joue à Zibal » ───────────────────────────────────────────── */

test('le voyant : la page l’allume et l’éteint, le light et le bureau d’époque savent le lire', async (t) => {
  if (!B.pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire(B.base, 'luciole');
  const fiche = () => fetch(`${B.base}/api/light/fiche?sid=${sid}&u=luciole`).then(json);
  const dire = (on) => poster(B.base, '/api/light/jeu-en-cours', { sid, jeu: 'zibal', on: on ? '1' : '0' });
  // (Le voyant se lit sur la socket du joueur : hors ligne, la balise est
  // acceptée et c'est tout — on vérifie ici que le serveur connaît le jeu.)
  assert.deepStrictEqual(await dire(true), { ok: true });
  assert.deepStrictEqual(await dire(false), { ok: true });
  assert.ok((await fiche()).ok !== false);
  const SERVEUR = fs.readFileSync(path.join(RACINE, 'server.js'), 'utf8');
  assert.match(SERVEUR, /\n {2}zibal: {5}15,\n/, 'le code de statut de Zibal');
  // La page prévient au départ d'une partie, éteint au menu, à la fin et à la fermeture.
  const page = fs.readFileSync(path.join(RACINE, 'public/zibal/index.html'), 'utf8');
  for (const motif of [/jeu-en-cours/, /sendBeacon/, /direEnPartie\(true\)/, /direEnPartie\(false\)/, /addEventListener\('pagehide'/]) assert.match(page, motif);
  assert.match(page, /<script src="\/js\/eject-watch\.js" data-jeu="zibal"><\/script>/, 'le battement qui le tient allumé');
  // Le bureau d'époque : main.swf nomme le code 15, et sa feuille d'icônes a l'image.
  const corps = zlib.inflateSync(fs.readFileSync(path.join(RACINE, 'legacy/main.swf')).slice(8));
  const graine = Buffer.concat([Buffer.from([0x96, 14, 0, 0]), Buffer.from('internalList'), Buffer.from([0]),
    Buffer.from([0x4e]), Buffer.from([0x96, 5, 0, 7, 15, 0, 0, 0]), Buffer.from([0x96, 7, 0, 0]), Buffer.from('zibal'), Buffer.from([0, 0x4f])]);
  assert.ok(corps.indexOf(graine) > 0, '_global.StatusMng.internalList[15] = "zibal"');
  const r = spawnSync(process.execPath, [path.join(RACINE, 'scripts/patch-main-statusmng-zibal.js')], { encoding: 'utf8' });
  assert.match(r.stdout, /déjà posé/, 'la rustine est rejouable, et déjà passée : ' + r.stdout + r.stderr);
});

/* ── Le roulement ─────────────────────────────────────────────────────────── */

test('un invité au repos : plus d’onglet, plus de classement, et sa page le dit ; l’admin choisit la semaine', async (t) => {
  if (!B.pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire(B.base, 'relayeur');
  let etat = await admin(B.base);
  assert.strictEqual(etat.semaine.tourne, true);
  // L'admin met Mini-Fever seul cette semaine : Zibal se repose.
  etat = await imposer(B.base, MF);
  assert.deepStrictEqual(etat.semaine.actifs, [MF]);
  assert.strictEqual(etat.semaine.force, true);
  assert.deepStrictEqual([etat.semaine.programme.depuis, etat.semaine.programme.jusqua, etat.semaine.programme.actifs],
    [etat.semaine.lundi, etat.semaine.dimanche, [MF]], 'imposé pour la semaine, du lundi au dimanche');
  const z = etat.jeux.find((j) => j.jeu === 'zibal');
  assert.ok(!z.enChallenge && /^\d{4}-\d{2}-\d{2}$/.test(z.retour), 'au repos, avec son jour de retour');
  assert.strictEqual(new Date(z.retour + 'T12:00:00Z').getUTCDay(), 1, 'le lundi suivant');
  let d = await fetch(B.base + '/api/zibal/defi?sid=' + sid).then(json);
  assert.deepStrictEqual({ classe: d.classe, retour: d.retour }, { classe: false, retour: z.retour });
  assert.strictEqual((await poster(B.base, '/api/zibal/partie', { sid })).error, 'repos');
  let c = await ongletZibal(B.base, sid);
  assert.ok(!c.games.some((g) => g.game === 'zibal'), 'pas d’onglet pour l’invité au repos');
  assert.deepStrictEqual(c.invites.repos.map((x) => [x.jeu, x.retour]), [['zibal', z.retour]]);
  assert.strictEqual((await fetch(B.base + '/api/minifever/bareme').then(json)).repos, undefined);
  // L'inverse : Zibal seul, Mini-Fever se repose — sa page l'apprend par son barème.
  etat = await imposer(B.base, Z);
  const b = await fetch(B.base + '/api/minifever/bareme').then(json);
  assert.ok(b.repos === true && /^\d{4}-\d{2}-\d{2}$/.test(b.retour));
  c = await ongletZibal(B.base, sid);
  assert.ok(c.games.some((g) => g.game === 'zibal') && !c.games.some((g) => g.game === 'minifever'));
  assert.deepStrictEqual(c.invites.repos.map((x) => x.jeu), ['minifever']);
  d = await fetch(B.base + '/api/zibal/defi?sid=' + sid).then(json);
  assert.strictEqual(d.classe, true);
  // Les deux à la fois, le temps d'une semaine (le jour d'un lancement, par exemple).
  etat = await imposer(B.base, MF, Z);
  assert.deepStrictEqual(etat.semaine.actifs, [MF, Z]);
  assert.deepStrictEqual((await ongletZibal(B.base, sid)).invites.repos, []);
  // La main rendue au roulement : plus rien d'imposé ni de programmé.
  etat = await admin(B.base, { forcer: [] });
  assert.deepStrictEqual([etat.semaine.force, etat.semaine.programme], [false, null]);
  assert.ok(etat.semaine.actifs.length >= 1 && etat.semaine.actifs.every((rk) => [MF, Z].includes(rk)));
  // Deux places par semaine pour deux invités : plus de roulement du tout.
  etat = await admin(B.base, { parSemaine: 2 });
  assert.deepStrictEqual([etat.semaine.tourne, etat.semaine.actifs], [false, [MF, Z]]);
  etat = await admin(B.base, { parSemaine: 1 });
  assert.strictEqual(etat.semaine.tourne, true);
  // Un jour passé ne montre l'onglet d'un invité que s'il s'y est joué.
  const hier = (await fetch(B.base + '/api/light/challenge?day=2026-01-05&sid=' + sid).then(json));
  assert.ok(hier.past && !hier.games.some((g) => g.game === 'zibal' || g.game === 'minifever'), 'aucun score ce jour-là : pas d’onglet');
  assert.ok(hier.games.some((g) => g.game === 'kaluga'), 'les jeux d’époque, eux, gardent le leur');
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
  await imposer(B.base, Z);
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
  // Le voyant : allumé au départ, tenu par le battement, éteint à la fin.
  assert.ok(requetes.filter((u) => u.startsWith('/api/light/jeu-en-cours')).length >= 2, 'la balise « je joue », au départ et à la fin');
  assert.ok(requetes.some((u) => u.startsWith('/api/check-ejected?fd=0') && u.includes('game=zibal')), 'le battement');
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
  // (Les onze de la page, et Zibal que le serveur dit ouvert ; fermé par
  // l'admin, il n'y est pas — la carte ne vient que de /api/jeux-invites.)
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

/* ── Les Prunostics ───────────────────────────────────────────────────────── */

test('Prunostics : on ne mise pas sur un invité qui se repose demain, et une mise déjà prise est rendue', () => {
  // (Le règlement vit en base : on tient ici la règle, lue dans le source.)
  const SERVEUR = fs.readFileSync(path.join(RACINE, 'server.js'), 'utf8');
  // À la prise du pari : pour DEMAIN, un invité au repos n'est pas proposé.
  const ouverts = /function jeuxChallengeOuverts\(\) \{[\s\S]*?\n\}/.exec(SERVEUR)[0];
  assert.match(ouverts, /const demain = parisChallengeDemain\(\);/);
  assert.match(ouverts, /!j\.rankings\.every\(\(rk\) => classementAuReposLe\(rk, demain\)\)/);
  // La liste qui sert au RÈGLEMENT et aux libellés, elle, garde un invité au
  // repos (ses paris de la veille se règlent) — seul un invité FERMÉ ou HORS
  // CHALLENGE (un jeu à l'essai) en sort.
  const tous = /function jeuxChallengeParis\(\) \{[\s\S]*?\n\}/.exec(SERVEUR)[0];
  assert.doesNotMatch(tous, /classementAuRepos\(/);
  assert.match(tous, /if \(inv && !inviteAuChallenge\(inv\.jeu\)\) continue;/);
  // Au règlement : un invité sans médaillé ce jour-là se reposait — tout est
  // remboursé, pots compris (sans cela ils partaient à la cagnotte).
  const regler = /async function parisChallengeRegler\(jour, podiums\) \{[\s\S]*?\n\}/.exec(SERVEUR)[0];
  assert.match(regler, /if \(leJeu\.rankings\.every\(\(rk\) => JEUX_INVITES\.some\(\(x\) => x\.classement === rk\) && !\(podiums\[rk\] \|\| \[\]\)\.length\)\) \{\s*\n\s*for \(const p of liste\) decisions\.push\(\{ id: p\.id, statut: 'rembourse', gain: p\.mise \}\);/);
  assert.ok(regler.indexOf("statut: 'rembourse', gain: p.mise });\n      continue;\n    }\n    // Le défi médaille") > 0, 'avant le règlement des pots');
});
