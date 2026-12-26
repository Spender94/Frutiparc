'use strict';
/*
 * LA BASCULE DE MINI-CORRIDOR (26 décembre 2026) : le classement du jour
 * `corridor_classic` est celui du mode CHALLENGE de la cartouche. Le mode
 * classique de la cartouche ne classe pas ; l'ancienne version en ligne se
 * joue toujours mais ne classe plus, et le dit. Les scores déjà au tableau
 * le jour de la bascule y restent.
 * (L'avant-bascule, CORRIDOR_ANCIEN_CLASSEMENT=1, est joué par corridor.test.js
 * et corridorRecords.test.js.)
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
// Un score de l'ancienne version, déjà au tableau du jour quand la bascule arrive.
fs.writeFileSync(path.join(DONNEES, 'scores.json'), JSON.stringify({ users: {
  joueur: { corridor_classic: { score: 4321, data: '2', updatedAt: new Date().toISOString() } },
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

test('le mode Challenge de la cartouche entre au classement du jour ; le classique n’y entre pas', async () => {
  const sykka = await connecter('Sykka'), kobbs = await connecter('Kobbs');
  let d = await depart(sykka);
  const [p, mieux] = deuxChallenges(d.graine);
  await laisserJouer(p);
  let r = await rendre(sykka, d.jeton, p.score, p.stats);
  assert.deepEqual([r.ok, r.mode, r.record, r.classe, r.recordJour], [true, 'challenge', true, true, p.score]);
  assert.ok(r.rang >= 1, 'un rang au tableau du jour : ' + r.rang);
  // Kobbs fait mieux : il passe devant ; Sykka rejoue moins bien, son meilleur du jour reste.
  d = await depart(kobbs);
  await laisserJouer(mieux);
  const rk = await rendre(kobbs, d.jeton, mieux.score, mieux.stats);
  assert.equal(rk.classe, true);
  assert.ok(rk.rang < r.rang || mieux.score < 4321, 'Kobbs devant Sykka');
  d = await depart(sykka);
  await laisserJouer(p);
  r = await rendre(sykka, d.jeton, p.score, p.stats);
  assert.deepEqual([r.classe, r.recordJour, r.record], [false, p.score, false], 'le tableau garde le meilleur');
  // LE MODE CLASSIQUE : son record, pas de classement.
  d = await depart(sykka);
  const c = classique(d.graine);
  r = await rendre(sykka, d.jeton, c.score, c.stats);
  assert.deepEqual([r.ok, r.mode, r.classe, r.rang], [true, 'classique', undefined, undefined]);
  assert.equal(enTable().sykka.classique.score, c.score);
  assert.equal(enTable().sykka.challenge.score, p.score);
  // Un score gonflé ne se reproduit pas : ni record, ni classement.
  d = await depart(sykka);
  await laisserJouer(mieux);
  r = await rendre(sykka, d.jeton, mieux.score + 5000, mieux.stats);
  assert.deepEqual([r.ok, r.record, r.classe], [true, false, undefined]);
  await attendre(300);
  const s = scores();
  assert.equal(s.sykka.corridor_classic.score, p.score, 'au livre : le meilleur de Sykka');
  assert.equal(s.kobbs.corridor_classic.score, mieux.score);
  // LES SCORES DÉJÀ AU TABLEAU ce jour-là y restent, et ne deviennent le record classique de personne.
  assert.equal(s.joueur.corridor_classic.score, 4321, 'le score d’avant la bascule n’est pas effacé');
  assert.equal(enTable().joueur, undefined, 'la reprise ne lit plus les scores en place');
});

test('l’ancienne version se joue toujours, mais ne classe plus — et le dit', async () => {
  const joueur = await connecter('joueur'), sykka = await connecter('Sykka');
  const etat = await fetch(`${BASE}/api/corridor/etat?sid=${joueur}`).then((r) => r.json());
  assert.deepEqual([etat.ok, etat.classe, etat.cartouche, etat.record], [true, false, true, null]);
  assert.ok(etat.graine, 'le tunnel du jour est toujours donné');
  const p = await poster('/api/corridor/partie', { sid: joueur });
  assert.deepEqual([p.ok, p.error], [false, 'repos'], 'pas de jeton : la partie se joue hors classement');
  assert.equal((await poster('/api/corridor/score', { sid: joueur, jeton: 'x', score: 9000, chocs: 0, duree: 1000 })).error, 'repos');
  assert.deepEqual(await fetch(`${BASE}/api/corridor/rang?score=9000`).then((r) => r.json()), { ok: true, rang: 0 });
  assert.equal(scores().joueur.corridor_classic.score, 4321);
  // La page le dit, dans les deux langues.
  const page = fs.readFileSync(path.join(ROOT, 'public/corridor/index.html'), 'utf8');
  assert.match(page, /if \(etat && etat\.cartouche\) return T\('corridor\.surCartouche', 'Cette version ne classe plus : le classement du jour se joue en mode Challenge, sur la cartouche Mini-Corridor'\);/);
  assert.match(fs.readFileSync(path.join(ROOT, 'public/corridor/lang/en.js'), 'utf8'), /'corridor\.surCartouche': /);
  // Et la page de la cartouche rend au jeu le rang du jour.
  assert.match(fs.readFileSync(path.join(ROOT, 'sources/minicorridor2/page-parc.html'), 'utf8'), /return r && r\.ok && r\.rang \? r\.rang : null;/);
  // Les routes de la cartouche restent fermées à qui ne l'a pas.
  assert.equal((await fetch(BASE + '/api/corridor2/partie', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sid: joueur }) })).status, 404);
  assert.ok(sykka);
});
