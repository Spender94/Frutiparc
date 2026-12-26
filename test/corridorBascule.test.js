'use strict';
/*
 * LE RETOUR DU MODE CLASSIQUE AU CHALLENGE DE MINI-CORRIDOR (26 décembre 2026 au soir).
 * La bascule du matin (le classement du jour au mode challenge de la cartouche) est défaite :
 *   · le mode challenge de la cartouche est retiré : une partie de ce mode n'écrit plus rien ;
 *   · le mode classique entre au classement du jour `corridor_classic`, joué sur la cartouche
 *     comme sur la version en ligne, qui classe de nouveau ;
 *   · les scores entrés au classement depuis la bascule (13 h) en sortent, une fois.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3991;
const BASE = `http://127.0.0.1:${PORT}`;
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-bascule-'));
const FICHIER = path.join(DONNEES, 'corridor-records.json');
const enTable = () => (fs.existsSync(FICHIER) ? JSON.parse(fs.readFileSync(FICHIER, 'utf8')) : {});
// Au tableau quand le retour arrive : un score du matin de la bascule (mode classique, il reste),
// et un score d'après 13 h (mode challenge de la cartouche : il sort).
fs.writeFileSync(path.join(DONNEES, 'scores.json'), JSON.stringify({ users: {
  joueur: { corridor_classic: { score: 4321, data: '2', updatedAt: '2026-12-26T09:30:00.000Z' }, swapou_challenge: { score: 777, data: '', updatedAt: '2026-12-26T15:00:00.000Z' } },
  tardif: { corridor_classic: { score: 9999, data: '0', updatedAt: '2026-12-26T12:00:00.000Z' } },
} }));

const C2 = require(path.join(ROOT, 'sources', 'minicorridor2', 'src', 'core.js'));
function partie2(seed, mode, pilote) {
  const S = C2.create(seed, mode), tm = [], inp = [];
  for (let i = 0; i < 20000 && !S.done; i++) { const k = pilote(i); tm.push(10000); inp.push(k.toString(32)); C2.step(S, 10000, k); }
  const sec = +(tm.length / 24).toFixed(3);
  return { score: S.finalScore, fin: S.done, stats: { game: C2.R.GAME, rules: C2.R.RULES, seed, mode: S.mode, hits: S.hits, frames: tm.length,
    simTime: sec, clientTime: sec, maxDt: 42, pauses: 0, pauseTime: 0, replay: { tm, inp: inp.join('') } } };
}
const challenge = (seed, n) => partie2(seed, 'challenge', (i) => (i < 72 + n ? 4 : 5));
function classique(seed) {
  for (const n of [100, 90, 85, 80, 78, 76, 74]) { const p = partie2(seed, 'classique', (i) => (i < n ? 4 : 8)); if (p.fin === 'valide' && p.score > 0) return p; }
  throw new Error('pas de partie classique validée sur ce tunnel');
}
function deuxChallenges(seed) {
  const l = [0, 20, 40, 60, 80].map((n) => challenge(seed, n)).filter((p) => p.fin === 'fin' && p.score > 0 && p.stats.simTime < 11).sort((a, b) => a.score - b.score);
  assert.ok(l.length >= 2 && l[l.length - 1].score > l[0].score, 'deux parties de challenge distinctes sur ce tunnel');
  return [l[0], l[l.length - 1]];
}
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const laisserJouer = (p) => attendre(Math.max(0, Math.round(p.stats.simTime * 1000) - 3500));

let proc = null;
before(async () => {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATABASE_URL: '', ESSAI_LOCAL: '1', ADMIN_KEY: 'cle-bascule', XMLSOCKET_PORT: '5991', FRUTISCORE_PORT: '5992', FRUTI_DATA_DIR: DONNEES });
  delete env.CORRIDOR_ANCIEN_CLASSEMENT;
  proc = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: 'ignore', env });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(BASE + '/light')).ok) return; } catch { /* pas prêt */ }
    await attendre(250);
  }
  throw new Error('serveur indisponible');
});
after(() => {
  if (proc) proc.kill('SIGKILL');
  try { fs.rmSync(DONNEES, { recursive: true, force: true }); } catch { /* déjà parti */ }
});

