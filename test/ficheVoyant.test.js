/*
 * Le voyant de jeu sur la FICHE d'un frutiz (/light).
 *
 * L'en-tête ne montrait qu'un point de présence — connecté, ou pas —, ce que la
 * liste des connectés dit déjà. Le voyant, lui, dit ce qu'on ne lit nulle part
 * ailleurs sur la fiche : qu'il est AU MILIEU d'une partie. On veut le savoir
 * avant de redémarrer le serveur, pas après.
 *
 * Le cycle complet, contre un vrai serveur : la fiche d'un joueur au repos, la
 * même pendant qu'il joue, et la même quand il a fini.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require(path.join(__dirname, '..', 'node_modules', 'ws'));

const ROOT = path.join(__dirname, '..');
const PORT = 3463;
const BASE = `http://127.0.0.1:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SUF = String(Date.now()).slice(-6);

let proc = null;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      XMLSOCKET_PORT: '5200', FRUTISCORE_PORT: '5201', DATABASE_URL: '',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', () => {});
  proc.stderr.on('data', () => {});
  for (let i = 0; i < 160; i++) {
    try { if ((await fetch(BASE + '/api/loadFrutiSlots?game=snake3')).ok) return; } catch {}
    await wait(250);
  }
  throw new Error('serveur indisponible');
});
after(() => { if (proc) proc.kill('SIGKILL'); });

const json = (r) => r.json();
async function inscrire(pseudo) {
  const body = JSON.stringify({ username: pseudo, password: 'secret123' });
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const j = await json(await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }));
  assert.ok(j.sid, 'session de ' + pseudo);
  return j.sid;
}
// Une socket de chat : c'est ELLE que le serveur lit pour savoir qui joue.
async function brancher(pseudo, sid) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`);
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  ws.send(`<k l="${pseudo}" s="${sid}" lc="1" />\0`);
  await wait(400);
  ws.send('<o g="pomme" />\0');
  await wait(400);
  return ws;
}
const fiche = async (sid, qui) =>
  json(await fetch(`${BASE}/api/light/fiche?sid=${sid}&u=${encodeURIComponent(qui)}`));

test('la fiche montre le voyant du jeu pendant la partie, le point sinon', async () => {
  const JOUEUR = 'ficheJoue' + SUF;
  const OBS = 'ficheObs' + SUF;
  const sidJoueur = await inscrire(JOUEUR);
  const sidObs = await inscrire(OBS);

  // ── 1. Hors ligne : ni présence, ni jeu. ──
  let f = await fiche(sidObs, JOUEUR);
  assert.equal(f.ok, true, 'la fiche répond');
  assert.equal(f.enLigne, false, 'il n\'est pas là');
  assert.equal(f.jeu, '', 'et ne joue à rien');

  // ── 2. Connecté, au repos : présent, mais aucune partie. ──
  const ws = await brancher(JOUEUR, sidJoueur);
  try {
    f = await fiche(sidObs, JOUEUR);
    assert.equal(f.enLigne, true, 'il est en ligne');
    assert.equal(f.jeu, '', 'et ne joue toujours à rien');

    // ── 3. En partie : le voyant du jeu. ──
    const entrer = (jeu, on) => fetch(`${BASE}/api/light/jeu-en-cours`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid: sidJoueur, jeu, on: on ? '1' : '0' }),
    });
    assert.equal((await entrer('minipixiz', true)).status, 200, 'il entre en partie');
    await wait(300);
    f = await fiche(sidObs, JOUEUR);
    assert.equal(f.jeu, 'minipixiz', 'la fiche dit à quoi il joue');
    assert.equal(f.enLigne, true, 'sans perdre la présence');

    // ── 4. Swapou : le nom publié est celui des ASSETS, pas celui du SWF. ──
    assert.equal((await entrer('minipixiz', false)).status, 200);
    assert.equal((await entrer('swapou2', true)).status, 200, 'il passe à Swapou');
    await wait(300);
    f = await fiche(sidObs, JOUEUR);
    assert.equal(f.jeu, 'swapou',
      'le serveur publie « swapou » — le fichier voyant_swapou.png existe, pas voyant_swapou2.png');

    // ── 5. La vue « tout le site » dit la même chose. ──
    const enLigne = await json(await fetch(`${BASE}/api/light/online?sid=${sidObs}`));
    const ligne = (enLigne.users || []).find((x) => String(x.pseudo).toLowerCase() === JOUEUR.toLowerCase());
    assert.ok(ligne, 'il figure dans la liste du site');
    assert.equal(ligne.jeu, 'swapou', 'et avec le même nom que la fiche');

    // ── 6. Fin de partie : le point de présence revient. ──
    assert.equal((await entrer('swapou2', false)).status, 200, 'il sort de partie');
    await wait(300);
    f = await fiche(sidObs, JOUEUR);
    assert.equal(f.jeu, '', 'plus de voyant');
    assert.equal(f.enLigne, true, 'mais toujours présent');
  } finally { try { ws.close(); } catch {} }

  // ── 7. Déconnecté en pleine partie : plus de voyant non plus. ──
  await wait(600);
  f = await fiche(sidObs, JOUEUR);
  assert.equal(f.enLigne, false, 'la socket fermée l\'éteint');
  assert.equal(f.jeu, '', 'et le voyant avec');
});

// LE VOYANT QUI RESTAIT ALLUMÉ. Changer d'humeur pendant une partie renvoyait
// au serveur les quatre caractères du statut, donc aussi le code du jeu que le
// serveur venait d'y mettre — et le serveur le gardait comme une déclaration du
// joueur : la partie finie, le voyant restait.
test('changer d’humeur pendant une partie ne recolle pas le jeu au joueur ensuite', async () => {
  const JOUEUR = 'ficheHumeur' + SUF;
  const OBS = 'ficheHumObs' + SUF;
  const sidJoueur = await inscrire(JOUEUR);
  const sidObs = await inscrire(OBS);
  const ws = await brancher(JOUEUR, sidJoueur);
  const recus = [];
  ws.on('message', (m) => recus.push(String(m)));
  const entrer = (on) => fetch(`${BASE}/api/light/jeu-en-cours`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sid: sidJoueur, jeu: 'minipixiz', on: on ? '1' : '0' }),
  });
  try {
    await entrer(true);
    await wait(300);
    assert.equal((await fiche(sidObs, JOUEUR)).jeu, 'minipixiz', 'il joue');
    // Un vieux client : il renvoie le code du jeu (0c = 12, Mini-Pixiz) avec sa nouvelle humeur.
    ws.send('<af s="00c3" />\0');
    await wait(300);
    // L'accusé dit le voyant vrai : la partie en cours.
    assert.ok(recus.some((m) => /<af s="00c3"/.test(m)), 'l’accusé garde le voyant de la partie : ' + recus.slice(-3).join(' | '));
    assert.equal((await fiche(sidObs, JOUEUR)).jeu, 'minipixiz', 'toujours en partie');
    // La partie finie, plus rien : le code renvoyé n'a pas été retenu.
    await entrer(false);
    await wait(300);
    assert.equal((await fiche(sidObs, JOUEUR)).jeu, '', 'le voyant s’éteint avec la partie');
    // Le forum, lui, reste une déclaration du client.
    ws.send('<af s="0013" />\0');
    await wait(300);
    assert.equal((await fiche(sidObs, JOUEUR)).jeu, 'forum', 'le forum se déclare toujours');
    ws.send('<af s="0003" />\0');
    await wait(300);
    assert.equal((await fiche(sidObs, JOUEUR)).jeu, '', 'et se retire');
  } finally { ws.close(); }
  // Le light ne renvoie plus jamais un code de jeu.
  const LIGHT = require('node:fs').readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  assert.match(LIGHT, /: \(s\.substring\(1, 3\) === "01" \? "01" : "00"\);/);
});

// LA BOUILLE DE PÈRE MELIN REDEVENAIT LE SAC À PATATES. Ouvrir sa fiche demande
// le suivi de son statut PAR SON NOM AFFICHÉ (« père melin ») ; le serveur n'y
// voyait aucun compte et répondait par la bouille de base — que le salon
// montrait ensuite à sa place.
test('suivre Père Melin par son nom affiché rend SA bouille, pas celle de base', async () => {
  const QUI = 'ficheMelin' + SUF;
  const sid = await inscrire(QUI);
  const ws = await brancher(QUI, sid);
  const recus = [];
  ws.on('message', (m) => recus.push(String(m)));
  try {
    ws.send('<z><u u="père melin" /></z>\0');
    await wait(300);
    ws.send('<z u="Père Melin" />\0');
    await wait(300);
    const traces = recus.filter((m) => /u="Père Melin"/.test(m));
    assert.equal(traces.length, 2, 'les deux formes de la demande répondent : ' + recus.slice(-3).join(' | '));
    for (const t of traces) assert.match(t, /f="0d00000100000Q00000m0Q0Q"/, t);
    // Et sa fiche, par le même nom, dit la même bouille.
    const f = await fiche(sid, 'Père Melin');
    assert.equal(f.bouille, '0d00000100000Q00000m0Q0Q');
  } finally { ws.close(); }
});
