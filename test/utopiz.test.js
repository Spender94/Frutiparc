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
 *   · OUVERT D'OFFICE, AU CHALLENGE : la page, ses fichiers, ses routes, son
 *     disque et son salon pour tous ; refermé par l'admin, plus rien — sauf
 *     pour qui tient le lien d'aperçu ;
 *   · LE DÉFI DU JOUR, que le serveur tient (le plan du robot ne sort pas
 *     avant le dévoilement) : seule une victoire marque, 100 points par étage
 *     d'avance et 10 par point de vie ; la meilleure du jour ; la ligne du
 *     classement ; au repos, pas de défi ; à l'écran, le bouton du menu, la
 *     partie reprise après un rechargement, la fin qui dit les points ;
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
    // Le roulement dort en ligne ; ces tests-ci le font tourner.
    env: Object.assign({}, process.env, { ROULEMENT_INVITES: '1',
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

test('les dessins que la page appelle sont au dépôt, avec leur provenance et leur licence ; la jaquette du disque, les médailles, le voyant, la vignette d’accueil', () => {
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
  assert.match(jaquette, /data:image\/webp;base64,/);
  assert.ok(jaquette.length < 60000, 'une jaquette légère : ' + jaquette.length);
  // Ce qu'il faut à un jeu du Challenge (scripts/make-utopiz-medailles.js), aux
  // gabarits de ses voisins : des PNG carrés de 103 et 88 px, une vignette WebP.
  const taillePng = (f) => { const b = fs.readFileSync(path.join(RACINE, f)); assert.strictEqual(b.toString('latin1', 1, 4), 'PNG', f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  for (const m of ['gold', 'silver', 'bronze']) assert.deepStrictEqual(taillePng(`public/fb/medal_${m}_utopiz.png`), [103, 103], m);
  assert.deepStrictEqual(taillePng('public/fb/voyant_utopiz.png'), [88, 88]);
  const vignette = fs.readFileSync(path.join(RACINE, 'public/images/m/utopiz.webp'));
  assert.strictEqual(vignette.toString('latin1', 8, 12), 'WEBP');
  assert.match(notes, /make-utopiz-medailles\.js/, 'les notes disent d’où ils viennent');
  // Les médailles dessinées à la main : leurs originaux (304 px) sont gardés
  // HORS de public/ — rien ne les appelle —, et l'adresse des réductions porte
  // sa version, sans quoi le cache garderait l'ancienne tour gravée.
  for (const m of ['or', 'argent', 'bronze']) {
    assert.deepStrictEqual(taillePng(`sources/utopiz/medailles/utopiz-${m}-relief.png`), [304, 304], 'original ' + m);
  }
  assert.match(lire('scripts/make-utopiz-medailles.js'), /sources\/utopiz\/medailles/, 'le script part des originaux');
  const light = lire('public/light.html'), paris = lire('public/paris/index.html');
  assert.match(light, /var MEDAILLE_VERSION = \{[^}]*utopiz: 2[^}]*\};/);
  assert.match(paris, /var MEDAILLE_VERSION = \{[^}]*utopiz: 2[^}]*\};/);
  assert.match(light, /'\.png' \+ versionMedaille\(ak\)/, 'le podium des scores passe par la version');
  assert.match(light, /"\.png" \+ versionMedaille\(cle\)/, 'la fiche aussi');
  assert.match(paris, /'\.png' \+ \(MEDAILLE_VERSION\[k\]/, 'et la page des paris');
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

test('ouvert d’office et au Challenge : page, routes, disque et salon pour tous ; refermé par l’admin, il disparaît — l’aperçu le rouvre à qui le tient', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const sidA = await inscrire('Clarisse'), sidB = await inscrire('Bertrand');

  // ── Ouvert d'office, au roulement du Challenge ──
  let fiche = await ficheAdmin();
  assert.deepStrictEqual([fiche.ouvert, fiche.ouvertParDefaut, fiche.sansClassement, fiche.auChallenge, fiche.classement],
    [true, true, false, true, 'utopiz_classic']);
  for (const chemin of ['/utopiz/', '/utopiz/utopiz.js', '/utopiz/engine.js', '/utopiz/assets/socle.png', '/utopiz/lang/en.js', '/api/utopiz/etat']) {
    assert.strictEqual(await code(chemin), 200, chemin);
  }
  assert.match(await disques(sidA, true), /u="utopizlight"[^>]*>3\nutopiz</, 'le disque, au light');
  assert.doesNotMatch(await disques(sidA, false), /utopizlight/, 'le bureau Flash ne le liste pas');
  const invites = await fetch(BASE + '/api/jeux-invites').then(json);
  assert.ok(invites.ouverts.includes('utopiz') && !invites.horsChallenge.includes('utopiz'), 'ouvert, au Challenge');
  // Un visiteur : le jeu contre le robot, ni salon ni défi.
  assert.deepStrictEqual(await fetch(BASE + '/api/utopiz/etat').then(json), { ok: true, user: null, defi: {} });
  // Un membre : le serveur le reconnaît (son nom, sa bouille du parc).
  const moi = await fetch(BASE + '/api/utopiz/etat?sid=' + sidA).then(json);
  assert.deepStrictEqual([moi.user, moi.nom, moi.enPartie], ['clarisse', 'Clarisse', false]);
  assert.ok(typeof moi.bouille === 'string' && moi.bouille.length > 10, 'sa bouille : ' + moi.bouille);
  const a = await new Fil('Clarisse', sidA).ouvrir();
  a.uz({ a: 'hello', n: 'Un autre nom', f: 'x' });
  const salon = await a.prochaine('lobby');
  assert.match(salon, /<pl u="clarisse" n="Clarisse" s="idle"/, 'au salon, sous son nom du parc (pas celui que la page dirait)');
  assert.ok(salon.includes('f="' + moi.bouille + '"'), 'et avec sa bouille du parc');
  // Sans session, la socket ne dit rien du jeu.
  const anonyme = await new Fil('Personne', 'pas-une-session').ouvrir();
  anonyme.uz({ a: 'hello' });
  assert.strictEqual(await anonyme.prochaine('err'), '<uz e="err" m="not-logged"/>');
  anonyme.fermer();

  // Deux joueurs sur la socket : le secret tient aussi sur le fil.
  const b = await new Fil('Bertrand', sidB).ouvrir();
  b.uz({ a: 'hello' });
  assert.match(await b.prochaine('lobby'), /<pl u="bertrand"/);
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

  // ── Refermé par l'admin : il disparaît (page, routes, disque, onglet) ──
  fiche = (await admin({ fermer: 'utopiz' }).then(json)).jeux.find((j) => j.jeu === 'utopiz');
  assert.strictEqual(fiche.ouvert, false);
  for (const chemin of ['/utopiz/', '/utopiz/utopiz.js', '/api/utopiz/etat?sid=' + sidA]) assert.strictEqual(await code(chemin), 404, chemin);
  assert.strictEqual((await poster('/api/utopiz/defi/partie', { sid: sidA })).status, 404, 'pas de défi');
  assert.doesNotMatch(await disques(sidA, true), /utopiz/);
  assert.doesNotMatch(JSON.stringify(await fetch(BASE + '/api/light/challenge?sid=' + sidA).then(json)), /utopiz/i, 'ni onglet ni classement');
  const c = await new Fil('Clarisse', sidA).ouvrir();
  c.uz({ a: 'hello' });
  assert.strictEqual(await c.prochaine('err'), '<uz e="err" m="ferme"/>', 'pas de salon');
  c.fermer();
  // L'aperçu de l'admin le rouvre à qui tient le lien — et à lui seul.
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
  await admin({ ouvrir: 'utopiz' });   // (ouvert pour la suite du banc)
  assert.strictEqual(await code('/utopiz/'), 200);
});

/* ── Le défi du jour ───────────────────────────────────────────────────────── */

test('le défi du jour : le serveur tient la partie et le robot ; seule une victoire marque (100 par étage d’avance, 10 par point de vie), la meilleure du jour ; au repos, pas de défi', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const Bot = require('../public/utopiz/bot.js');
  const sid = await inscrire('Batisseuse');
  const imposer = (...actifs) => admin({ forcer: actifs });
  await imposer('utopiz_classic');              // la semaine qu'il faut au banc
  const defi = () => fetch(BASE + '/api/utopiz/etat?sid=' + sid).then(json).then((d) => d.defi);
  assert.deepStrictEqual(await defi(), { classe: true });
  assert.deepStrictEqual(await poster('/api/utopiz/defi/partie', {}).then(json), { ok: false, error: 'session' });

  // ── Une partie, et ce que le serveur en dit ──
  const p = await poster('/api/utopiz/defi/partie', { sid }).then(json);
  assert.deepStrictEqual(Object.keys(p).sort(), ['etat', 'g', 'n', 'ok', 'st'], 'rien du plan du robot');
  assert.deepStrictEqual([p.ok, p.n, p.st], [true, 1, E.etatEnTexte(E.nouvellePartie())]);
  assert.deepStrictEqual((await defi()).enCours, true, 'une partie en cours');
  // Une page rechargée la reprend ; une autre partie la remplace.
  const reprise = await poster('/api/utopiz/defi/partie', { sid, reprendre: 1 }).then(json);
  assert.deepStrictEqual([reprise.repris, reprise.g, reprise.st], [true, p.g, p.st]);
  // Un plan pour une autre manche : rien ne se joue, l'état revient.
  assert.deepStrictEqual(await poster('/api/utopiz/defi/plan', { sid, g: p.g, n: 3, p: 'D' }).then(json),
    { ok: false, error: 'manche', g: p.g, n: 1, st: p.st });
  // Un plan que le moteur refuse (deux canons : quatre jetons) vaut « je passe ».
  const m1 = await poster('/api/utopiz/defi/plan', { sid, g: p.g, n: 1, p: 'AA' }).then(json);
  assert.deepStrictEqual([m1.ok, m1.jouee, m1.p0, m1.n], [true, 1, '', 2]);
  // Le robot a joué ce qu'il a joué : l'écran rejoue les deux plans, au même état.
  assert.strictEqual(E.etatEnTexte(E.resoudre(E.nouvellePartie(), [[], E.planDepuisTexte(m1.p1)]).etat), m1.st);
  const autre = await poster('/api/utopiz/defi/partie', { sid }).then(json);
  assert.notStrictEqual(autre.g, p.g);
  assert.deepStrictEqual(await poster('/api/utopiz/defi/plan', { sid, g: p.g, n: 2, p: '' }).then(json), { ok: false, error: 'partie' }, 'la partie d’avant est abandonnée');

  // ── Des parties jusqu'à une victoire et une défaite (le joueur : le robot de la page, à fond) ──
  const jouer = async (g) => {
    let etat = E.nouvellePartie(), r;
    do {
      r = await poster('/api/utopiz/defi/plan', { sid, g, n: etat.manche, p: E.planEnTexte(Bot.choisir(etat, 0, 1)) }).then(json);
      assert.ok(r.ok, JSON.stringify(r));
      etat = E.resoudre(etat, [E.planDepuisTexte(r.p0), E.planDepuisTexte(r.p1)]).etat;
      assert.strictEqual(E.etatEnTexte(etat), r.st, 'les deux plans rejoués donnent l’état du serveur');
    } while (!r.fin);
    return { etat, fin: r.fin };
  };
  let g = autre.g, meilleur = 0;
  const vu = { victoire: null, autre: null };
  for (let k = 0; k < 40 && !(vu.victoire && vu.autre); k++) {
    if (k) g = (await poster('/api/utopiz/defi/partie', { sid }).then(json)).g;
    const { etat, fin } = await jouer(g);
    const h0 = etat.tours[0].length, h1 = etat.tours[1].length;
    assert.strictEqual(fin.gagnant, etat.gagnant);
    if (etat.gagnant !== 0) {
      assert.deepStrictEqual(fin, { gagnant: etat.gagnant, raison: E.departager(etat).raison, score: 0 }, 'une défaite, une nulle : rien');
      vu.autre = vu.autre || etat;
      continue;
    }
    const points = 100 * (h0 - h1) + 10 * E.pvDe(etat, 0);
    assert.strictEqual(fin.score, points, `${h0} étages contre ${h1}, ${E.pvDe(etat, 0)} points de vie`);
    // Classée si elle bat la meilleure du jour ; le record reste la meilleure.
    const avant = meilleur;
    meilleur = Math.max(meilleur, points);
    assert.deepStrictEqual([fin.classe, fin.record, fin.rang], [points > avant, meilleur, 1]);
    if (points > avant) vu.victoire = { points, h0, h1 };
  }
  assert.ok(vu.victoire && vu.autre, 'une victoire et une défaite en quarante parties');
  assert.deepStrictEqual(await defi(), { classe: true, record: meilleur });
  // Au classement du jour : les points, et les deux hauteurs.
  const ligne = (await fetch(BASE + '/api/light/challenge?sid=' + sid).then(json)).games.find((x) => x.id === 'utopiz_classic');
  assert.deepStrictEqual([ligne.name, ligne.section, ligne.count, ligne.scores[0].user, ligne.scores[0].score], ['Utopiz', 'C', 1, 'Batisseuse', meilleur]);
  assert.match(ligne.scores[0].label, new RegExp(`^${meilleur} · ${vu.victoire.h0} étages contre ${vu.victoire.h1}$`));
  const anglais = (await fetch(BASE + '/api/light/challenge?lang=en').then(json)).games.find((x) => x.id === 'utopiz_classic');
  assert.match(anglais.scores[0].label, / · \d+ floors to \d+$/);
  // Les portes génériques n'écrivent pas dans ce tableau.
  await fetch(`${BASE}/api/saveScore?sid=${sid}&game=utopiz&score=99999&rankingId=utopiz_classic`).catch(() => null);
  assert.strictEqual((await defi()).record, meilleur);
  // La trace de l'admin : chaque partie finie, classée ou non.
  const traces = (await fetch(BASE + '/api/admin/parties-tracees?jeu=utopiz', { headers: { 'x-admin-key': CLE_ADMIN } }).then(json)).parties;
  assert.ok(traces.some((x) => x.ranking_id === 'utopiz_classic' && x.reponse.updated && x.score === meilleur), 'la partie classée');
  assert.ok(traces.some((x) => x.reponse.sansScore && x.score === 0), 'une partie sans score');

  // ── Au repos (MiniCorridor seul cette semaine) : pas de défi ──
  await imposer('corridor_classic');
  const repos = await poster('/api/utopiz/defi/partie', { sid }).then(json);
  assert.deepStrictEqual([repos.ok, repos.error, repos.etat.classe], [false, 'repos', false]);
  assert.strictEqual((await defi()).classe, false);
  await admin({ forcer: [] });
});

test('le défi du jour, à l’écran : le bouton du menu (pas pour un visiteur), la partie jouée par le serveur, reprise après un rechargement, la fin qui dit les points', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  if (!navigateur) return t.skip('Chromium absent');
  await admin({ forcer: ['utopiz_classic'] });
  const sid = await inscrire('Maconne');
  const ctx = await navigateur.newContext({ viewport: { width: 900, height: 700 }, locale: 'fr-FR' });
  const p = await ctx.newPage();
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') erreurs.push('console : ' + m.text()); });
  // Un visiteur : pas de défi.
  await p.goto(BASE + '/utopiz/');
  await p.waitForSelector('#menu:not([hidden])');
  await attendre(400);
  assert.ok(await p.isHidden('#defi'), 'pas de défi sans compte');
  // Un membre : le bouton doré, et sa règle.
  await p.goto(`${BASE}/utopiz/?sid=${sid}&vite=0.03`);
  await p.waitForSelector('#defi:not([hidden])');
  assert.strictEqual((await p.textContent('#b-defi')).trim(), "Défier l'Architecte");
  assert.match(await p.textContent('#defi-note'), /100 points par étage d’avance/);
  assert.match(await p.textContent('#regles'), /Le défi du jour/);
  await p.click('#b-defi');
  await enPlan(p, 1);
  assert.strictEqual((await p.textContent('#nom-1')).trim(), 'Robot architecte');
  assert.strictEqual((await lireEcran(p)).mode, 'defi');
  // Deux manches : un mur, puis on passe — c'est le serveur qui les joue.
  await p.keyboard.press('2'); await p.keyboard.press('Enter');
  await enPlan(p, 2);
  await p.keyboard.press('Enter');
  await enPlan(p, 3);
  const avant = await lireEcran(p);
  assert.match(avant.miennes[0], /^D/, 'mon mur est posé');
  // La page rechargée retrouve la partie, au même état.
  await p.reload();
  await p.waitForFunction(() => window.UTOPIZ_ESSAI && window.UTOPIZ_ESSAI.P.mode === 'defi' && window.UTOPIZ_ESSAI.P.phase === 'plan');
  await p.evaluate(() => window.UTOPIZ_ESSAI.vitesse(0.03));
  assert.strictEqual((await lireEcran(p)).etat, avant.etat, 'reprise où elle en était');
  // Le reste à passer : le robot gagne, ou c'est nul — rien ne marque.
  for (let m = 3; m <= 7; m++) {
    await enPlan(p, m, 30000);
    if ((await lireEcran(p)).phase === 'fin') break;
    await p.keyboard.press('Enter');
  }
  await p.waitForSelector('#fin:not([hidden])', { timeout: 30000 });
  assert.match(await p.textContent('#fin-defi'), /^Défi du jour : seule une victoire marque des points\.$/);
  assert.strictEqual((await p.textContent('#b-rejouer')).trim(), 'Rejouer');
  await p.click('#b-fin-menu');
  await p.waitForSelector('#menu:not([hidden])');
  assert.deepStrictEqual(erreurs, []);
  await ctx.close();
  await admin({ forcer: [] });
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
