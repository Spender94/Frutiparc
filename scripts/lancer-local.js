#!/usr/bin/env node
/*
 * LE SITE EN LOCAL, DÉJÀ CONNECTÉ.
 *
 *   npm run local               → lance le serveur, ouvre le light dans Chrome
 *   npm run local -- --sans-ouvrir
 *
 * Sans base de données, les comptes ne survivent pas à un redémarrage : celui
 * de scripts/compte-test.json (un compte factice, pour ce poste seulement) est
 * donc recréé à chaque lancement. Si le serveur tourne déjà, on s'en sert.
 *
 * DATABASE_URL est vidée exprès : un essai ne touche jamais la vraie base. Le
 * chat prend le port 6000, car macOS occupe le 5000 (Récepteur AirPlay).
 */
'use strict';

const path = require('path');
const { spawn, execFile } = require('child_process');

const RACINE = path.resolve(__dirname, '..');
const COMPTE = require('./compte-test.json');
const PORT = process.env.PORT || '8888';
const BASE = `http://localhost:${PORT}`;

const repond = () => fetch(BASE + '/light', { redirect: 'manual' }).then(() => true, () => false);
const poster = (route) => fetch(BASE + '/api/auth/' + route, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(COMPTE),
}).then((r) => r.json());

(async () => {
  if (!await repond()) {
    const serveur = spawn(process.execPath, ['--max-old-space-size=256', 'server.js'], {
      cwd: RACINE, stdio: 'inherit',
      env: { ...process.env, PORT, DATABASE_URL: '', XMLSOCKET_PORT: process.env.XMLSOCKET_PORT || '6000' },
    });
    serveur.on('exit', (code) => process.exit(code === null ? 0 : code));
    for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => serveur.kill(s));
    for (let i = 0; i < 120 && !await repond(); i++) await new Promise((r) => setTimeout(r, 250));
  }
  await poster('register');                       // « déjà pris » si le serveur tournait : sans conséquence
  const { ok, sid, message } = await poster('login');
  if (!ok) throw new Error('connexion du compte de test refusée : ' + message);
  console.log(`\n[LOCAL] ${BASE}/light — connecté en « ${COMPTE.username} » (scripts/compte-test.json). Ctrl + C pour arrêter.\n`);
  if (!process.argv.includes('--sans-ouvrir') && process.platform === 'darwin') {
    execFile('open', ['-a', 'Google Chrome', `${BASE}/light?sid=${sid}`], () => {});
  }
})().catch((e) => { console.error('[LOCAL]', e.message); process.exit(1); });
