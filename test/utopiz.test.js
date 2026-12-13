/*
 * UTOPIZ (public/utopiz/) — le jeu que Motion Twin n'a jamais sorti, logé
 * dans le light.
 *
 * Les règles ont leur banc (utopizMoteur.test.js), le pont réseau aussi
 * (utopizReseau.test.js). Ici, le vrai serveur (en mémoire) et un vrai
 * Chromium :
 *
 *   · LES FICHIERS : chaque dessin que la page appelle est au dépôt, avec sa
 *     provenance et sa licence ; la jaquette du disque ; le dictionnaire
 *     anglais couvre la page et le code, sans clé morte ;
 *   · JEU À L'ESSAI, FERMÉ PAR DÉFAUT : ni page, ni fichier, ni route, ni
 *     disque, ni salon ; le lien d'aperçu de l'admin ouvre tout cela à qui le
 *     tient — et à lui seul ; « Ouvrir à tous » l'ouvre au parc ; il n'entre
 *     jamais au Challenge (pas de classement tant qu'il est à l'essai) ;
 *   · CONTRE LE ROBOT, au clavier et à la souris : le bloc prévu paraît en
 *     transparence, se retire d'un clic, la base soulève la tour ; l'écran
 *     montre toujours les tours du moteur ; sept manches, le verdict, rejouer,
 *     quitter ; un visiteur sans compte y joue (le salon lui est fermé) ;
 *   · À DEUX, EN LIGNE : un ordinateur et un téléphone tenu debout ; chacun
 *     se voit à gauche ; aucun ne voit le coup de l'autre avant d'avoir rendu
 *     le sien ; une page rechargée retrouve sa partie ; le même état des deux
 *     côtés à la fin ; le défi ; l'abandon ;
 *   · LE TÉLÉPHONE : la planche debout tient dans l'écran, en anglais ;
 *   · DANS LE LIGHT : son disque ouvre son cadre.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const E = require('../public/utopiz/engine.js');

const RACINE = path.join(__dirname, '..');
const PORT = 4471;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE_ADMIN = 'cle-admin-de-test';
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
    lien = path.join(os.tmpdir(), 'fp-utopiz-' + process.pid);
    try { fs.unlinkSync(lien); } catch { /* neuf */ }
    fs.symlinkSync(RACINE, lien);
    racine = lien;
  }
  donnees = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-utopiz-donnees-'));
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
  headers: Object.assign({ 'Content-Type': 'application/json' }, entetes || {}), body: JSON.stringify(corps) });
const admin = (corps) => (corps
  ? poster('/api/admin/jeux-invites', corps, { 'x-admin-key': CLE_ADMIN })
  : fetch(BASE + '/api/admin/jeux-invites', { headers: { 'x-admin-key': CLE_ADMIN } }));
const ficheAdmin = async () => (await admin().then(json)).jeux.find((j) => j.jeu === 'utopiz');
async function inscrire(pseudo) {
  const corps = { username: pseudo, password: 'secret123' };
  await poster('/api/auth/register', corps);
  const j = await poster('/api/auth/login', corps).then(json);
  assert.ok(j.sid, 'session ouverte pour ' + pseudo);
  return j.sid;
}
const code = (chemin, entetes) => fetch(BASE + chemin, { headers: entetes || {}, redirect: 'manual' }).then((r) => r.status);
const disques = (sid, light, entetes) => fetch(`${BASE}/ff/ls?uid=disccollector${light ? '&light=1' : ''}&sid=${sid}`, { headers: entetes || {} }).then((r) => r.text());
const lire = (f) => fs.readFileSync(path.join(RACINE, f), 'utf8');

