/*
 * /BG — LE FOND D'ÉCRAN D'UN SALON, vu par tous ceux qui y sont.
 *
 * Ce que ces épreuves tiennent :
 *
 *   · RÉSERVÉ AUX DEVS. Un joueur ordinaire se voit répondre non, et rien ne
 *     part vers les autres.
 *   · POUR CE SALON SEULEMENT. Le fond posé sur « pomme » arrive aux clients
 *     Light de « pomme » (trame `t="fond"`, JSON jour/nuit), pas au bureau
 *     Flash, et pas à un autre salon.
 *   · DES ADRESSES SÛRES. Une image en https:// ou un chemin du site ; un
 *     guillemet, une parenthèse, un « javascript: » ou un fichier qui n'est pas
 *     une image sont refusés.
 *   · L'OPACITÉ. En dernier mot (« 40% ») ou seule (« /bg opacite 30 »), de
 *     0 à 100, 65 par défaut ; hors bornes, refusée.
 *   · ÇA TIENT. Le fond est rangé en base (channels.bg_jour / bg_nuit), et
 *     un nouvel arrivant le reçoit en entrant. « /bg off » le retire.
 *
 * PostgreSQL de test requis (TEST_DATABASE_URL, ou le cluster du port 5433),
 * sinon tout est sauté.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Client } = require(path.join(__dirname, '..', 'node_modules', 'pg'));
const WebSocket = require(path.join(__dirname, '..', 'node_modules', 'ws'));

const ROOT = path.join(__dirname, '..');
const PORT = 3698;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-de-test-fond-salon';
const DB = (process.env.TEST_DATABASE_URL || 'postgres://postgres@127.0.0.1:5433/frutiparc_x').replace(/\/[^/]*$/, '/frutiparc_fond_salon');
const RUN = Date.now().toString(36).slice(-5);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const DEV = 'kasparov';                 // dans DEVS
const JOUEUR = 'joueur' + RUN;       // un Frutiz ordinaire
const FLASH = 'flash' + RUN;         // le bureau d'époque (pas de lc="1")
const AILLEURS = 'ailleurs' + RUN;   // dans un autre salon
const TARD = 'tard' + RUN;           // arrive après coup

const JOUR = 'https://exemple.fr/fonds/noel-jour.jpg';
const NUIT = '/fb/boutique/background_noel_pixiz_dark.jpg';

let proc = null, dispo = false;
const sids = {};

async function baseNeuve() {
  const admin = new Client({ connectionString: DB.replace(/\/[^/]+$/, '/postgres') });
  try {
    await admin.connect();
    const nom = DB.split('/').pop();
    await admin.query(`DROP DATABASE IF EXISTS ${nom}`);
    await admin.query(`CREATE DATABASE ${nom}`);
    await admin.end();
    return true;
  } catch { try { await admin.end(); } catch { /* rien */ } return false; }
}

async function demarrer() {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: DB, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: CLE, XMLSOCKET_PORT: '5998', FRUTISCORE_PORT: '5999',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', () => {});
  proc.stderr.on('data', () => {});
  for (let i = 0; i < 160; i++) {
    try { if ((await fetch(BASE + '/do/prefdef')).ok) return; } catch { /* pas prêt */ }
    await wait(250);
  }
  throw new Error('serveur indisponible');
}

before(async () => {
  dispo = await baseNeuve();
  if (dispo) await demarrer();
});
after(() => { if (proc) proc.kill('SIGKILL'); });

async function inscrire(pseudo) {
  const body = JSON.stringify({ username: pseudo, password: 'secret123' });
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const j = await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })).json();
  assert.ok(j.sid, 'session pour ' + pseudo);
  return j.sid;
}

