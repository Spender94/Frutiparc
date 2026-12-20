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
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

const RACINE = path.resolve(__dirname, '..');
const COMPTE = require('./compte-test.json');
const PORT = process.env.PORT || '8888';
const BASE = `http://localhost:${PORT}`;

const repond = () => fetch(BASE + '/light', { redirect: 'manual' }).then(() => true, () => false);
const poster = (route) => fetch(BASE + '/api/auth/' + route, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(COMPTE),
}).then((r) => r.json());

/* LES DEUX RAYONS D'ACCESSOIRES. Sans base, celui des joueurs est vide et celui
   de la semaine n'a que trois articles : on garnit les deux par l'admin du
   serveur qu'on vient de lancer — sa clé est tirée au hasard à chaque fois et
   ne sort pas d'ici. Rien de tout cela n'existe ailleurs que sur ce poste.

   [nom, forme, couleurs] — la forme est le type d'accessoire et sa variante,
   les couleurs sont trois lettres de la palette (public/js/bouille-palette.js). */
const HEBDO = [
  ['Béret tournesol', '22', 'rtt'], ['Casquette pomme', '39', 'mge'], ['Sombrero étoilé', '42', 'xtt'],
  ['Chapeau de sorcière', '4a', 'sxt'], ['Oreilles de chat', '51', 'wzz'], ['Grand chapeau à nœud', '80', 'BQz'],
  ['Bonnet de Noël', '91', 'mQQ'], ['Bonnet de ski', '95', 'ptL'], ['Lunettes cœur', 'a3', 'lBm'],
  ['Lunettes 3D', 'aa', 'Qlp'], ['Coquille fêlée', 'b1', 'QtA'], ['Bois de cerf', 'd0', '888'],
];
const MAISON = [
  ['Chapeau de paille', '17', 'dct'], ['Masque grognon', '14', 'mQt'], ['Masque tire-langue', '15', 'pQB'],
  ['Béret à pois', '29', 'OQt'], ['Béret rayé', '24', 'lQt'], ['Casquette spirale', '31', 'qte'],
  ['Casquette flamme', '3a', 'mwt'], ['Casquette des sables', '36', 'GmQ'], ['Tête de perroquet', '4b', 'lte'],
  ['Petit ours', '56', '8ce'], ['Grandes oreilles', '55', 'CAz'], ['Bandeau ninja', '7a', 'pQt'],
  ['Capeline fleurie', '83', 'AQB'], ['Chapeau pastèque', '89', 'hlm'], ['Pompon géant', '93', 'PQt'],
  ['Œuf de Pâques', 'b5', 'OBt'], ['Tête de fraise', 'f0', 'lti'], ['Carapace de tortue', 'g1', 'itg'],
];
const suffixe = (forme, c) => `${forme[0]}0${forme[1]}0${c[0]}0${c[1]}0${c[2]}`;
const CLE = process.env.ADMIN_KEY || crypto.randomBytes(16).toString('hex');
const admin = (method, route, corps) => fetch(BASE + '/api/admin/' + route, {
  method, headers: { 'Content-Type': 'application/json', 'x-admin-key': CLE }, body: JSON.stringify(corps),
});
async function garnir() {
  const poser = (id, [name, forme, couleurs], plus) => admin('POST', 'shop',
    { id, name, suffix9: suffixe(forme, couleurs), price: 60, ...plus });
  for (const [i, a] of HEBDO.entries()) await poser(900001 + i, a);
  for (const [i, a] of MAISON.entries()) await poser(700001 + i, a, { auteur: i % 2 ? 'graphiste-test' : COMPTE.username });
}

(async () => {
  let lance = false;
  if (!await repond()) {
    lance = true;
    const serveur = spawn(process.execPath, ['--max-old-space-size=256', 'server.js'], {
      cwd: RACINE, stdio: 'inherit',
      env: { ...process.env, PORT, DATABASE_URL: '', ADMIN_KEY: CLE, XMLSOCKET_PORT: process.env.XMLSOCKET_PORT || '6000' },
    });
    serveur.on('exit', (code) => process.exit(code === null ? 0 : code));
    for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => serveur.kill(s));
    for (let i = 0; i < 120 && !await repond(); i++) await new Promise((r) => setTimeout(r, 250));
  }
  await poster('register');                       // « déjà pris » si le serveur tournait : sans conséquence
  const { ok, sid, message } = await poster('login');
  if (!ok) throw new Error('connexion du compte de test refusée : ' + message);
  if (lance) await garnir();
  console.log(`\n[LOCAL] ${BASE}/light — connecté en « ${COMPTE.username} » (scripts/compte-test.json). Ctrl + C pour arrêter.\n`);
  if (!process.argv.includes('--sans-ouvrir') && process.platform === 'darwin') {
    execFile('open', ['-a', 'Google Chrome', `${BASE}/light?sid=${sid}`], () => {});
  }
})().catch((e) => { console.error('[LOCAL]', e.message); process.exit(1); });
