/*
 * SIROCCO, UN CIRCUIT COMME LES AUTRES — on parie dessus, on y fait ses quêtes.
 *
 * Le septième circuit de Burning Kiwi est arrivé en janvier 2027, après les
 * paris et les quêtes : tout ce qui comptait « six circuits » pouvait l'oublier
 * sans rien dire. Ces tests jouent la vraie suite des choses, sur le serveur :
 *   · LE DÉFI AU DOIGT le tire dès qu'on l'a couru, même avant son premier jour
 *     de Challenge (son record est alors celui de la course libre) ;
 *   · UN DÉFI DE GROMELIN et UNE QUÊTE CRÉÉE DANS L'ADMIN se relèvent dessus ;
 *   · LES PARIS disent quel circuit se court demain, et un podium gagné sur
 *     Sirocco règle les mises — le pot comme le défi médaille.
 *
 * Il faut un Postgres sur 5433 (les paris vivent en base) ; sans lui, les tests
 * se passent. Des joueurs inventés, une base à part, supprimée à chaque départ.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { Client } = require('pg');
const WebSocket = require(path.join(__dirname, '..', 'node_modules', 'ws'));

const ROOT = path.join(__dirname, '..');
const Q = require(path.join(ROOT, 'quetes.js'));
const PORT = 4481;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-sirocco';
const DB = process.env.TEST_DATABASE_URL_SIROCCO || 'postgres://postgres@127.0.0.1:5433/frutiparc_sirocco';
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-sirocco-pq-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ADMIN = { 'x-admin-key': CLE };

let proc = null, dispo = false;
async function sql(q, params) {
  const c = new Client({ connectionString: DB });
  await c.connect();
  try { return (await c.query(q, params)).rows; } finally { await c.end(); }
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
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: DB, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: CLE, XMLSOCKET_PORT: String(PORT + 1), FRUTISCORE_PORT: String(PORT + 2), FRUTI_DATA_DIR: DONNEES,
    }),
    stdio: 'ignore',
  });
  for (let i = 0; i < 200 && !dispo; i++) {
    try {
      dispo = (await fetch(BASE + '/api/bkiwi/daily')).ok
        && (await sql(`SELECT 1 FROM information_schema.tables WHERE table_name = 'challenge_paris'`)).length > 0;
    } catch { /* pas encore */ }
    if (!dispo) await wait(250);
  }
});
after(() => {
  if (proc) proc.kill('SIGKILL');
  fs.rmSync(DONNEES, { recursive: true, force: true });
});

const post = (url, corps, entetes) => fetch(BASE + url, { method: 'POST',
  headers: Object.assign({ 'Content-Type': 'application/json' }, entetes || {}), body: JSON.stringify(corps) }).then((r) => r.json());
const lire = (url) => fetch(BASE + url).then((r) => r.json());
const sids = {};
async function compte(pseudo, kikooz) {
  const corps = { username: pseudo, password: 'secret123' };
  await post('/api/auth/register', corps);
  sids[pseudo] = (await post('/api/auth/login', corps)).sid;
  assert.ok(sids[pseudo], pseudo);
  if (kikooz) await fetch(BASE + '/api/admin/users/' + pseudo, { method: 'PATCH', headers: Object.assign({ 'Content-Type': 'application/json' }, ADMIN), body: JSON.stringify({ kikooz }) });
}
const solde = async (u) => (await lire('/api/paris?sid=' + sids[u])).solde;
async function soldeVaut(u, n) {
  let v = null;
  for (let i = 0; i < 40; i++) { v = await solde(u); if (v === n) return v; await wait(100); }
  return v;
}
/** Une course LIBRE sur Sirocco (gm=3 : le classement permanent, pas le Challenge). */
async function course(u, ms, doigt) {
  const r = await fetch(BASE + '/api/saveScore', { method: 'POST',
    body: new URLSearchParams({ sid: sids[u], game: 'bkiwi', m: '0', score: String(ms), data: 'Kiwix:2:1', track: '6', gm: '3', doigt: doigt ? '1' : '0' }) }).then((x) => x.json());
  assert.strictEqual(r.rankingId, 'bkiwi_track6_classic');
  await wait(300);
}
const jourParis = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + n * 86400000));
const carnet = (u) => lire('/api/quetes/etat?sid=' + sids[u]);

