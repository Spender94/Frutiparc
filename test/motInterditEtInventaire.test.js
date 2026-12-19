/*
 * LE MOT QUI A VALU LA TOTOCHE, LA TOTOCHE QU'ON ENLÈVE, L'INVENTAIRE À JOUR.
 *
 *   · l'auto-modération retire une ligne avant que quiconque la lise :
 *     l'équipe présente au salon (modérateurs, animateurs) reçoit la phrase,
 *     le mot en surbrillance ; les autres joueurs, non ;
 *   · un modérateur enlève une totoche d'un clic (trame `unmute`) ;
 *   · l'inventaire dessine chaque accessoire sur la bouille D'AUJOURD'HUI, et
 *     plus sur celle du jour de l'achat.
 *
 * PostgreSQL de test requis (port 5433), sinon les cas vivants sont sautés.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Client } = require('pg');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const PORT = 3793;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-mot-interdit';
const DB = process.env.TEST_DATABASE_URL_MOTINTERDIT || 'postgres://postgres@127.0.0.1:5433/frutiparc_motinterdit';
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-motinterdit-'));
const SAUT = 'pas de base PostgreSQL de test disponible';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const J = { 'Content-Type': 'application/json' };
const ADMIN = Object.assign({ 'x-admin-key': CLE }, J);
const lire = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const SALON = 'poire';

let proc = null, dispo = false;
const sids = {}, S = {};
async function sql(q, params) {
  const c = new Client({ connectionString: DB });
  await c.connect();
  try { return (await c.query(q, params)).rows; } finally { await c.end(); }
}
async function socket(pseudo) {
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
  const s = {
    trames, envoyer: (x) => ws.send(x + '\0'), fermer: () => ws.terminate(),
    attendre: async (pred, quoi) => {
      for (let i = 0; i < 120; i++) { const t = trames.find(pred); if (t) return t; await wait(50); }
      throw new Error(`${pseudo} : ${quoi} — jamais reçu. ${trames.join(' ').slice(-900)}`);
    },
  };
  s.envoyer(`<k l="${pseudo}" s="${sids[pseudo]}" lc="1" la="fr" />`);
  await s.attendre((t) => t.startsWith('<k'), 'identification');
  s.envoyer(`<o g="${SALON}" />`);
  await s.attendre((t) => t.includes(`g="${SALON}"`), 'entrée au salon');
  return s;
}

before(async () => {
  const admin = new Client({ connectionString: DB.replace(/\/[^/]+$/, '/postgres') });
  try {
    await admin.connect();
    const nom = DB.split('/').pop();
    await admin.query(`DROP DATABASE IF EXISTS ${nom}`);
    await admin.query(`CREATE DATABASE ${nom}`);
    dispo = true;
  } catch { /* pas de base */ }
  try { await admin.end(); } catch { /* rien */ }
  if (!dispo) return;
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, { PORT: String(PORT), DATABASE_URL: DB, REGISTER_MAX: '1000',
      REGISTER_DAILY_MAX: '1000', ADMIN_KEY: CLE, XMLSOCKET_PORT: '5793', FRUTISCORE_PORT: '5794', FRUTI_DATA_DIR: DONNEES }),
  });
  let pret = false;
  for (let i = 0; i < 160 && !pret; i++) {
    try { pret = ((await (await fetch(BASE + '/api/forum/index')).json()).categories || []).length > 0; } catch { /* pas prêt */ }
    if (!pret) await wait(250);
  }
  assert.ok(pret, 'serveur prêt');
  for (const p of ['fautif', 'modo', 'anim', 'temoin']) {
    const body = JSON.stringify({ username: p, password: 'secret123' });
    await fetch(BASE + '/api/auth/register', { method: 'POST', headers: J, body });
    sids[p] = (await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: J, body })).json()).sid;
  }
  for (const [p, role] of [['modo', { is_moderator: true }], ['anim', { is_animator: true }]]) {
    assert.ok((await fetch(BASE + '/api/admin/users/' + p, { method: 'PATCH', headers: ADMIN, body: JSON.stringify(role) })).ok);
  }
  for (const p of ['fautif', 'modo', 'anim', 'temoin']) S[p] = await socket(p);
});
after(() => {
  Object.values(S).forEach((s) => s.fermer());
  if (proc) proc.kill('SIGKILL');
  try { fs.rmSync(DONNEES, { recursive: true, force: true }); } catch { /* déjà parti */ }
});

test('le mot interdit : l’équipe le lit en surbrillance, les joueurs non', async (t) => {
  if (!dispo) return t.skip(SAUT);
  S.fautif.envoyer(`<t g="${SALON}" t="m" p="">t&apos;es une Pétasse &amp; voilà</t>`);
  for (const p of ['modo', 'anim']) {
    const x = await S[p].attendre((l) => l.includes('st="tm"'), 'le mot interdit');
    assert.match(x, /iu="fautif"/i);
    assert.match(x, /im="Pétasse"/, 'tel qu’il a été tapé, accent et majuscule compris');
    assert.match(x, /ia="t(&apos;|&#39;|')es une "/);
    assert.match(x, /ip=" &amp; voilà"/);
    assert.match(x, /<b><font color="#C10000">Pétasse<\/font><\/b>/, 'le bureau Flash le lit dans le corps');
  }
  await S.temoin.attendre((l) => l.includes('a été totoché'), 'l’annonce');
  await wait(300);
  for (const p of ['temoin', 'fautif']) {
    assert.ok(!S[p].trames.some((l) => /st="tm"|Pétasse/.test(l)), `${p} ne voit pas le mot`);
  }
  const j = await sql(`SELECT detail FROM moderation_logs WHERE target_username = 'fautif' AND action = 'totoche'`);
  assert.deepEqual(j.map((r) => r.detail), ['mots interdits : « Pétasse »']);
});

