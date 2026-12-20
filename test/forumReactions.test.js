/*
 * LES RÉACTIONS DU FORUM — un smiley posé sur un message.
 *
 *   · une seule par joueur et par message : en choisir une autre remplace la
 *     sienne, un code vide la retire ;
 *   · les plus nombreuses d'abord, avec les pseudos de chacune ;
 *   · les smileys du stand Miniwave ne servent qu'à qui les a achetés.
 *
 * Elles sont EN SOMMEIL par défaut (vote des joueurs) : le serveur ne les
 * allume qu'avec FORUM_REACTIONS=1, que ce test pose.
 *
 * La partie serveur demande une vraie base (TEST_DATABASE_URL, ou Postgres sur
 * 5433) ; sans elle, elle est sautée.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Client } = require(path.join(__dirname, '..', 'node_modules', 'pg'));

const ROOT = path.join(__dirname, '..');
const lire = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const PORT = 3581;
const BASE = `http://127.0.0.1:${PORT}`;
const DB = process.env.TEST_DATABASE_URL || 'postgres://postgres@127.0.0.1:5433/frutiparc_forumreactions';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (r) => r.json();

test('source : le serveur accepte exactement les smileys que le forum propose', () => {
  const html = lire('public/fb/index.html');
  const table = (nom) => [...html.split('var ' + nom + ' = [')[1].split('\n];')[0].matchAll(/code: '([^']+)'/g)].map((m) => m[1]);
  const serveur = lire('server.js');
  const bloc = (nom) => serveur.split('const ' + nom + ' = [')[1].split('\n];')[0];
  assert.deepEqual([...bloc('FORUM_SMILEYS').matchAll(/'([^']+)'/g)].map((m) => m[1]), table('EMOTICONS'));
  assert.deepEqual([...bloc('MINIWAVE_FORUM_SMILEYS').matchAll(/code: '([^']+)'/g)].map((m) => m[1]), table('MINIWAVE_EMOTICONS'));
});

test('source : les réactions sont au pied du message, et suivent le compte du joueur', () => {
  const html = lire('public/fb/index.html');
  const pied = html.indexOf(`if (p.updatedAt) html += '<div class="post-edited">'`);
  const reac = html.indexOf(`html += '<div class="reactions" id="reactions-`);
  assert.ok(pied > 0 && reac > pied, 'après le texte, la signature et la date d’édition');
  const db = lire('db.js');
  assert.match(db, /\['forum_reactions', 'username', 'brut'\]/, 'compte supprimé : ses réactions partent');
  assert.match(db, /\['forum_reactions', 'username'\],/, 'renommage : elles suivent le pseudo');
  assert.match(db, /forum_reactions: await q\(/, 'export de ses données');
});

test('source : en sommeil par défaut', () => {
  const serveur = lire('server.js');
  assert.match(serveur, /const FORUM_REACTIONS = process\.env\.FORUM_REACTIONS === '1';/);
  assert.match(serveur, /\/reaction', async \(req, res\) => \{\n  if \(!FORUM_REACTIONS\) return res\.status\(404\)/);
  assert.match(lire('public/fb/index.html'), /!currentTopicData\.reactionsActives\) return '';/);
});

let proc = null, dispo = false;
async function baseNeuve() {
  const admin = new Client({ connectionString: DB.replace(/\/[^/]+$/, '/postgres') });
  try {
    await admin.connect();
    const nom = DB.split('/').pop();
    if (nom !== 'postgres') {
      await admin.query(`DROP DATABASE IF EXISTS ${nom}`);
      await admin.query(`CREATE DATABASE ${nom}`);
    }
    await admin.end();
    return true;
  } catch { try { await admin.end(); } catch {} return false; }
}
before(async () => {
  dispo = await baseNeuve();
  if (!dispo) return;
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: DB, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: 'cle-reactions', FORUM_REACTIONS: '1', XMLSOCKET_PORT: '5402', FRUTISCORE_PORT: '5403',
    }),
    stdio: 'ignore',
  });
  for (let i = 0; i < 160; i++) {
    try {
      const index = await json(await fetch(BASE + '/api/forum/index'));
      if ((index.categories || []).some((c) => (c.boards || []).length)) return;
    } catch {}
    await wait(250);
  }
  throw new Error('serveur ou schéma indisponible');
});
after(() => { if (proc) proc.kill('SIGKILL'); });

const poster = (route, corps) => fetch(BASE + route, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
});
async function inscrire(pseudo) {
  const compte = { username: pseudo, password: 'secret123' };
  await poster('/api/auth/register', compte);
  const j = await json(await poster('/api/auth/login', compte));
  assert.ok(j.sid, 'session de ' + pseudo);
  return j.sid;
}

test('poser, regrouper, remplacer, retirer', async (t) => {
  if (!dispo) return t.skip('Postgres indisponible');
  const [a, b, c] = [await inscrire('ReacA'), await inscrire('ReacB'), await inscrire('ReacC')];
  const index = await json(await fetch(BASE + '/api/forum/index?sid=' + a));
  const board = index.categories.flatMap((x) => x.boards || []).find((x) => x.name === 'Frutiz');
  const { topicId } = await json(await poster('/api/forum/topic', {
    sid: a, boardId: board.id, title: 'Un sujet à emoter', content: 'Un message assez long pour passer le seuil du forum.' }));
  const lireSujet = async (sid) => (await json(await fetch(`${BASE}/api/forum/topic/${topicId}?sid=${sid || ''}`))).posts[0];
  const id = (await lireSujet(a)).id;
  assert.deepEqual((await lireSujet(a)).reactions, []);
  const reagir = (sid, code) => poster(`/api/forum/post/${id}/reaction`, { sid, code });

  await reagir(a, ':)');
  await reagir(b, ':lol:');
  const r = await json(await reagir(c, ':lol:'));
  assert.deepEqual(r.reactions, [
    { code: ':lol:', joueurs: ['ReacB', 'ReacC'], mienne: true },
    { code: ':)', joueurs: ['ReacA'], mienne: false },
  ], 'la plus nombreuse d’abord, avec les pseudos');
  assert.deepEqual((await lireSujet('')).reactions.map((x) => x.mienne), [false, false], 'un visiteur les voit');

  // Une seule par personne : la seconde remplace la première, la répéter ne change rien.
  await reagir(a, ':lol:');
  const deux = (await json(await reagir(a, ':lol:'))).reactions;
  assert.deepEqual(deux.map((x) => [x.code, x.joueurs.length]), [[':lol:', 3]]);

  assert.deepEqual((await json(await reagir(b, ''))).reactions.map((x) => x.joueurs), [['ReacC', 'ReacA']]);

  assert.equal((await reagir('', ':)')).status, 401, 'sans session');
  assert.equal((await reagir(a, '<b>')).status, 400, 'code inconnu');
  assert.equal((await reagir(a, ':ravi:')).status, 403, 'smiley du stand non acheté');
  assert.equal((await poster('/api/forum/post/999999/reaction', { sid: a, code: ':)' })).status, 404);

  const supprime = await fetch(`${BASE}/api/forum/topic/${topicId}?sid=${a}`, { method: 'DELETE' });
  assert.ok(supprime.status < 500, 'un sujet emoté se supprime');
});