let hote = 0;
const poster = (route, corps) => fetch(BASE + route, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.3.' + (++hote) }, body: JSON.stringify(corps),
}).then((r) => r.json());
const sids = {};
// Plus personne n’est servi d’office (26 décembre 2026) : comme n’importe quel joueur, les comptes de ces essais
// ont la console et les cartouches parce qu'ils les ont — ici, données par l'admin à leur inscription.
const EQUIPES = new Set();
async function equiper(username) {
  if (!/^(sykka|kobbs|kasparov|lama1)$/i.test(username) || EQUIPES.has(username)) return;
  EQUIPES.add(username);
  for (const feature of ['miniFrusion', 'cartoucheCorridor', 'cartoucheZibal', 'cartouchePoulpi', 'cartoucheCostomate']) {
    const r = await fetch(BASE + '/api/admin/users/' + username.toLowerCase() + '/game-feature', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': 'cle-bascule' }, body: JSON.stringify({ feature, owned: true }),
    });
    assert.equal(r.status, 200, feature + ' donnée à ' + username);
  }
}
async function connecter(username) {
  if (sids[username]) return sids[username];
  const compte = { username, password: 'essai-local-1' };
  await poster('/api/auth/register', compte);
  const { sid } = await poster('/api/auth/login', compte);
  assert.ok(sid, username + ' est connecté');
  await equiper(username);
  return (sids[username] = sid);
}
const depart = (sid) => poster('/api/corridor2/partie', { sid });
const rendre = (sid, jeton, score, stats) => poster('/api/corridor2/score', { sid, jeton, score, stats });
async function tableau(sid) {
  const r = await fetch(`${BASE}/api/light/fiche?sid=${encodeURIComponent(sid)}&u=sykka`).then((x) => x.json());
  return (r.scores && r.scores.jour || r.scores && r.scores.lignes || []);
}
const scores = () => JSON.parse(fs.readFileSync(path.join(DONNEES, 'scores.json'), 'utf8')).users;

test('les scores entrés depuis la bascule (26 décembre, 13 h) sortent du classement — une seule fois', async () => {
  const s = scores();
  assert.equal(s.joueur.corridor_classic.score, 4321, 'un score d’avant 13 h reste');
  assert.equal(s.joueur.swapou_challenge.score, 777, 'les autres classements ne sont pas touchés');
  assert.equal(s.tardif.corridor_classic, undefined, 'un score d’après 13 h sort');
  assert.ok(fs.existsSync(path.join(DONNEES, 'corridor-retour-classique.json')), 'la marque : pas deux fois');
  // … et il ne devient le record classique de personne.
  assert.equal(enTable().tardif, undefined);
  assert.equal(enTable().joueur.classique.score, 4321, 'le record classique : le meilleur d’avant');
  // Le code : avant de lire les scores, et la marque en base.
  const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'), DB = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
  assert.match(SRV, /const CORRIDOR_CLASSIQUE_EST_LE_CLASSEMENT = true;/);
  assert.match(SRV, /const CORRIDOR_BASCULE_DEPUIS = '2026-12-26T12:00:00\.000Z';/, '13 h, heure de Paris');
  assert.ok(SRV.indexOf('await corridorRetourClassique().catch((e) => console.error(\'[CORRIDOR] retour du classique NON FAIT') < SRV.indexOf('const allScores = await db.loadAllScores();'),
    'avant la lecture des scores');
  assert.ok(SRV.indexOf('await corridorRetourClassique().catch((e) => console.error(\'[CORRIDOR] retour du classique NON FAIT') > 0);
  assert.match(SRV, /if \(await db\.getAppState\('corridor_retour_classique'\)\) return null;/);
  const F = DB.slice(DB.indexOf('async function corridorRetourClassique'), DB.indexOf('async function corridorRecordsReprendre'));
  assert.match(F, /DELETE FROM scores WHERE ranking_id = \$1 AND updated_at >= \$2::timestamptz/);
  assert.match(F, /DELETE FROM challenge_score_archive WHERE ranking_id = \$1 AND day_key >= \$3 AND updated_at >= \$2::timestamptz/);
  assert.match(F, /FROM parties_tracees t/, 'le meilleur d’avant 13 h se relit dans les parties tracées');
  assert.match(F, /t\.fin < \$2::timestamptz AND t\.score > 0/);
  assert.match(F, /await client\.query\('ROLLBACK'\)/);
});

test('le mode classique de la cartouche entre au classement du jour ; son mode challenge n’écrit plus rien', async () => {
  const sykka = await connecter('Sykka');
  // LE MODE CLASSIQUE : son record, et le classement du jour.
  let d = await depart(sykka);
  const c = classique(d.graine);
  await laisserJouer(c);
  let r = await rendre(sykka, d.jeton, c.score, c.stats);
  assert.deepEqual([r.ok, r.mode, r.record, r.classe, r.recordJour], [true, 'classique', true, true, c.score]);
  assert.ok(r.rang >= 1, 'un rang au tableau du jour : ' + r.rang);
  assert.equal(enTable().sykka.classique.score, c.score);
  // LE MODE CHALLENGE, retiré : refusé, ni record ni classement.
  d = await depart(sykka);
  const [p] = deuxChallenges(d.graine);
  await laisserJouer(p);
  r = await rendre(sykka, d.jeton, p.score, p.stats);
  assert.deepEqual([r.ok, r.error], [false, 'mode']);
  assert.equal(enTable().sykka.challenge, undefined, 'pas de record du mode challenge');
  // Un score gonflé ne se reproduit pas : ni record, ni classement.
  d = await depart(sykka);
  await laisserJouer(c);
  r = await rendre(sykka, d.jeton, c.score + 5000, c.stats);
  assert.deepEqual([r.record, r.classe], [false, undefined]);
  await attendre(300);
  assert.equal(scores().sykka.corridor_classic.score, c.score, 'au livre : la partie classique de Sykka');
});