test('la totoche de l’annonce n’est cliquable que chez les modérateurs', async (t) => {
  if (!dispo) return t.skip(SAUT);
  const annonce = (p) => S[p].trames.find((l) => l.includes('a été totoché'));
  assert.match(annonce('modo'), /dt="fautif"/i);
  for (const p of ['anim', 'temoin', 'fautif']) assert.doesNotMatch(annonce(p), / dt="/, p);
});

test('la fiche dit la totoche : c’est le visage du salon', async (t) => {
  if (!dispo) return t.skip(SAUT);
  const fiche = async (u) => (await fetch(`${BASE}/api/light/fiche?sid=${sids.modo}&u=${u}`)).json();
  assert.equal((await fiche('fautif')).humeur, 7);
  assert.equal((await fiche('temoin')).humeur, 0);
  const L = lire('public/light.html');
  assert.match(L, /FPBouilleVignette\.html\(d\.bouille, \{ humeur: humeurDe\(ficheEtat\.pseudo\) \}\)/);
  assert.match(L, /poserHumeur\(cle, d\.humeur\)/);
  assert.match(L, /majPortraitsFiches\(\);/);
});

test('détotocher : un modérateur le peut, un animateur non', async (t) => {
  if (!dispo) return t.skip(SAUT);
  S.anim.envoyer('<ba u="fautif" />');
  await wait(400);
  assert.ok(!S.fautif.trames.some((l) => l.startsWith('<bc')), 'l’animateur est refusé');
  S.modo.envoyer('<ba u="fautif" />');
  await S.fautif.attendre((l) => l.startsWith('<bc'), 'la fin de la peine');
  await S.modo.attendre((l) => l.startsWith('<ba'), 'l’accusé');
  S.fautif.envoyer(`<t g="${SALON}" t="m" p="">pardon tout le monde</t>`);
  await S.temoin.attendre((l) => l.includes('pardon tout le monde'), 'sa parole retrouvée');
  // Une seconde fois : il n'est plus totoché, on ne lui redit rien.
  const avant = S.fautif.trames.filter((l) => l.startsWith('<bc')).length;
  S.modo.envoyer('<ba u="fautif" />');
  await wait(400);
  assert.equal(S.fautif.trames.filter((l) => l.startsWith('<bc')).length, avant);
});

test('un message « /! » ne livre que le mot, pas la phrase', async (t) => {
  if (!dispo) return t.skip(SAUT);
  S.modo.trames.length = 0;
  S.fautif.envoyer(`<t g="${SALON}" t="m" p="">/! temoin un secret, salope</t>`);
  const x = await S.modo.attendre((l) => l.includes('st="tm"'), 'le mot interdit');
  assert.match(x, /im="salope"/);
  assert.doesNotMatch(x, /secret/);
});

test('l’inventaire : chaque accessoire sur la bouille d’aujourd’hui', async (t) => {
  if (!dispo) return t.skip(SAUT);
  const sid = sids.temoin;
  const poser = (b) => fetch(`${BASE}/do/eb?sid=${sid}&b=${b}`);
  const lignes = async () => [...(await (await fetch(`${BASE}/ff/ls?uid=inv_accessories&sid=${sid}`)).text())
    .matchAll(/<e u="([^"]+)"[^>]*>[^\n]*\n([^<]*)<\/e>/g)].map((m) => ({ uid: m[1], etat: m[2] }));
  await poser('000305070b0f0m0000000000');
  const r = await (await fetch(BASE + '/api/admin/donner', { method: 'POST', headers: ADMIN,
    body: JSON.stringify({ username: 'temoin', shopId: 103 }) })).json();
  assert.equal(r.ok, true, JSON.stringify(r));
  const avant = (await lignes()).find((l) => l.uid === 'shop_103');
  assert.ok(avant, 'l’accessoire est dans l’inventaire');
  assert.notEqual(avant.etat.slice(15), '000000000');
  // Il change de tête : l'accessoire suit, sans rien perdre de lui-même.
  const neuve = '000104020a0c0k0000000000';
  await poser(neuve);
  const apres = await lignes();
  assert.equal(apres.find((l) => l.uid === 'shop_103').etat, neuve.slice(0, 15) + avant.etat.slice(15));
  for (const l of apres) assert.equal(l.etat.slice(0, 15), neuve.slice(0, 15), l.uid);
});

test('côté page : le clic enlève la totoche, l’inventaire se relit', () => {
  const L = lire('public/light.html'), B = lire('public/bureau-frutiz.js');
  assert.match(L, /if \(estTotoche\(p\)\) \{ detotocher\(p\); return; \}/);
  assert.match(L, /wsSend\('<ba u="' \+ xmlEscape\(pseudo\) \+ '" \/>'\);/);
  assert.match(L, /"light\.confirmerKick"[^\n]*function \(\) \{\s*wsSend\('<l u=/, 'éjecter : après le Oui');
  assert.match(L, /"light\.confirmerBan"[^\n]*function \(\) \{\s*wsSend\('<m u=/, 'bannir : après le Oui');
  assert.match(L, /confirmerTotoche\(T\("light\.confirmerDetotoche"/, 'une confirmation, dans la popin du site');
  assert.match(L, /el\("mark", "mot-interdit"\)/);
  assert.match(L, /loadAccessories\(\);\s*\n\s*chargerInventaire\(true\);/);
  assert.match(B, /if \(entrees\[i\]\.type === 'bouille'\) cleCase \+=/);
});