test('le défi au doigt tire Sirocco dès qu’il a été couru, avant même son premier Challenge', async (t) => {
  if (!dispo) return t.skip('Postgres indisponible sur 5433');
  for (const u of ['sable', 'dune', 'ronchon']) await compte(u, 100);
  assert.ok((await post('/api/admin/quetes', { ouverture: 'tous', mode: 'individuelles' }, ADMIN)).ok);
  assert.ok(!(await carnet('dune')).quetes.some((q) => q.doigt), 'aucun circuit couru : pas de défi');
  await course('sable', 110000);
  await course('sable', 106000);                       // le meilleur des deux fait le record
  const dg = (await carnet('dune')).quetes.find((q) => q.doigt);
  assert.ok(dg, 'le défi est posé');
  assert.strictEqual(dg.id, 'doigt-6');
  assert.match(dg.titre, /^Boucle Sirocco au doigt en moins de 2 min 01/);   // 1 min 46 s + 15 s
  const avant = await solde('dune');
  await course('dune', 120000);
  assert.ok(!(await carnet('dune')).quetes.find((q) => q.doigt).fait, 'au clavier, ça ne compte pas');
  await course('dune', 120500, true);
  assert.strictEqual(await soldeVaut('dune', avant + dg.gain), avant + dg.gain, 'au doigt, Gromelin paie');
  // Une mise à prix, elle, attend le premier temps du Challenge.
  assert.ok(!((await carnet('dune')).primes || []).some((p) => /^bkiwi_track6/.test(p.rk)));
});

