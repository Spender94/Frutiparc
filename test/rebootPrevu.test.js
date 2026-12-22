/*
 * LE REBOOT PRÉVU. L'admin pose une heure (onglet Événements) ; jusque-là, qui
 * lance un jeu voit d'abord une fenêtre rouge : il risque de perdre sa
 * progression. L'heure passée, ou le reboot annulé, plus rien.
 */
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');

const RACINE = path.join(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const SRV = lire('server.js'), LIGHT = lire('public/light.html'), BUREAU = lire('public/bureau-frutiz.js');
const PORT = 4441, BASE = `http://127.0.0.1:${PORT}`, CLE = 'cle-reboot';
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const bloc = (src, debut, indent) => {
  const i = src.indexOf(debut);
  assert.ok(i >= 0, debut);
  return src.slice(i, src.indexOf('\n' + indent + '}', i) + indent.length + 2);
};

let proc;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: RACINE, stdio: 'ignore',
    env: Object.assign({}, process.env, { PORT: String(PORT), DATABASE_URL: '', ADMIN_KEY: CLE, XMLSOCKET_PORT: '4442', FRUTISCORE_PORT: '4443', REGISTER_MAX: '100' }),
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(BASE + '/api/admin/reboot', { headers: { 'x-admin-key': CLE } })).ok) return; } catch {}
    await dormir(250);
  }
  throw new Error('serveur indisponible');
});
after(() => { if (proc) proc.kill('SIGKILL'); });

const poser = (heure, cle = CLE) => fetch(BASE + '/api/admin/reboot', {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': cle }, body: JSON.stringify({ heure }),
});
async function joueur(nom) {
  const envoi = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: nom, password: 'secret123' }) };
  await fetch(BASE + '/api/auth/register', envoi);
  const { sid } = await (await fetch(BASE + '/api/auth/login', envoi)).json();
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`);
  const rb = [];
  ws.on('message', (d) => { for (const x of d.toString('utf8').split('\0')) if (x.startsWith('<rb ')) rb.push(x); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  ws.send(`<k l="${nom}" s="${sid}" lc="1" la="fr" />\0`);
  const attendre = async (n) => { for (let i = 0; i < 80 && rb.length < n; i++) await dormir(50); assert.ok(rb.length >= n, `${n} trame(s) <rb>`); return rb[n - 1]; };
  return { attendre, fermer: () => ws.close() };
}
const attr = (x, n) => Number(new RegExp(' ' + n + '="(\\d+)"').exec(x)[1]);

test('l’heure posée arrive aux présents, à qui se connecte ensuite, et s’annule', async () => {
  const a = await joueur('rebun');
  assert.equal(attr(await a.attendre(1), 'd'), 0, 'rien de prévu');
  const dans2h = new Date(Date.now() + 2 * 3600e3).toLocaleTimeString('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  const d = await (await poser(dans2h)).json();
  assert.ok(d.ok);
  const x = await a.attendre(2);
  assert.equal(attr(x, 'at'), d.at);
  assert.ok(attr(x, 'd') > 7100 && attr(x, 'd') <= 7200, 'les secondes restantes : ' + x);
  const b = await joueur('rebdeux');
  assert.equal(attr(await b.attendre(1), 'at'), d.at, 'qui arrive ensuite le sait');
  assert.equal((await (await poser('')).json()).at, 0);
  assert.equal(attr(await a.attendre(3), 'd'), 0);
  assert.equal((await poser('25:00')).status, 400);
  assert.ok((await poser(dans2h, 'mauvaise')).status >= 401, 'l’admin seule');
  a.fermer(); b.fermer();
});

test('l’heure est celle de Paris, demain si elle est passée, même une nuit de changement d’heure', () => {
  const f = new Function(bloc(SRV, 'function heureParis(', '') + bloc(SRV, 'function rebootProchain(', '') + 'return rebootProchain;')();
  const de = (iso) => Date.parse(iso);
  assert.equal(f('22:30', de('2026-12-22T20:00:10Z')), de('2026-12-22T21:30:00Z'));
  assert.equal(f('09:00', de('2026-12-22T20:00:10Z')), de('2026-12-23T08:00:00Z'), 'demain');
  assert.equal(f('09:00', de('2027-03-27T20:00:00Z')), de('2027-03-28T07:00:00Z'), 'passage à l’été');
  assert.equal(f('09:00', de('2026-10-24T20:00:00Z')), de('2026-10-25T08:00:00Z'), 'passage à l’hiver');
  assert.equal(f('24:00'), 0);
});

// `avertirReboot`, la vraie, avec un faux bureau.
function essai({ dans = 3600, charge = false } = {}) {
  const src = LIGHT.slice(LIGHT.indexOf('  var rebootAt = 0'), LIGHT.indexOf('  window.avertirReboot = avertirReboot;'));
  const fenetres = [];
  const window = { BureauFrutiz: { actif: () => true, questionRouge: (...a) => fenetres.push(a) } };
  const T = Object.assign((k, fr, p) => fr.replace(/\{(\w+)\}/g, (x, n) => p[n]), { date: () => '22:30' });
  const api = new Function('window', 'BureauFrutiz', 'T', '$', 'CADRES_JEU', 'xmlEscape', 'el',
    src + `rebootAt = Date.now() + ${dans * 1000}; rebootFin = rebootAt; return { avertir: avertirReboot };`)(
    window, window.BureauFrutiz, T, () => ({ getAttribute: () => (charge ? '/snake3/' : null) }), { snake3: '#f' }, String, null);
  return { avertir: api.avertir, fenetres };
}

test('lancer un jeu ouvre la fenêtre rouge ; « Jouer » le lance, « Annuler » non', () => {
  const { avertir, fenetres } = essai();
  const dits = [];
  const lancer = () => { if (avertir('snake3', lancer, () => dits.push('non'))) return; dits.push('lancé'); };
  lancer();
  assert.deepEqual(dits, []);
  assert.match(fenetres[0][1], /22:30[\s\S]*perdre ta progression/);
  fenetres[0][5]();
  assert.deepEqual(dits, ['non']);
  lancer();
  fenetres[1][4]();
  assert.deepEqual(dits, ['non', 'lancé']);
  lancer();
  assert.equal(fenetres.length, 3, 'le lancement suivant redemande');
});

test('rien après l’heure, ni pour un jeu déjà ouvert, ni hors des jeux', () => {
  assert.equal(essai({ dans: -1 }).avertir('snake3', () => {}), false);
  assert.equal(essai({ charge: true }).avertir('snake3', () => {}), false);
  assert.equal(essai().avertir('forum', () => {}), false);
});

test('tous les lancements passent par là : activateTab, la Frusion, une notification', () => {
  assert.match(LIGHT, /function activateTab\(tab\) \{\s*if \(avertirReboot\(tab, /);
  assert.match(bloc(LIGHT, 'function routerOuverture(', '  '), /if \(avertirReboot\(ouvre, /);
  assert.match(bloc(BUREAU, 'frusion.lancer = function (info) {', '  '), /window\.avertirReboot\(tab, [\s\S]*rendreRefuse\(info\)/);
});