// Un joueur sur la socket du parc, qui ne garde que les trames <uz>.
class Fil {
  constructor(pseudo, sid) { this.pseudo = pseudo; this.sid = sid; this.recues = []; this.tampon = ''; }
  async ouvrir() {
    this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/`);
    this.ws.binaryType = 'arraybuffer';
    await new Promise((r, j) => { this.ws.onopen = r; this.ws.onerror = j; });
    this.ws.onmessage = (ev) => {
      this.tampon += typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data);
      const parts = this.tampon.split('\0');
      this.tampon = parts.pop();
      for (const p of parts) if (p.trim().startsWith('<uz')) this.recues.push(p.trim());
    };
    this.ws.send(`<k l="${this.pseudo}" s="${this.sid}" />\0`);
    await attendre(400);
    return this;
  }
  uz(attrs) { this.ws.send('<uz ' + Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ') + ' />\0'); }
  async prochaine(e, delai) {
    const depuis = this._lu || 0;
    for (let i = 0; i < (delai || 4000) / 50; i++) {
      for (let k = depuis; k < this.recues.length; k++) {
        if (this.recues[k].startsWith(`<uz e="${e}"`)) { this._lu = k + 1; return this.recues[k]; }
      }
      await attendre(50);
    }
    return null;
  }
  fermer() { try { this.ws.close(); } catch { /* déjà */ } }
}

// La partie telle que la page la tient, et telle qu'elle la montre.
const lireEcran = (p) => p.evaluate(() => {
  const U = window.UTOPIZ_ESSAI, P = U.P;
  return { phase: P.phase, mode: P.mode, moi: P.moi, manche: P.etat ? P.etat.manche : 0, etat: P.etat ? U.E.etatEnTexte(P.etat) : '',
    plan: U.E.planEnTexte(P.plan), prets: P.prets.slice(), tours: U.tours().map((t) => t.join('')),
    miennes: P.etat ? [U.E.tourEnTexte(P.etat.tours[P.moi]), U.E.tourEnTexte(P.etat.tours[1 - P.moi])] : ['', ''] };
});
const enPlan = (p, manche, delai) => p.waitForFunction((n) => {
  const P = window.UTOPIZ_ESSAI.P;
  return P.phase === 'fin' || (P.phase === 'plan' && P.etat.manche === n && !P.prets[P.moi]);
}, manche, { timeout: delai || 20000 });
// Le bouton PRÊT bat en permanence (il appelle le clic) : Playwright ne le
// tient jamais pour « stable ». On clique sans attendre qu'il se fige.
const pretClic = (p) => p.click('#b-pret', { force: true });

/* ── Les fichiers ──────────────────────────────────────────────────────────── */

test('les dessins que la page appelle sont au dépôt, avec leur provenance et leur licence ; la jaquette du disque', () => {
  const page = lire('public/utopiz/index.html'), code_ = lire('public/utopiz/utopiz.js');
  const appeles = new Set();
  for (const m of (page + code_).matchAll(/assets\/([A-Za-z0-9._-]+\.(?:png|jpg|webp))/g)) appeles.add(m[1]);
  // Les blocs et les pastilles sont nommés par morceaux (« bloc-A-0.png »…) : on les ajoute.
  for (const t of ['A', 'S', 'B']) for (const c of [0, 1]) appeles.add(`bloc-${t}-${c}.png`);
  for (const pv of [1, 2, 3]) appeles.add(`bloc-D-${pv}.png`);
  assert.ok(appeles.size >= 25, 'la page appelle ses dessins : ' + appeles.size);
  for (const f of appeles) {
    const fichier = path.join(RACINE, 'public/utopiz/assets', f);
    assert.ok(fs.existsSync(fichier) && fs.statSync(fichier).size > 200, 'dessin manquant : ' + f);
  }
  // Rien d'inutile n'est servi non plus.
  const presents = fs.readdirSync(path.join(RACINE, 'public/utopiz/assets'));
  assert.deepStrictEqual(presents.filter((f) => !appeles.has(f)), [], 'dessins que rien n’appelle');
  // D'où ils viennent, et sous quelle licence.
  const notes = lire('sources/utopiz/NOTES.md');
  assert.match(notes, /CC BY-NC-SA 4\.0/);
  assert.match(notes, /WebGamesArchives/);
  assert.match(page, /Motion Twin/, 'la page crédite le studio');
  assert.match(page, /CC BY-NC-SA/, 'et dit la licence');
  for (const f of ['gfx.swf', 'game.hxml', 'src/Game.hx', 'src/Tower.hx', 'src/Block.hx']) assert.ok(fs.existsSync(path.join(RACINE, 'sources/utopiz', f)), 'source gardée : ' + f);
  // La jaquette, au gabarit de ses voisines.
  const jaquette = lire('public/frutiz/sprites/disc_jaquette_utopiz.svg');
  assert.match(jaquette, /^<svg /);
  assert.match(jaquette, /data:image\/png;base64,/);
  assert.ok(jaquette.length < 60000, 'une jaquette légère : ' + jaquette.length);
});

test('le dictionnaire anglais couvre la page et le code — et ne garde aucune clé morte', () => {
  const dico = lire('public/utopiz/lang/en.js');
  const cles = new Set([...dico.matchAll(/^\s*'(utopiz\.[A-Za-z0-9.]+)'\s*:/gm)].map((m) => m[1]));
  assert.ok(cles.size >= 70, 'un dictionnaire fourni : ' + cles.size);
  const page = lire('public/utopiz/index.html'), js = lire('public/utopiz/utopiz.js');
  const voulues = new Set(), prefixes = new Set();
  for (const m of page.matchAll(/data-i18n(?:-html)?="(utopiz\.[A-Za-z0-9.]+)"/g)) voulues.add(m[1]);
  for (const m of page.matchAll(/data-i18n-attr="[a-z-]+:(utopiz\.[A-Za-z0-9.]+)"/g)) voulues.add(m[1]);
  for (const m of js.matchAll(/T\('(utopiz\.[A-Za-z0-9.]+)'\s*([,+])/g)) (m[2] === '+' ? prefixes : voulues).add(m[1]);
  assert.ok(voulues.size >= 60, 'la page et le code ont des textes : ' + voulues.size);
  assert.deepStrictEqual([...voulues].filter((k) => !cles.has(k)), [], 'clés sans traduction');
  for (const p of prefixes) assert.ok([...cles].some((k) => k.startsWith(p)), 'famille sans traduction : ' + p);
  const mortes = [...cles].filter((k) => !voulues.has(k) && ![...prefixes].some((p) => k.startsWith(p)));
  assert.deepStrictEqual(mortes, [], 'clés que rien n’appelle');
  // Le fil partagé avec Frutisnake (/snake3/reseau.js) dit l'état de la
  // connexion sous ses propres clés : le salon d'Utopiz les traduit aussi.
  const fil = lire('public/snake3/reseau.js');
  const duFil = [...fil.matchAll(/T\('(snake3\.salon\.[A-Za-z]+)'/g)].map((m) => m[1]);
  assert.ok(duFil.length >= 3, 'le fil a ses textes : ' + duFil.join(', '));
  for (const k of duFil) assert.ok(dico.includes("'" + k + "'"), 'texte du fil sans traduction : ' + k);
  // Et le voile d'éjection du disque (eject-watch.js) parle anglais par « widgets ».
  assert.match(page, /FPI18n\.charger\(\['commun', 'widgets', '\/utopiz\/lang\/\{lang\}\.js'\]\)/);
});

/* ── Fermé, à l'aperçu, ouvert ─────────────────────────────────────────────── */

test('à l’essai : fermé par défaut (ni page, ni route, ni disque, ni salon) ; le lien d’aperçu l’ouvre à qui le tient ; l’admin l’ouvre à tous — jamais au Challenge', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const sidA = await inscrire('Clarisse'), sidB = await inscrire('Bertrand');

  // ── Fermé ──
  let fiche = await ficheAdmin();
  assert.strictEqual(fiche.ouvert, false, 'fermé tant que l’admin ne l’a pas ouvert');
  assert.strictEqual(fiche.sansClassement, true);
  assert.strictEqual(fiche.auChallenge, false);
  for (const chemin of ['/utopiz/', '/utopiz/utopiz.js', '/utopiz/engine.js', '/utopiz/assets/socle.png', '/utopiz/lang/en.js', '/api/utopiz/etat', '/api/utopiz/etat?sid=' + sidA]) {
    assert.strictEqual(await code(chemin), 404, chemin + ' ne répond pas tant que le jeu est fermé');
  }
  assert.doesNotMatch(await disques(sidA, true), /utopiz/, 'pas de disque');
  let invites = await fetch(BASE + '/api/jeux-invites').then(json);
  assert.ok(!invites.ouverts.includes('utopiz'));
  const a = await new Fil('Clarisse', sidA).ouvrir();
  a.uz({ a: 'hello' });
  assert.strictEqual(await a.prochaine('err'), '<uz e="err" m="ferme"/>', 'pas de salon');

  // ── L'aperçu de l'admin ──
  assert.match(fiche.apercu, /^\/utopiz\/\?apercu=[0-9a-f]+$/);
  assert.strictEqual(await code('/utopiz/?apercu=mauvaise'), 404, 'une mauvaise clé n’ouvre rien');
  const r = await fetch(BASE + fiche.apercu);
  assert.strictEqual(r.status, 200);
  const temoin = (r.headers.get('set-cookie') || '').split(';')[0];
  assert.match(temoin, /^fp_apercu=[0-9a-f]+$/, 'le lien pose le témoin de l’aperçu');
  const avec = { cookie: temoin };
  for (const chemin of ['/utopiz/', '/utopiz/utopiz.js', '/utopiz/assets/socle.png']) assert.strictEqual(await code(chemin, avec), 200, chemin);
  assert.match(await disques(sidA, true, avec), /u="utopizlight"[^>]*>3\nutopiz</, 'son disque, pour lui');
  assert.doesNotMatch(await disques(sidA, true), /utopiz/, 'pas pour les autres');
  invites = await fetch(BASE + '/api/jeux-invites', { headers: avec }).then(json);
  assert.ok(invites.ouverts.includes('utopiz') && invites.horsChallenge.includes('utopiz'), 'visible, hors Challenge');
  // Un visiteur : le jeu contre le robot, pas de salon.
  assert.deepStrictEqual(await fetch(BASE + '/api/utopiz/etat', { headers: avec }).then(json), { ok: true, user: null });
  // Un membre entré par l'aperçu : le serveur le reconnaît, son salon s'ouvre.
  const moi = await fetch(BASE + '/api/utopiz/etat?sid=' + sidA, { headers: avec }).then(json);
  assert.strictEqual(moi.user, 'clarisse');
  assert.strictEqual(moi.nom, 'Clarisse');
  assert.ok(typeof moi.bouille === 'string' && moi.bouille.length > 10, 'sa bouille : ' + moi.bouille);
  a.uz({ a: 'hello', n: 'Un autre nom', f: 'x' });
  const salon = await a.prochaine('lobby');
  assert.match(salon, /<pl u="clarisse" n="Clarisse" s="idle"/, 'au salon, sous son nom du parc (pas celui que la page dirait)');
  assert.ok(salon.includes('f="' + moi.bouille + '"'), 'et avec sa bouille du parc');
  // Bertrand, lui, n'a pas le lien.
  const b = await new Fil('Bertrand', sidB).ouvrir();
  b.uz({ a: 'hello' });
  assert.strictEqual(await b.prochaine('err'), '<uz e="err" m="ferme"/>');
  // Sans session, la socket ne dit rien du jeu.
  const anonyme = await new Fil('Personne', 'pas-une-session').ouvrir();
  anonyme.uz({ a: 'hello' });
  assert.strictEqual(await anonyme.prochaine('err'), '<uz e="err" m="not-logged"/>');
  anonyme.fermer();

  // ── Jamais au Challenge ──
  assert.strictEqual((await admin({ challenge: 'utopiz', on: true })).status, 400, 'un jeu sans classement n’entre pas au Challenge');
  // ── Ouvert à tous ──
  const ouvert = await admin({ ouvrir: 'utopiz' }).then(json);
  fiche = ouvert.jeux.find((j) => j.jeu === 'utopiz');
  assert.strictEqual(fiche.ouvert, true);
  assert.strictEqual(fiche.auChallenge, false);
  assert.strictEqual(await code('/utopiz/'), 200);
  assert.match(await disques(sidB, true), /u="utopizlight"[^>]*>3\nutopiz</, 'le disque, au light');
  assert.doesNotMatch(await disques(sidB, false), /utopizlight/, 'le bureau Flash ne le liste pas');
  const challenge = await fetch(BASE + '/api/light/challenge?sid=' + sidB).then(json);
  assert.doesNotMatch(JSON.stringify(challenge), /utopiz/i, 'aucun onglet, aucun classement');
  assert.strictEqual((await admin({ forcer: ['utopiz_duel'] }).then(json)).semaine.actifs.includes('utopiz_duel'), false, 'on ne le force pas non plus dans la semaine');
  b.uz({ a: 'hello' });
  assert.match(await b.prochaine('lobby'), /<pl u="bertrand"/, 'le salon s’ouvre à tous');

  // Deux joueurs sur la socket : le secret tient aussi sur le fil.
  a.uz({ a: 'seek' }); await attendre(150); b.uz({ a: 'seek' });
  const da = await a.prochaine('start'), db = await b.prochaine('start');
  assert.match(da, /me="0"/); assert.match(db, /me="1"/);
  a.uz({ a: 'plan', n: 1, p: 'S' });
  assert.strictEqual(await b.prochaine('pret'), '<uz e="pret" j="0"/>');
  await attendre(300);
  assert.ok(!b.recues.some((x) => /p0=|p1=|\bp="/.test(x)), 'Bertrand ne reçoit rien du plan de Clarisse');
  b.uz({ a: 'plan', n: 1, p: 'A' });
  const manche = await a.prochaine('manche');
  assert.match(manche, /n="1" p0="S" p1="A" st="2\|S1\|A1\|4\|2\|"/);
  // Clarisse abandonne : Bertrand l'apprend.
  a.uz({ a: 'part' });
  assert.match(await b.prochaine('end'), /w="1" r="abandon"/);
  a.fermer(); b.fermer();

  // ── Refermé : il disparaît à nouveau ──
  await admin({ fermer: 'utopiz' });
  assert.strictEqual(await code('/utopiz/'), 404);
  assert.doesNotMatch(await disques(sidB, true), /utopiz/);
  await admin({ ouvrir: 'utopiz' });   // (ouvert pour la suite du banc)
});

/* ── Contre le robot ───────────────────────────────────────────────────────── */

test('contre le robot, au clavier et à la souris : le plan en transparence, la base qui soulève, sept manches, le verdict — un visiteur y joue', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  await admin({ ouvrir: 'utopiz' });
  const ctx = await navigateur.newContext({ viewport: { width: 900, height: 700 }, locale: 'fr-FR' });
  const p = await ctx.newPage();
  const erreurs = [], appels = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') erreurs.push('console : ' + m.text()); });
  p.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) appels.push(u.pathname); });
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE + '/utopiz/?vite=0.03');
  await p.waitForSelector('#menu:not([hidden])');
  assert.strictEqual(await p.getAttribute('#jeu', 'data-format'), 'paysage');
  // Un visiteur : le robot, pas le salon.
  assert.ok(await p.isDisabled('#b-salon'));
  assert.match(await p.textContent('#menu-note'), /membres connectés/);
  // Les règles se lisent avant de jouer.
  await p.click('#b-regles');
  await p.waitForSelector('#regles:not([hidden])');
  assert.match(await p.textContent('#regles'), /sept manches/i);
  await p.click('#b-regles-fermer');

  await p.click('[data-niveau="0"]');
  await enPlan(p, 1);
  assert.strictEqual((await p.textContent('#nom-0')).trim(), 'Vous');
  assert.strictEqual((await p.textContent('#nom-1')).trim(), 'Robot apprenti');
  // Face à face : le visage de gauche (le joueur) est retourné en miroir, celui de droite (le robot) non.
  assert.deepStrictEqual(await p.evaluate(() => [0, 1].map((c) => getComputedStyle(document.querySelector('#cadre-' + c + ' .visage > *')).transform)),
    ['matrix(-1, 0, 0, 1, 0, 0)', 'none']);
  assert.strictEqual(await p.locator('#voyants i').count(), 7, 'sept manches, sept voyants');
  assert.match(await p.textContent('#annonce'), /Manche 1 sur 7/);
  assert.strictEqual(await p.textContent('#bourse'), 'Actions : 1 · Jetons : 2');

  // ── Manche 1 : un bloc prévu paraît en transparence ; un clic le retire ──
  await p.click('.carte[data-t="D"]');
  let e = await lireEcran(p);
  assert.strictEqual(e.plan, 'D');
  assert.strictEqual(e.tours[0], 'D3?', 'la Défense prévue, en transparence');
  assert.strictEqual(await p.textContent('#bourse'), 'Actions : 0 · Jetons : 1');
  assert.ok(await p.isDisabled('.carte[data-t="S"]'), 'plus d’action : les cartes se grisent');
  assert.strictEqual(await p.textContent('#cadre-0 .jetons'), '1', 'le cadre montre ce qu’il reste');
  await p.click('#blocs-0 .bloc.fantome');
  e = await lireEcran(p);
  assert.strictEqual(e.plan + '/' + e.tours[0], '/', 'retiré');
  // L'Attaque coûte les deux jetons.
  await p.keyboard.press('1');
  assert.strictEqual((await lireEcran(p)).plan, 'A');
  assert.strictEqual(await p.textContent('#bourse'), 'Actions : 0 · Jetons : 0');
  await p.click('#b-annuler');
  // Au clavier : 3 = Ravitaillement, Retour arrière le retire, Entrée = PRÊT.
  await p.keyboard.press('3');
  assert.strictEqual((await lireEcran(p)).tours[0], 'S1?');
  await p.keyboard.press('Backspace');
  assert.strictEqual((await lireEcran(p)).plan, '');
  await p.keyboard.press('3');
  await p.keyboard.press('Enter');
  await enPlan(p, 2);
  e = await lireEcran(p);
  assert.strictEqual(e.miennes[0], 'S1', 'le Ravitaillement est posé');
  assert.deepStrictEqual(e.tours, e.miennes, 'l’écran montre les tours du moteur');
  assert.strictEqual(await p.textContent('#cadre-0 .hauteur'), '1');

  // ── Manche 2 : « À la base » soulève la tour ──
  await p.click('#ou [data-pose="bas"]');
  await p.click('.carte[data-t="D"]');
  e = await lireEcran(p);
  assert.strictEqual(e.plan, 'd', 'une pose à la base');
  assert.strictEqual(e.tours[0], 'D3?S1', 'la Défense prévue SOUS le Ravitaillement, qui est déjà soulevé');
  const hauteurs = await p.$$eval('#blocs-0 .bloc', (l) => l.map((x) => Math.round(x.getBoundingClientRect().top)));
  assert.ok(hauteurs[1] < hauteurs[0], 'le Ravitaillement est au-dessus : ' + hauteurs.join(', '));
  await pretClic(p);
  await enPlan(p, 3);
  e = await lireEcran(p);
  assert.match(e.miennes[0], /^D[23]S1$|^D[23]$|^S1$/, 'la base est posée (et a pu encaisser) : ' + e.miennes[0]);
  assert.deepStrictEqual(e.tours, e.miennes);

  // ── Les manches suivantes : ce qu'on peut s'offrir, jusqu'au verdict ──
  for (let m = 3; m <= 7; m++) {
    await enPlan(p, m);
    e = await lireEcran(p);
    assert.strictEqual(e.manche, m);
    assert.deepStrictEqual(e.tours, e.miennes, 'manche ' + m + ' : l’écran montre les tours du moteur');
    for (const touche of ['2', '4', '2', '2']) await p.keyboard.press(touche);
    await p.keyboard.press('Enter');
  }
  await p.waitForSelector('#fin:not([hidden])', { timeout: 20000 });
  e = await lireEcran(p);
  const fin = E.etatDepuisTexte(e.etat);
  assert.ok(fin.finie && fin.manche === 7, 'la partie s’arrête à la septième manche : ' + e.etat);
  const titre = (await p.textContent('#fin-titre')).trim();
  assert.strictEqual(titre, fin.gagnant === 0 ? 'Victoire !' : fin.gagnant === 1 ? 'Défaite' : 'Partie nulle');
  assert.strictEqual(await p.textContent('#fin-h-0'), String(fin.tours[0].length));
  assert.strictEqual(await p.textContent('#fin-h-1'), String(fin.tours[1].length));
  assert.ok((await p.textContent('#fin-raison')).trim().length > 8, 'le verdict dit pourquoi');
  assert.strictEqual(await p.locator('#voyants i.fait').count(), 7);

  // Rejouer : une partie neuve. Quitter : le menu.
  await p.click('#b-rejouer');
  await enPlan(p, 1);
  e = await lireEcran(p);
  assert.strictEqual(e.etat, E.etatEnTexte(E.nouvellePartie()));
  assert.deepStrictEqual(e.tours, ['', '']);
  await p.click('#b-quitter');
  await p.waitForSelector('#menu:not([hidden])');
  assert.strictEqual((await lireEcran(p)).phase, 'menu');
  // Le jeu contre le robot se passe du serveur : la page n'a demandé que de
  // quoi dessiner une bouille (les variantes d'accessoires, publiques).
  assert.deepStrictEqual([...new Set(appels)].filter((a) => a !== '/api/light/variantes'), [], 'aucune route de session ni de partie');
  assert.deepStrictEqual(erreurs, []);
  await ctx.close();
});

/* ── À deux, en ligne ──────────────────────────────────────────────────────── */

test('à deux en ligne, un ordinateur et un téléphone : chacun se voit à gauche, le coup de l’autre reste caché, le même état à la fin ; puis l’abandon', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  await admin({ ouvrir: 'utopiz' });
  const sids = [await inscrire('Odile'), await inscrire('Marius')];
  const erreurs = [], pages = [], ctxs = [];
  const formats = [{ viewport: { width: 900, height: 700 }, locale: 'fr-FR' },
    { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, locale: 'fr-FR' }];
  for (let i = 0; i < 2; i++) {
    const ctx = await navigateur.newContext(formats[i]);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push('J' + i + ' ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error') erreurs.push('J' + i + ' console : ' + m.text()); });
    p.on('dialog', (d) => d.accept());
    await p.goto(BASE + '/utopiz/?vite=0.03&sid=' + sids[i]);
    await p.waitForFunction(() => !document.getElementById('b-salon').disabled, null, { timeout: 15000 });
    // (sid-discret.js : la session ne reste pas dans l'adresse)
    assert.doesNotMatch(p.url(), /sid=/, 'la session quitte la barre d’adresse');
    await p.click('#b-salon');
    await p.waitForSelector('#salon:not([hidden])');
    pages.push(p); ctxs.push(ctx);
  }
  assert.strictEqual(await pages[1].getAttribute('#jeu', 'data-format'), 'portrait');
  // Chacun voit l'autre au salon.
  await pages[0].waitForFunction(() => /Marius/.test(document.getElementById('salon-liste').textContent), null, { timeout: 10000 });
  await pages[1].waitForFunction(() => /Odile/.test(document.getElementById('salon-liste').textContent), null, { timeout: 10000 });
  await pages[0].click('#b-chercher');
  await pages[1].waitForFunction(() => /cherche un adversaire/.test(document.getElementById('salon-liste').textContent), null, { timeout: 10000 });
  await pages[0].waitForFunction(() => document.getElementById('b-chercher').textContent.trim() === 'Annuler la recherche', null, { timeout: 10000 });
  await pages[1].click('#b-chercher');
  for (const p of pages) await p.waitForFunction(() => window.UTOPIZ_ESSAI.P.mode === 'ligne' && window.UTOPIZ_ESSAI.P.phase === 'plan', null, { timeout: 10000 });
  let e = await Promise.all(pages.map(lireEcran));
  assert.deepStrictEqual(e.map((x) => x.moi), [0, 1]);
  // Chacun est à gauche chez lui, sous son nom ; l'autre à droite.
  assert.deepStrictEqual([(await pages[0].textContent('#nom-0')).trim(), (await pages[0].textContent('#nom-1')).trim()], ['Odile', 'Marius']);
  assert.deepStrictEqual([(await pages[1].textContent('#nom-0')).trim(), (await pages[1].textContent('#nom-1')).trim()], ['Marius', 'Odile']);
  // Chez chacun, sa propre bouille (à gauche) est en miroir : elle regarde l'adversaire.
  for (const p of pages) {
    assert.deepStrictEqual(await p.evaluate(() => [0, 1].map((c) => { const v = document.querySelector('#cadre-' + c + ' .visage > canvas'); return v ? getComputedStyle(v).transform : 'pas de bouille'; })),
      ['matrix(-1, 0, 0, 1, 0, 0)', 'none']);
  }

  // ── Manche 1 : Odile prépare une Attaque et se dit prête ; Marius n'en voit rien ──
  await pages[0].click('.carte[data-t="A"]');
  await pretClic(pages[0]);
  await pages[1].waitForFunction(() => window.UTOPIZ_ESSAI.P.prets[0] === true, null, { timeout: 8000 });
  e = await Promise.all(pages.map(lireEcran));
  assert.strictEqual(e[0].tours[0], 'A1?', 'chez elle, son canon prévu');
  assert.deepStrictEqual(e[1].tours, ['', ''], 'chez lui, rien : ni bloc ni transparence');
  assert.ok(await pages[1].evaluate(() => document.querySelector('#cadre-1 .pret').classList.contains('oui')), 'il sait seulement qu’elle est prête');
  assert.match(await pages[0].textContent('#annonce'), /En attente de l’adversaire/);
  assert.ok(await pages[0].isDisabled('.carte[data-t="D"]'), 'prête : son plan est figé');
  // Marius pose un Ravitaillement — au doigt.
  await pages[1].tap('.carte[data-t="S"]');
  await pages[1].tap('#cadre-0 .pret');       // le bouton PRÊT du cadre vaut celui de la barre
  for (const p of pages) await enPlan(p, 2);
  e = await Promise.all(pages.map(lireEcran));
  assert.strictEqual(e[0].etat, '2|A1|S1|2|4|');
  assert.strictEqual(e[1].etat, e[0].etat, 'le même état des deux côtés');
  assert.deepStrictEqual(e[0].tours, ['A1', 'S1'], 'chez Odile : sa tour à gauche');
  assert.deepStrictEqual(e[1].tours, ['S1', 'A1'], 'chez Marius : la sienne à gauche');

  // ── Marius recharge sa page en pleine partie : il la retrouve, sans rien toucher ──
  await pages[1].reload();
  await pages[1].waitForFunction(() => window.UTOPIZ_ESSAI && window.UTOPIZ_ESSAI.P.mode === 'ligne' && window.UTOPIZ_ESSAI.P.phase === 'plan', null, { timeout: 15000 });
  e = await Promise.all(pages.map(lireEcran));
  assert.strictEqual(e[1].etat, '2|A1|S1|2|4|', 'l’état entier lui est rendu');
  assert.strictEqual(e[1].moi, 1);
  assert.deepStrictEqual(e[1].tours, ['S1', 'A1']);
  assert.deepStrictEqual([(await pages[1].textContent('#nom-0')).trim(), (await pages[1].textContent('#nom-1')).trim()], ['Marius', 'Odile']);
  assert.ok(await pages[1].isHidden('#menu') && await pages[1].isHidden('#salon'), 'ni menu ni salon : la partie');

  // ── Les manches suivantes : chacun ce qu'il peut, jusqu'au bout ──
  const gouts = [['A', 'D', 'B', 'S'], ['D', 'S', 'A', 'B']];
  for (let m = 2; m <= 7; m++) {
    for (let i = 0; i < 2; i++) {
      const p = pages[i];
      await enPlan(p, m);
      if ((await lireEcran(p)).phase === 'fin') continue;
      for (let k = 0; k < 4; k++) {
        const carte = p.locator('.carte[data-t="' + gouts[i][(m + k) % 4] + '"]');
        if (await carte.isEnabled()) await carte.click();
      }
      if (i === 0) await p.keyboard.press('Enter'); else await pretClic(p);
    }
    // Après chaque manche, les deux écrans disent la même chose.
    for (const p of pages) await p.waitForFunction((n) => { const P = window.UTOPIZ_ESSAI.P; return P.phase === 'fin' || (P.phase === 'plan' && P.etat.manche === n + 1); }, m, { timeout: 20000 });
    e = await Promise.all(pages.map(lireEcran));
    assert.strictEqual(e[1].etat, e[0].etat, 'manche ' + m);
    assert.deepStrictEqual(e[0].tours, e[0].miennes); assert.deepStrictEqual(e[1].tours, e[1].miennes);
  }
  for (const p of pages) await p.waitForSelector('#fin:not([hidden])', { timeout: 20000 });
  e = await Promise.all(pages.map(lireEcran));
  const fin = E.etatDepuisTexte(e[0].etat);
  assert.ok(fin.finie && fin.manche === 7);
  const titres = await Promise.all(pages.map((p) => p.textContent('#fin-titre').then((x) => x.trim())));
  assert.deepStrictEqual(titres, fin.gagnant === 0 ? ['Victoire !', 'Défaite'] : fin.gagnant === 1 ? ['Défaite', 'Victoire !'] : ['Partie nulle', 'Partie nulle']);
  // Le tableau de fin : sa hauteur à gauche, chez chacun.
  assert.strictEqual(await pages[0].textContent('#fin-h-0'), String(fin.tours[0].length));
  assert.strictEqual(await pages[1].textContent('#fin-h-0'), String(fin.tours[1].length));
  // Le téléphone : la planche debout tient dans l'écran, sans défilement.
  const tel = await pages[1].evaluate(() => { const r = document.getElementById('jeu').getBoundingClientRect(); return { l: Math.round(r.width), h: Math.round(r.height), dedans: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, defile: document.documentElement.scrollWidth > innerWidth + 1 }; });
  assert.ok(tel.dedans && !tel.defile, 'la planche tient dans le téléphone : ' + JSON.stringify(tel));

  // ── Retour au salon, une deuxième partie par DÉFI — et l'abandon ──
  for (const p of pages) { await p.click('#b-rejouer'); await p.waitForSelector('#salon:not([hidden])'); }
  await pages[1].waitForFunction(() => [...document.querySelectorAll('#salon-liste .joueur')].some((l) => /Odile/.test(l.textContent) && !l.querySelector('button').disabled), null, { timeout: 10000 });
  await pages[1].click('#salon-liste .joueur:has-text("Odile") button');
  for (const p of pages) await p.waitForFunction(() => window.UTOPIZ_ESSAI.P.mode === 'ligne' && window.UTOPIZ_ESSAI.P.phase === 'plan' && window.UTOPIZ_ESSAI.P.etat.manche === 1, null, { timeout: 10000 });
  e = await Promise.all(pages.map(lireEcran));
  assert.deepStrictEqual(e.map((x) => x.moi), [1, 0], 'le défieur tient la première tour');
  await pages[0].click('#b-quitter');           // « Abandonner la partie ? » — oui
  for (const p of pages) await p.waitForSelector('#fin:not([hidden])', { timeout: 10000 });
  assert.strictEqual((await pages[0].textContent('#fin-titre')).trim(), 'Défaite');
  assert.strictEqual((await pages[0].textContent('#fin-raison')).trim(), 'Vous avez abandonné.');
  assert.strictEqual((await pages[1].textContent('#fin-titre')).trim(), 'Victoire !');
  assert.strictEqual((await pages[1].textContent('#fin-raison')).trim(), 'Votre adversaire a abandonné.');
  assert.deepStrictEqual(erreurs, []);
  for (const c of ctxs) await c.close();
});

/* ── Le téléphone, en anglais ; le light ───────────────────────────────────── */

test('sur un téléphone, en anglais : la planche debout, tout traduit ; au light : son disque ouvre son cadre', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  await admin({ ouvrir: 'utopiz' });
  const erreurs = [];
  // ── En anglais ──
  let ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-US' });
  let p = await ctx.newPage();
  p.on('pageerror', (e) => erreurs.push(e.message));
  await p.goto(BASE + '/utopiz/?vite=0.03');
  await p.waitForSelector('#menu:not([hidden])');
  await p.waitForFunction(() => document.querySelector('[data-niveau="0"]').textContent.trim() === 'Apprentice', null, { timeout: 10000 });
  assert.strictEqual(await p.getAttribute('#jeu', 'data-format'), 'portrait');
  await p.tap('[data-niveau="2"]');
  await enPlan(p, 1);
  assert.strictEqual((await p.textContent('#nom-1')).trim(), 'Architect robot');
  assert.match(await p.textContent('#annonce'), /Round 1 of 7/);
  assert.strictEqual(await p.textContent('#bourse'), 'Actions: 1 · Tokens: 2');
  assert.deepStrictEqual(await p.$$eval('.carte b', (l) => l.map((x) => x.textContent)), ['Attack', 'Defense', 'Supply', 'Builder']);
  // Rien de français ne reste à l'écran.
  const textes = await p.evaluate(() => [...document.querySelectorAll('#barre, #menu, #regles, #salon, #fin, #b-quitter')].map((x) => x.textContent).join(' '));
  assert.doesNotMatch(textes, /Manche|Jeton|Prêt|sommet|Quitter|Rejouer|Défense|Ravitaillement/);
  // Les quatre cartes tiennent côte à côte, et rien ne déborde.
  const cartes = await p.$$eval('.carte', (l) => l.map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.top)]; }));
  assert.ok(cartes.every((c) => c[0] >= 0 && c[1] <= 390), 'les cartes dans l’écran : ' + JSON.stringify(cartes));
  assert.ok(cartes.every((c) => c[2] === cartes[0][2]), 'sur une ligne');
  const noms = await p.$$eval('.nom', (l) => l.map((x) => { const r = x.getBoundingClientRect(); return r.width > 20 && r.left >= 0 && r.right <= 390 && r.top >= 0; }));
  assert.deepStrictEqual(noms, [true, true], 'les deux noms se lisent');
  await p.tap('.carte[data-t="D"]');
  await p.tap('#b-pret', { force: true });
  await enPlan(p, 2);
  assert.match((await lireEcran(p)).miennes[0], /^D[23]$/);
  assert.deepStrictEqual(erreurs, []);
  await ctx.close();

  // ── Le light ──
  const sid = await inscrire('Passagere');
  ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-FR' });
  p = await ctx.newPage();
  p.on('pageerror', (e) => erreurs.push(e.message));
  await p.goto(BASE + '/light?sid=' + sid);
  await p.waitForFunction(() => document.querySelector('#home-pseudo') && document.querySelector('#home-pseudo').textContent !== '…', null, { timeout: 20000 });
  for (let i = 0; i < 20; i++) {
    if (await p.isVisible('#fb-editor-valider')) { await p.click('#fb-editor-valider'); await p.waitForSelector('#fb-editor-valider', { state: 'hidden', timeout: 10000 }); break; }
    await attendre(250);
  }
  await p.click('.home-tile[data-go="disques"]');
  await p.waitForSelector('#disques-sheet.show');
  await p.waitForFunction(() => [...document.querySelectorAll('#disques-grid .lbl')].some((x) => x.textContent === 'Utopiz'), null, { timeout: 10000 });
  assert.match(await p.getAttribute('#disques-grid .fd-item:has-text("Utopiz") img.jaq', 'src'), /disc_jaquette_utopiz\.svg/);
  await p.click('#disques-grid .fd-item:has-text("Utopiz")');
  await p.waitForFunction(() => /\/utopiz\/\?sid=/.test(document.querySelector('#utopiz-frame').src || ''), null, { timeout: 10000 });
  assert.ok(await p.evaluate(() => document.querySelector('#utopiz-panel').classList.contains('active')));
  const cadre = await (async () => { for (let i = 0; i < 80; i++) { const f = p.frames().find((x) => /\/utopiz\//.test(x.url())); if (f) return f; await attendre(250); } })();
  await cadre.waitForFunction(() => window.UTOPIZ_ESSAI && !document.getElementById('menu').hidden && !document.getElementById('b-salon').disabled, null, { timeout: 30000 });
  // Dans son cadre, sur un téléphone debout : la planche debout, entière.
  const planche = await cadre.evaluate(() => { const r = document.getElementById('jeu').getBoundingClientRect(); return { format: document.getElementById('jeu').dataset.format, dedans: r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, l: Math.round(r.width) }; });
  assert.strictEqual(planche.format, 'portrait');
  assert.ok(planche.dedans && planche.l > 300, 'la planche dans le cadre : ' + JSON.stringify(planche));
  assert.deepStrictEqual(erreurs, []);
  await ctx.close();

  // Fermé par l'admin : le disque quitte le light.
  await admin({ fermer: 'utopiz' });
  ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-FR' });
  p = await ctx.newPage();
  await p.goto(BASE + '/light?sid=' + sid);
  await p.waitForFunction(() => document.querySelector('#home-pseudo') && document.querySelector('#home-pseudo').textContent !== '…', null, { timeout: 20000 });
  await p.click('.home-tile[data-go="disques"]');
  await p.waitForSelector('#disques-sheet.show');
  await p.waitForFunction(() => document.querySelectorAll('#disques-grid .lbl').length >= 5, null, { timeout: 10000 });
  await attendre(500);
  const restants = await p.$$eval('#disques-grid .lbl', (l) => l.map((x) => x.textContent));
  assert.ok(!restants.includes('Utopiz'), 'plus de disque : ' + restants.join(', '));
  await ctx.close();
  await admin({ ouvrir: 'utopiz' });
});