test('la version en ligne classe de nouveau ; le menu de la cartouche n’a plus qu’un mode, nommé challenge', async () => {
  const joueur = await connecter('joueur');
  const etat = await fetch(`${BASE}/api/corridor/etat?sid=${joueur}`).then((r) => r.json());
  assert.deepEqual([etat.ok, etat.classe, etat.cartouche, etat.record], [true, true, undefined, 4321]);
  const p = await poster('/api/corridor/partie', { sid: joueur });
  assert.equal(p.ok, true, 'un jeton : la partie compte');
  // Le menu de la cartouche, retouché sans toucher aux fichiers de l'auteur.
  const page = fs.readFileSync(path.join(ROOT, 'sources/minicorridor2/page-parc.html'), 'utf8');
  assert.match(page, /var ancien = document\.querySelector\('#mini-corridor-2 \.mc2-home \.mw-btn\[data-act="play"\]'\);\s+if \(ancien\) ancien\.remove\(\);/);
  assert.match(page, /if \(nom\) nom\.textContent = 'challenge';/);
  assert.match(page, /return r && r\.ok && r\.rang \? r\.rang : null;/, 'le rang du jour est rendu au jeu');
  const jeu = fs.readFileSync(path.join(ROOT, 'sources/minicorridor2/src/game.js'), 'utf8');
  assert.match(jeu, /data-act="play" data-page="1"/, 'le bouton que la page retire existe bien dans le jeu');
  assert.match(jeu, /data-act="classic" data-page="2"/);
  // L'aide, les touches et l'aperçu sont ceux du mode qui reste.
  assert.match(page, /Chaque contact avec une paroi retire 100 points\./);
  assert.match(page, /Validez votre partie pour enregistrer votre score/);
  assert.doesNotMatch(page, /multiplicateur|Au troisième/);
  assert.match(page, /var bouclier = document\.querySelector\('#mini-corridor-2 \.mc2-key\[data-key="shield"\]'\);\s+if \(bouclier && bouclier\.parentNode\) bouclier\.parentNode\.remove\(\);/);
  assert.match(jeu, /data-key="shield"/, 'la touche que la page retire existe bien dans le jeu');
  assert.match(jeu, /class="mc2-rules"/);
  // L'aperçu de l'onglet Affichage : servi « en classique » (le score seul), le fichier de l'auteur intact.
  assert.ok(jeu.includes('hudLeft({ hits: 0, shield: 0, shieldUsed: false }, 1234,'), 'le passage substitué existe dans le jeu');
  assert.match(jeu, /if \(S\.classic\) \{ if \(SET\.pos !== 'vaisseau'\) albaDraw\(fmtScore\(score\)/, 'en classique, le jeu ne dessine que le score');
  const sykka2 = await connecter('Sykka');
  const servi = await fetch(`${BASE}/corridor2/src/game.js?sid=${sykka2}`);
  assert.equal(servi.status, 200);
  assert.match(servi.headers.get('content-type'), /javascript/);
  const texte = await servi.text();
  assert.ok(texte.includes('hudLeft({ classic: true, hits: 0, shield: 0, shieldUsed: false }, 1234,'));
  assert.equal(texte.length, jeu.length + 'classic: true, '.length, 'rien d’autre n’a changé');
  assert.equal((await fetch(`${BASE}/corridor2/src/game.js?sid=${joueur}`)).status, 404, 'fermé à qui n’a pas la cartouche');
  // La carte : une seule ligne, « mode challenge », qui montre le record du classique.
  const FC = fs.readFileSync(path.join(ROOT, 'fruticard.js'), 'utf8');
  assert.match(FC, /record\('mode challenge', c\.\$classique, c\.\$classiqueShip, c\.\$classiqueLe\)/);
  assert.doesNotMatch(FC, /c\.\$challengeShip/);
  // Les routes de la cartouche restent fermées à qui ne l'a pas.
  assert.equal((await fetch(BASE + '/api/corridor2/partie', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sid: joueur }) })).status, 404);
});
