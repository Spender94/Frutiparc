'use strict';
/*
 * LE ROULEMENT DES JEUX INVITÉS EN SOMMEIL (server.js, ROULEMENT_INVITES).
 *
 * Endormi, aucun invité ne se repose : Mini-Fever, Mini-Corridor et Utopiz
 * sont tous au Challenge, même si l'état gardé ne donnait la semaine qu'à un
 * seul. Zibal, hors Challenge, le reste. Et l'état gardé n'est pas touché :
 * au réveil, le tour reprend où il en était.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:4417';
const CLE = 'cle-sommeil';
const { lundiDe } = require('../roulement.js');
const JOUR = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
// La semaine d'Utopiz, seul ; un choix de l'admin par-dessus : Mini-Corridor.
const GARDE = { ouverts: {}, challenge: {}, parSemaine: 1, apercu: '', lancements: [],
  roulement: { lundi: lundiDe(JOUR), libre: ['utopiz_classic'], bonus: [], vus: {},
    connus: ['minifever_arcade', 'corridor_classic', 'utopiz_classic'],
    force: { depuis: lundiDe(JOUR), jusqua: '2999-01-01', actifs: ['corridor_classic'] } } };
let proc = null, dossier = '';
before(async () => {
  dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'roulement-'));
  fs.writeFileSync(path.join(dossier, 'jeux-invites.json'), JSON.stringify(GARDE));
  const env = Object.assign({}, process.env, { PORT: '4417', XMLSOCKET_PORT: '4418', DATABASE_URL: '',
    FRUTI_DATA_DIR: dossier, ADMIN_KEY: CLE });
  delete env.ROULEMENT_INVITES;
  proc = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, env, stdio: 'ignore' });
  for (let i = 0; i < 160; i++) {
    try { if ((await fetch(BASE + '/api/jeux-invites')).ok) return; } catch { /* pas encore */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('le serveur ne démarre pas');
});
after(() => { if (proc) proc.kill('SIGKILL'); fs.rmSync(dossier, { recursive: true, force: true }); });
const json = (r) => r.json();
const admin = (corps) => fetch(BASE + '/api/admin/jeux-invites', { method: corps ? 'POST' : 'GET',
  headers: { 'Content-Type': 'application/json', 'x-admin-key': CLE }, body: corps ? JSON.stringify(corps) : undefined });

test('en sommeil, tous les invités sont au Challenge', async () => {
  const inv = await fetch(BASE + '/api/jeux-invites').then(json);
  // (Zibal est lui-même en sommeil au Challenge depuis le 26 décembre 2026 : ni onglet aux scores, ni médailles.)
  assert.deepEqual(inv.actifs.map((x) => x.jeu), ['minifever', 'corridor', 'utopiz']);
  assert.ok(!inv.actifs.some((x) => x.jeu === 'zibal'));
  const c = await fetch(BASE + '/api/light/challenge').then(json);
  for (const g of ['minifever', 'corridor', 'utopiz']) assert.ok(c.games.some((x) => x.game === g), g + ' a son onglet');
  assert.ok(!c.games.some((x) => x.game === 'zibal'), 'Zibal n’a plus d’onglet à la page des scores');
  assert.equal((await fetch(BASE + '/api/minifever/bareme').then(json)).repos, undefined, 'sa page ne parle plus de repos');
});

test('l’admin le sait, et le tour gardé n’est pas touché', async () => {
  const e = await admin().then(json);
  assert.equal(e.roulementEnSommeil, true);
  assert.equal(e.semaine.tourne, false);
  assert.equal((await admin({ forcer: ['minifever_arcade'] })).status, 409, 'on n’impose rien à un roulement qui dort');
  assert.equal((await admin({ challenge: 'corridor', on: false }).then(json)).ok, true);
  const inv = await fetch(BASE + '/api/jeux-invites').then(json);
  assert.deepEqual(inv.actifs.map((x) => x.jeu), ['minifever', 'utopiz'], 'on sort encore un jeu du Challenge à la main');
  const garde = JSON.parse(fs.readFileSync(path.join(dossier, 'jeux-invites.json'), 'utf8'));
  assert.deepEqual(garde.roulement, GARDE.roulement);
});