async function client(pseudo, light = true) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`);
  const trames = [];
  let tampon = '';
  ws.on('message', (d) => {
    tampon += d.toString('utf8');
    const bouts = tampon.split('\0');
    tampon = bouts.pop();
    for (const b of bouts) if (b.trim()) trames.push(b.trim());
  });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  ws.send(`<k l="${pseudo}" s="${sids[pseudo]}"${light ? ' lc="1"' : ''} />\0`);
  const c = {
    pseudo, trames,
    dire: (texte, g = 'pomme') => ws.send(`<t g="${g}" t="m" p="">${texte}</t>\0`),
    attendre: async (pred, quoi, ms = 5000) => {
      for (let i = 0; i < ms / 50; i++) {
        const t = trames.find(pred);
        if (t) return t;
        await wait(50);
      }
      throw new Error(`${pseudo} : ${quoi} — jamais reçu. Trames : ${trames.join(' ').slice(-900)}`);
    },
    rejoindre: async (g = 'pomme') => {
      ws.send(`<o g="${g}" />\0`);
      await c.attendre((x) => x.startsWith('<p') && x.includes(`g="${g}"`), 'liste du salon ' + g);
    },
    fermer: () => { try { ws.close(); } catch { /* déjà fermée */ } },
  };
  await c.attendre((t) => t.startsWith('<k'), 'accusé d\'identification');
  return c;
}

const ligne = (bout) => (x) => x.startsWith('<t') && x.includes(bout);
const fond = (g) => (x) => x.startsWith('<t') && x.includes('t="fond"') && x.includes(`g="${g}"`);
const contenu = (x) => JSON.parse(x.replace(/^[\s\S]*<!\[CDATA\[/, '').replace(/\]\]>[\s\S]*$/, ''));

test('mise en place : un dev et quatre joueurs', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  for (const p of [DEV, JOUEUR, FLASH, AILLEURS, TARD]) sids[p] = await inscrire(p);
});

test('/bg : réservé aux devs, pour ce salon seulement, au Light seulement', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  const dev = await client(DEV);
  const joueur = await client(JOUEUR);
  const flash = await client(FLASH, false);
  const ailleurs = await client(AILLEURS);
  try {
    await dev.rejoindre(); await joueur.rejoindre(); await flash.rejoindre();
    await ailleurs.rejoindre('fraise');

    // À l'entrée, le Light apprend que le salon n'a pas de fond.
    assert.deepStrictEqual(contenu(await joueur.attendre(fond('pomme'), 'le fond (vide) à l\'entrée')), { jour: '', nuit: '', op: 65 });

    // Un joueur ordinaire : refusé, et personne ne reçoit rien.
    joueur.dire(`/bg ${JOUR}`);
    await joueur.attendre(ligne('réservé aux devs'), 'le refus');
    const avant = dev.trames.filter(fond('pomme')).length;

    // Des adresses piégées : refusées.
    for (const piege of ['javascript:alert(1)', 'https://exemple.fr/a.jpg")', 'https://exemple.fr/page.html', '//exemple.fr/a.jpg', '/fb/../server.js']) {
      dev.trames.length = 0;
      dev.dire(`/bg ${piege}`);
      await dev.attendre(ligne('Adresse refusée'), 'le refus de ' + piege);
    }
    assert.strictEqual(dev.trames.filter(fond('pomme')).length, 0, 'aucun fond diffusé pour une adresse refusée');
    assert.ok(avant >= 1);

    // Le dev pose le fond : le Light de pomme le reçoit, pas le Flash, pas fraise.
    joueur.trames.length = 0; flash.trames.length = 0; ailleurs.trames.length = 0;
    dev.dire(`/bg ${JOUR} ${NUIT}`);
    await dev.attendre(ligne('Fond d\'écran posé'), 'la confirmation');
    const recu = contenu(await joueur.attendre(fond('pomme'), 'le fond posé'));
    assert.deepStrictEqual(recu, { jour: JOUR, nuit: NUIT, op: 65 }, 'opacité par défaut');

    // L'opacité en dernier mot, puis seule.
    joueur.trames.length = 0;
    dev.dire(`/bg ${JOUR} ${NUIT} 40%`);
    await dev.attendre(ligne('opacité 40 %'), 'la confirmation à 40 %');
    assert.deepStrictEqual(contenu(await joueur.attendre(fond('pomme'), 'le fond à 40 %')), { jour: JOUR, nuit: NUIT, op: 40 });
    joueur.trames.length = 0;
    dev.dire('/bg opacite 30');
    await dev.attendre(ligne('Opacité du fond réglée à 30 %'), 'la confirmation de l\'opacité seule');
    assert.deepStrictEqual(contenu(await joueur.attendre(fond('pomme'), 'l\'opacité seule')), { jour: JOUR, nuit: NUIT, op: 30 });
    dev.trames.length = 0;
    dev.dire('/bg opacite 150');
    await dev.attendre(ligne('de 0 à 100'), 'le refus de 150');
    dev.dire(`/bg ${JOUR} 101%`);
    await dev.attendre((x) => x.startsWith('<t') && x.includes('de 0 à 100') && dev.trames.filter((y) => y.includes('de 0 à 100')).length >= 2, 'le refus de 101 %');
    assert.strictEqual(dev.trames.filter(fond('pomme')).length, 0, 'une opacité refusée ne change rien');
    await wait(300);
    assert.ok(!flash.trames.some((x) => x.includes('t="fond"')), 'le bureau Flash ne reçoit pas la trame');
    assert.ok(!ailleurs.trames.some((x) => x.includes('t="fond"')), 'un autre salon non plus');

    // Rangé en base.
    const c = new Client({ connectionString: DB });
    await c.connect();
    const { rows } = await c.query("SELECT bg_jour, bg_nuit, bg_opacite FROM channels WHERE name = 'pomme'");
    await c.end();
    assert.deepStrictEqual(rows[0], { bg_jour: JOUR, bg_nuit: NUIT, bg_opacite: 30 });

    // /bg seul le rappelle.
    dev.dire('/bg');
    await dev.attendre(ligne('Fond de ce salon'), 'le fond actuel');
  } finally { for (const x of [dev, joueur, flash, ailleurs]) x.fermer(); }
});

test('un nouvel arrivant reçoit le fond, même après un redémarrage ; /bg off le retire', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  proc.kill('SIGKILL');
  await wait(500);
  await demarrer();
  const tard = await client(TARD);
  const dev = await client(DEV);
  try {
    await tard.rejoindre(); await dev.rejoindre();
    assert.deepStrictEqual(contenu(await tard.attendre(fond('pomme'), 'le fond à l\'entrée')), { jour: JOUR, nuit: NUIT, op: 30 }, 'opacité comprise');
    tard.trames.length = 0;
    dev.dire('/bg off');
    await dev.attendre(ligne('Fond d\'écran retiré'), 'la confirmation du retrait');
    assert.deepStrictEqual(contenu(await tard.attendre(fond('pomme'), 'le retrait')), { jour: '', nuit: '', op: 65 });
  } finally { tard.fermer(); dev.fermer(); }
});

test('le light peint le fond sur le fil du salon, et la nuit le repeint', () => {
  const light = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  assert.match(light, /if \(attr\(xml, "t"\) === "fond"\) \{/);
  assert.match(light, /function peindreFondSalon\(salon\)/);
  assert.match(light, /repeindreLesFondsSalons\(\);/);
  assert.match(light, /#messages\.a-fond-salon \{/);
  assert.match(light, /fil\.style\.setProperty\("--salon-voile"/, 'l\'opacité devient le voile');
  for (const f of ['public/nuit.css', 'public/bureau-frutiz.css']) {
    assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /#messages\.a-fond-salon \{/, f);
  }
});
