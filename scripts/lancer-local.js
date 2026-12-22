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
const JOUEUR = { username: 'joueur', password: COMPTE.password };
// La mini-Frusion n'existe que pour quatre comptes (`MINI_FRUSION_POUR`, server.js) :
// en voici un, factice lui aussi, pour l'essayer ici.
const ESSAI_MINI = { username: 'Sykka', password: COMPTE.password };
const PORT = process.env.PORT || '8888';
const BASE = `http://localhost:${PORT}`;

const repond = () => fetch(BASE + '/light', { redirect: 'manual' }).then(() => true, () => false);
const poster = (route, compte) => fetch(BASE + '/api/auth/' + route, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(compte || COMPTE),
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

/* MINI-PIXIZ DÉJÀ AVANCÉ. La fiche d'habitué du mode invité (fée, sac, clés),
   et la forêt ouverte bien au-delà de ses sept relais nommés : quinze départs,
   du niveau 1 au niveau 281, comme chez les joueurs qui y passent leurs nuits. */
async function avancerPixiz(sid) {
  const P = require('../public/minipixiz/plateforme.js');
  const carte = P.carteInvite();
  carte.$checkpoint = 14;
  carte.$wind = 0.5;                     // du vent : le moulin tourne
  // Deux bocaux, une fée dans le premier et une autre en main.
  carte.$inv = [30, 30];
  carte.$faerie.push(P.carteInvite().$faerie[0]);
  carte.$faerie[0].$pos = 0;
  carte.$current = 1;
  carte.$stat.$forestMax = carte.$checkpoint * P.PAS_CHECKPOINT + 1;
  const r = await fetch(BASE + '/api/saveFrutiSlot', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sid, game: 'minipixiz', slotId: '0', data: JSON.stringify(carte) }),
  });
  if (!r.ok) console.warn('[LOCAL] fiche Mini-Pixiz non posée : HTTP ' + r.status);
}

/* UNE LIGNE DE CHAQUE TYPE, dans les Événements et dans l'Historique : de quoi
   voir toutes les icônes d'un coup (LIGHT_EVENT_KINDS et LIGHT_HISTORY_KINDS de
   server.js). Le type 40, l'inscription, s'écrit tout seul à la connexion. La
   dernière de chaque liste s'affiche en premier. */
const ANNONCES = [
  [21, 'Nouveau jeu : Mini-Corridor arrive au Challenge !'],
  [20, 'Nouveauté : de nouveaux accessoires sont en boutique.'],
  [11, 'Info technique : le parc redémarre ce soir à 23h30.'],
  [1,  'Information : grand tournoi de Swapou samedi à 21h.'],
];
const HISTORIQUE = [
  [4,  'Alerte : icône prévue, mais rien ne la déclenche aujourd’hui.'],
  [2,  'Bannissement : tu as été banni pendant 24 heures par Dimitri.'],
  [1,  'Expulsion : tu as été expulsé du salon Pomme par Dimitri.'],
  [3,  'Totoche : tu as été réduit au silence pendant 10 minutes par Dimitri.'],
  [73, 'Pépinière : ton pépin « Plus de fraises » a été retenu !'],
  [72, 'Quête accomplie : « Trois parties de Kaluga ». Gromelin te verse 20 kikooz.'],
  [71, 'Prunostics : un Frutiz prunostique ton podium à Swapou 2 : 10 kikooz misés sur toi.'],
  [70, 'Partie en différé : Banane a joué ! À ton tour au Grapiz — Tu as trois jours pour répondre (amical).'],
  [70, 'Partie en différé : Banane t’invite à une partie de Frutibandas — En différé (amical) : trois jours par coup.'],
  [50, 'Parrainage et connexion quotidienne : +10 kikooz !'],
  [31, 'Niveau perdu : icône prévue, mais rien ne la déclenche aujourd’hui.'],
  [30, 'Niveau gagné : bravo ! Tu passes au niveau 4 !'],
  [60, 'Médaille : bien joué ! Tu termines 2e de Burning Kiwi au challenge du jour.'],
  [21, 'Mention : tu as été mentionné(e) sur le forum par Banane.'],
  [20, 'Salons : Banane t’a offert 20 kikooz !'],
  [10, 'Picto : nouveau picto débloqué sur Kaluga : Gomola !'],
];
async function remplirJournaux() {
  for (const [type, message] of ANNONCES) await admin('POST', 'broadcast', { type, message });
  const r = await admin('POST', 'essai-historique/' + encodeURIComponent(COMPTE.username), { lignes: HISTORIQUE });
  if (!r.ok) console.warn('[LOCAL] historique non rempli : HTTP ' + r.status);
}

(async () => {
  let lance = false;
  if (!await repond()) {
    lance = true;
    const serveur = spawn(process.execPath, ['--max-old-space-size=256', 'server.js'], {
      cwd: RACINE, stdio: 'inherit',
      env: { ...process.env, PORT, DATABASE_URL: '', ESSAI_LOCAL: '1', ADMIN_KEY: CLE, XMLSOCKET_PORT: process.env.XMLSOCKET_PORT || '6000' },
    });
    serveur.on('exit', (code) => process.exit(code === null ? 0 : code));
    for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => serveur.kill(s));
    for (let i = 0; i < 120 && !await repond(); i++) await new Promise((r) => setTimeout(r, 250));
  }
  // Un second compte, pour se répondre à soi-même dans un autre onglet.
  await poster('register', JOUEUR);
  const joueur = await poster('login', JOUEUR);
  await poster('register', ESSAI_MINI);
  const mini = await poster('login', ESSAI_MINI);
  await poster('register');                       // « déjà pris » si le serveur tournait : sans conséquence
  const { ok, sid, message } = await poster('login');
  if (!ok) throw new Error('connexion du compte de test refusée : ' + message);
  if (lance) { await garnir(); await avancerPixiz(sid); await remplirJournaux(); await admin('POST', 'essai-animateur/' + COMPTE.username, {}); }
  console.log(`\n[LOCAL] ${BASE}/light — connecté en « ${COMPTE.username} » (scripts/compte-test.json). Ctrl + C pour arrêter.\n`);
  if (joueur.ok) console.log(`[LOCAL] un second joueur, « ${JOUEUR.username} » : ${BASE}/light?sid=${joueur.sid}\n`);
  if (mini.ok) console.log(`[LOCAL] la Mini Frusion, avec « ${ESSAI_MINI.username} » : ${BASE}/light?sid=${mini.sid}\n`);
  if (!process.argv.includes('--sans-ouvrir') && process.platform === 'darwin') {
    execFile('open', ['-a', 'Google Chrome', `${BASE}/light?sid=${sid}`], () => {});
  }
})().catch((e) => { console.error('[LOCAL]', e.message); process.exit(1); });
