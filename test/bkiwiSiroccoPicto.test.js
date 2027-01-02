/*
 * L'ÉCUSSON DE SIROCCO — un picto pour qui a bouclé le circuit une fois.
 *
 *   · au TEMPS et pas au rang : la première course finie le donne, dans tous les
 *     modes, et la suivante ne le redonne pas ;
 *   · une course EN LIGNE le donne aussi, alors qu'elle n'écrit aucun temps ;
 *   · il est RÉTROACTIF : qui avait couru avant que l'écusson n'existe le
 *     trouve à sa connexion ;
 *   · il ne compte PAS dans la consécration — l'album de Burning Kiwi a toujours
 *     quatorze cases, et personne ne recule ;
 *   · retiré par l'admin dans l'onglet Alertes, il ne revient pas.
 *
 * Postgres sur 5433 pour la partie serveur ; sans lui, elle se passe.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..');
const { BkiwiNet } = require(path.join(ROOT, 'public/bkiwi/server/net.js'));
const PORT = 4491;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-ecusson';
const DB = process.env.TEST_DATABASE_URL_ECUSSON || 'postgres://postgres@127.0.0.1:5433/frutiparc_ecusson';
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-ecusson-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ADMIN = { 'Content-Type': 'application/json', 'x-admin-key': CLE };

let proc = null, dispo = false;
async function sql(q, params) {
  const c = new Client({ connectionString: DB });
  await c.connect();
  try { return (await c.query(q, params)).rows; } finally { await c.end(); }
}
async function demarrer() {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: DB, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: CLE, XMLSOCKET_PORT: String(PORT + 1), FRUTISCORE_PORT: String(PORT + 2), FRUTI_DATA_DIR: DONNEES,
    }),
    stdio: 'ignore',
  });
  for (let i = 0; i < 200; i++) {
    try {
      if ((await fetch(BASE + '/api/bkiwi/daily')).ok
        && (await sql(`SELECT 1 FROM information_schema.tables WHERE table_name = 'user_game_items'`)).length) return true;
    } catch { /* pas encore */ }
    await wait(250);
  }
  return false;
}
before(async () => {
  const admin = new Client({ connectionString: DB.replace(/\/[^/]+$/, '/postgres') });
  const nom = DB.split('/').pop();
  try {
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${nom}`);
    await admin.query(`CREATE DATABASE ${nom}`);
    await admin.end();
  } catch { try { await admin.end(); } catch { /* jamais ouvert */ } return; }
  dispo = await demarrer();
});
after(() => {
  if (proc) proc.kill('SIGKILL');
  fs.rmSync(DONNEES, { recursive: true, force: true });
});

const json = (url, o) => fetch(BASE + url, o).then((r) => r.json());
async function session(u) {
  const o = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'secret123' }) };
  await fetch(BASE + '/api/auth/register', o);
  const { sid } = await json('/api/auth/login', o);
  assert.ok(sid, u);
  return sid;
}
async function course(sid, piste, ms, gm) {
  await json('/api/saveScore', { method: 'POST',
    body: new URLSearchParams({ sid, game: 'bkiwi', m: '0', score: String(ms), data: 'Kiwix:2:1', track: String(piste), gm: String(gm) }) });
  await wait(250);
}
const enBase = (u) => sql(`SELECT i.item_name FROM user_game_items i JOIN users u ON u.id = i.user_id
  WHERE lower(u.username) = $1 AND i.item_name = '$sirocco'`, [u]).then((r) => r.length);
const historique = async (sid) => ((await json('/api/light/history?sid=' + sid)).events || [])
  .filter((e) => /Circuit Sirocco/.test(e.text || '')).length;
const album = async (sid) => (await json('/api/consecration?sid=' + sid)).games.find((g) => g.id === 'bkiwi');

test('le dessin : au format des écussons d’écurie, nommé dans les deux langues', () => {
  const png = fs.readFileSync(path.join(ROOT, 'public/bkiwi/pictos/sirocco.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [40, 40], 'node scripts/bkiwi-sirocco/picto.js');
  const gif = fs.readFileSync(path.join(ROOT, 'Games/burningKiwi/forum/teamKiwix.gif'));
  assert.deepEqual([gif.readUInt16LE(6), gif.readUInt16LE(8)], [40, 40]);
  assert.match(fs.readFileSync(path.join(ROOT, 'i18n-serveur/en/pictos.js'), 'utf8'), /'pictos\.\$sirocco': 'Sirocco track'/);
});

test('en ligne : chaque arrivée se dit, avec le circuit ; un abandon, non', () => {
  const arrivees = [];
  const net = new BkiwiNet({ clock: () => 1000, onArrivee: (u, piste) => arrivees.push([u, piste]) });
  net.salons.s1 = { id: 's1', hote: 'sable', piste: 6, joueurs: ['sable', 'dune'], etat: 'course',
    arrivees: [], abandons: {}, partis: {}, debut: 1, chargeAt: 0, premiereArrivee: 0 };
  for (const u of ['sable', 'dune']) net.joueurs[u] = { id: u, nom: u, fb: '', salon: 's1', voiture: 0, pret: true, charge: true, t: 0, rang: 0 };
  net.handle('sable', { a: 'fin', t: '101000' });
  net.handle('sable', { a: 'fin', t: '90000' });      // une deuxième arrivée ne compte pas
  net.handle('dune', { a: 'abandon' });
  assert.deepEqual(arrivees, [['sable', 6]]);
  assert.match(fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'), /onArrivee: \(u, piste\) => \{ if \(piste === 6\) bkiwiDonnerPictoSirocco\(u\); \}/);
});

test('une course finie sur Sirocco le donne, une fois ; un autre circuit, non', async (t) => {
  if (!dispo) return t.skip('Postgres indisponible sur 5433');
  const sid = await session('sable');
  const avant = await album(sid);
  await course(sid, 2, 90000, 3);
  assert.equal(await enBase('sable'), 0, 'Terre Grise ne donne rien');
  await course(sid, 6, 110000, 3);
  assert.equal(await enBase('sable'), 1, 'la première course finie suffit');
  await course(sid, 6, 105000, 3);
  await course(sid, 6, 120000, 1);
  assert.equal(await enBase('sable'), 1);
  assert.equal(await historique(sid), 1, 'annoncé une seule fois');
  const [p] = (await json('/api/pictos?sid=' + sid)).filter((x) => x.game === 'Burning Kiwi');
  assert.deepEqual([p.id, p.name], ['$sirocco', 'Circuit Sirocco']);
  const image = Buffer.from(await (await fetch(BASE + p.url)).arrayBuffer());
  assert.ok(image.equals(fs.readFileSync(path.join(ROOT, 'public/bkiwi/pictos/sirocco.png'))), 'son image se sert');
  // Un plaisir en plus, pas une case de l'album.
  const apres = await album(sid);
  assert.deepEqual([avant.total, apres.total, avant.unlocked, apres.unlocked], [14, 14, 0, 0]);
});

test('rétroactif : qui avait couru avant le trouve à sa connexion — sauf si l’admin l’a retiré', async (t) => {
  if (!dispo) return t.skip('Postgres indisponible sur 5433');
  const ancien = await session('ancienne');
  await course(ancien, 6, 112000, 3);
  const temoin = await session('temoin');
  await course(temoin, 2, 95000, 3);
  const r = await json('/api/admin/triche/joueur/sable/retirer-pictos', { method: 'POST', headers: ADMIN, body: JSON.stringify({ pictos: ['$sirocco'] }) });
  assert.ok(r.ok, 'retiré par l’admin (onglet Alertes)');
  // Comme si l'écusson n'existait pas encore le jour de la course.
  await sql(`DELETE FROM user_game_items WHERE item_name = '$sirocco'`);
  await wait(500);
  proc.kill('SIGKILL');
  await wait(400);
  assert.ok(await demarrer(), 'serveur relancé');
  await session('ancienne'); await session('temoin'); await session('sable');
  await wait(800);
  assert.equal(await enBase('ancienne'), 1, 'servie à son retour');
  assert.equal(await enBase('temoin'), 0);
  assert.equal(await enBase('sable'), 0, 'un picto retiré ne revient pas');
});