test('un défi de Gromelin sur Sirocco : proposé dans la loge, relevé en course, payé', async (t) => {
  if (!dispo) return t.skip('Postgres indisponible sur 5433');
  assert.ok((await post('/api/admin/costumes', { pnj: 'gromelin', ajouter: 'ronchon' }, ADMIN)).ok);
  const loge = await lire('/api/costume/gromelin/defis?catalogue=1&sid=' + sids.ronchon);
  const kiwi = loge.catalogue.find((g) => g.groupe === 'Burning Kiwi').mesures.map((m) => m.cle);
  assert.ok(kiwi.includes('bkiwi-circuit6') && kiwi.includes('bkiwi-doigt6'), kiwi.join(' '));
  // On lance un défi en scène : le costume, puis le salon.
  const { ticket } = await post('/api/costume/endosser', { sid: sids.ronchon, pnj: 'gromelin' });
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`);
  let recu = '';
  ws.on('message', (d) => { recu += d.toString('utf8'); });
  const voir = async (re) => { for (let i = 0; i < 150 && !re.test(recu); i++) await wait(40); assert.match(recu, re); };
  try {
    await new Promise((ok, non) => { ws.on('open', ok); ws.on('error', non); });
    ws.send(`<k l="" s="${ticket}" lc="1" la="fr" />\0`);
    await voir(/<k/);
    ws.send('<o g="pomme" />\0');
    await voir(/<o [^>]*g="pomme"/);
    const d = await post('/api/costume/gromelin/defi', { sid: sids.ronchon, cible: 'sable', mesure: 'bkiwi-circuit6', seuil: '1:45', echeance: loge.dimanche, gain: 20 });
    assert.ok(d.ok, JSON.stringify(d));
    const avant = await solde('sable');
    await course('sable', 105500);
    assert.strictEqual(await solde('sable'), avant, '1 min 45 s 50 : raté de peu');
    await course('sable', 104000);
    assert.strictEqual(await soldeVaut('sable', avant + 20), avant + 20, 'relevé, et payé');
  } finally { ws.close(); }
});

test('une quête créée dans l’admin sur Sirocco : son titre, et la course qui la fait', () => {
  const R = Q.reglagesNormalises({ perso: [{ id: 'perso-1', mesure: 'bkiwi-circuit6', seuil: 110000, niveau: 'difficile' }] });
  const def = Q.definition('perso-1', R);
  assert.strictEqual(Q.titre(def), 'Boucle Sirocco en moins de 1 min 50 s');
  const apres = (etat, rk, v) => Q.appliquer(def, etat, { type: 'score', rk, v, challenge: false, jeu: 'bkiwi', data: '' }, '2027-01-06') || etat;
  let etat = apres({}, 'bkiwi_track0_classic', 60000);
  assert.ok(!Q.estFaite(def, etat), 'Green Hill ne compte pas pour Sirocco');
  etat = apres(etat, 'bkiwi_track6_classic', 112000);
  assert.ok(!Q.estFaite(def, etat));
  assert.ok(Q.estFaite(def, apres(etat, 'bkiwi_track6_classic', 109000)));
});

test('les paris : la page nomme le circuit de demain ; un podium sur Sirocco règle le pot et le défi médaille', async (t) => {
  if (!dispo) return t.skip('Postgres indisponible sur 5433');
  assert.ok((await post('/api/admin/quetes', { ouverture: 'ferme' }, ADMIN)).ok);   // les soldes ne comptent que les paris
  // Un mois de Burning Kiwi derrière soi, pour que le défi médaille ait une cote.
  for (let i = 2; i <= 30; i++) {
    const jour = jourParis(-i), rk = `bkiwi_track${i % 7}_challenge`;
    for (const [r, u] of ['ronchon', 'dune', 'sable', 'passant'].entries()) {
      await sql(`INSERT INTO challenge_score_archive (day_key, ranking_id, username, score) VALUES ($1, $2, $3, $4)`, [jour, rk, u, 90000 + r]);
      if (r < 3) await sql(`INSERT INTO challenge_medals (username, ranking_id, game, rank, medal, awarded_day) VALUES ($1, $2, 'bkiwi', $3, $4, $5)`,
        [u, rk, r + 1, ['or', 'argent', 'bronze'][r], jour]);
    }
  }
  assert.ok((await post('/api/admin/paris-challenge', { actif: true, jeuxDuJour: { jeux: ['bkiwi', 'swapou2_classic'] } }, ADMIN)).ok);
  const e = await lire('/api/paris/challenge?sid=' + sids.dune);
  // Le circuit de demain, recalculé ici : sept circuits, un cran de plus par semaine.
  const d = new Date(jourParis(1) + 'T00:00:00Z'), an = d.getUTCFullYear();
  const q = Math.round((d - Date.UTC(an, 0, 0)) / 86400000);
  const rang = an < 2027 ? q % 6 : (1 + Math.floor((q - 1) / 7) + (q - 1) % 7) % 7;
  const nom = ['Green Hill', 'Banana Derby', 'Terre Grise', 'Solstice', 'Jupiter IV', 'Mistral Kiwi', 'Sirocco'][rang];
  assert.strictEqual(e.jeux.find((j) => j.cle === 'bkiwi').circuit, nom);
  assert.strictEqual(e.defi.jeux.find((j) => j.cle === 'bkiwi').circuit, nom);
  assert.ok(!('circuit' in e.jeux.find((j) => j.cle !== 'bkiwi')), 'les autres jeux n’en ont pas');

  const parier = (u, type, choix, mise) => post('/api/paris/challenge', { sid: sids[u], jeu: 'bkiwi', type, choix, mise });
  assert.ok((await parier('dune', 'or', 'sable', 10)).ok);
  assert.ok((await parier('ronchon', 'or', 'ronchon', 6)).ok);
  const defi = await parier('sable', 'defi_or', 'sable', 5);
  assert.ok(defi.ok && defi.retour > 5, JSON.stringify(defi));
  // La nuit passe : les mises deviennent celles d'hier, et hier on courait Sirocco.
  await sql(`UPDATE challenge_paris SET jour = $1`, [jourParis(-1)]);
  for (const [u, ms] of [['sable', 101000], ['dune', 103000], ['ronchon', 108000]]) {
    const r = await fetch(`${BASE}/api/admin/scores/${u}/bkiwi_track6_challenge`, { method: 'PATCH',
      headers: Object.assign({ 'Content-Type': 'application/json' }, ADMIN), body: JSON.stringify({ score: ms, data: 'Kiwix:2:1' }) }).then((x) => x.json());
    assert.ok(r.ok, JSON.stringify(r));
  }
  assert.ok((await post('/api/admin/challenge/roll', {}, ADMIN)).ok);
  // (On lit le règlement ligne par ligne : au solde s'ajoutent les kikooz des médailles.)
  let lignes = [];
  for (let n = 0; n < 40; n++) {
    lignes = await sql(`SELECT username, type, statut, gain FROM challenge_paris ORDER BY type, username`);
    if (lignes.every((l) => l.statut !== 'ouvert')) break;
    await wait(100);
  }
  assert.deepStrictEqual(lignes.map((l) => [l.username, l.type, l.statut, Number(l.gain)]), [
    ['sable', 'defi_or', 'gagne', defi.retour],        // le défi médaille, à sa cote
    ['dune', 'or', 'gagne', 16],                       // sable en or : tout le pot à dune
    ['ronchon', 'or', 'perdu', 0],
  ]);
  const hier = (await lire('/api/paris/challenge?sid=' + sids.dune)).hier;
  assert.deepStrictEqual(hier.podiums.map((p) => p.podium), [['sable', 'dune', 'ronchon']]);
});
