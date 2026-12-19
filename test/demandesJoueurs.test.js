/*
 * LES DEMANDES DES JOUEURS, LOT DE DÉCEMBRE 2026.
 *
 * Le forum (le titre d'un sujet, son déplacement, le lien vers un message, le
 * texte masqué, le nom du forum dans une @mention, les pages en haut, les
 * pictos à la suite, le post-it non lu), « est confuse », le niveau suivant de
 * Jamajama et les anciens pseudos de la fiche.
 *
 * Les cas du forum vivent en base : PostgreSQL de test requis (port 5433),
 * sinon ils sont sautés.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..');
const PORT = 3791;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-demandes';
const DB = process.env.TEST_DATABASE_URL_DEMANDES || 'postgres://postgres@127.0.0.1:5433/frutiparc_demandes';
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-demandes-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const J = { 'Content-Type': 'application/json' };
const lire = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let proc = null, dispo = false;
const sids = {};
async function sql(q, params) {
  const c = new Client({ connectionString: DB });
  await c.connect();
  try { return (await c.query(q, params)).rows; } finally { await c.end(); }
}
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
async function appel(methode, url, qui, corps) {
  const r = await fetch(`${BASE}${url}${url.includes('?') ? '&' : '?'}sid=${qui ? sids[qui] : ''}`,
    { method: methode, headers: J, body: corps ? JSON.stringify(corps) : undefined });
  return { statut: r.status, corps: await r.json() };
}
const forums = {};

before(async () => {
  dispo = await baseNeuve();
  if (!dispo) return;
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: DB, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: CLE, XMLSOCKET_PORT: '5791', FRUTISCORE_PORT: '5792', FRUTI_DATA_DIR: DONNEES,
    }),
    stdio: 'ignore',
  });
  for (let i = 0; i < 160 && !forums.Annonces; i++) {
    try {
      const idx = await (await fetch(BASE + '/api/forum/index')).json();
      for (const b of (idx.categories || []).flatMap((c) => c.boards)) forums[b.name] = b.id;
    } catch { /* pas prêt */ }
    if (!forums.Annonces) await wait(250);
  }
  assert.ok(forums.Frutiz && forums.Annonces, 'les forums sont semés');
  for (const p of ['auteur', 'modo', 'anim', 'autre']) {
    const body = JSON.stringify({ username: p, password: 'secret123' });
    await fetch(BASE + '/api/auth/register', { method: 'POST', headers: J, body });
    sids[p] = (await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: J, body })).json()).sid;
    assert.ok(sids[p], p);
  }
  for (const [p, role] of [['modo', { is_moderator: true }], ['anim', { is_animator: true }]]) {
    const r = await fetch(BASE + '/api/admin/users/' + p, { method: 'PATCH',
      headers: Object.assign({ 'x-admin-key': CLE }, J), body: JSON.stringify(role) });
    assert.ok(r.ok);
  }
});
after(() => {
  if (proc) proc.kill('SIGKILL');
  try { fs.rmSync(DONNEES, { recursive: true, force: true }); } catch { /* déjà parti */ }
});
const SAUT = 'pas de base PostgreSQL de test disponible';

let sujet = null;
test('le titre d’un sujet : l’auteur et la modération, personne d’autre', async (t) => {
  if (!dispo) return t.skip(SAUT);
  const c = await appel('POST', '/api/forum/topic', 'auteur',
    { boardId: forums.Frutiz, title: 'Un titre avec une fote', content: 'Bonjour à tous les Frutiz !' });
  sujet = c.corps.topicId;
  assert.ok(sujet, JSON.stringify(c));
  const url = '/api/forum/topic/' + sujet;
  assert.equal((await appel('PUT', url, null, { title: 'x' })).statut, 401);
  assert.equal((await appel('PUT', url, 'autre', { title: 'Piraté' })).statut, 403);
  assert.equal((await appel('PUT', url, 'anim', { title: 'Piraté' })).statut, 403, 'un animateur ne modère que son forum');
  assert.equal((await appel('PUT', url, 'auteur', { title: '   ' })).statut, 400);
  assert.equal((await appel('PUT', url, 'auteur', { title: 'a'.repeat(201) })).statut, 400);
  assert.equal((await appel('PUT', url, 'auteur', { title: 'Un titre sans faute' })).statut, 200);
  let vu = (await appel('GET', url, 'auteur')).corps;
  assert.equal(vu.topic.title, 'Un titre sans faute');
  assert.deepEqual([vu.peutRenommer, vu.peutDeplacer], [true, false]);
  vu = (await appel('GET', url, 'autre')).corps;
  assert.deepEqual([vu.peutRenommer, vu.peutDeplacer], [false, false]);
  // Verrouillé : l'auteur n'y touche plus, la modération si.
  await appel('POST', url + '/lock', 'modo');
  assert.equal((await appel('PUT', url, 'auteur', { title: 'Encore' })).statut, 403);
  assert.equal((await appel('PUT', url, 'modo', { title: 'Corrigé' })).statut, 200);
  await appel('POST', url + '/lock', 'modo');
});

test('déplacer un sujet : les modérateurs seulement, vers un forum qui existe', async (t) => {
  if (!dispo) return t.skip(SAUT);
  const url = `/api/forum/topic/${sujet}/move`;
  for (const p of ['auteur', 'autre', 'anim']) {
    assert.equal((await appel('POST', url, p, { boardId: forums.Annonces })).statut, 403, p);
  }
  for (const boardId of [999999, 'x', null]) assert.equal((await appel('POST', url, 'modo', { boardId })).statut, 404);
  assert.equal((await appel('POST', url, 'modo', { boardId: forums.Annonces })).statut, 200);
  const vu = (await appel('GET', '/api/forum/topic/' + sujet, 'modo')).corps;
  assert.equal(vu.topic.boardName, 'Annonces');
  assert.equal(vu.posts.length, 1, 'ses messages le suivent');
  assert.equal((await appel('POST', url, 'modo', { boardId: forums.Frutiz })).statut, 200);
});

test('dans un forum de l’équipe, les suivis des autres joueurs tombent', async (t) => {
  if (!dispo) return t.skip(SAUT);
  const reserve = (await appel('GET', '/api/forum/index', 'modo')).corps.categories.flatMap((c) => c.boards)
    .find((b) => !forums[b.name]);
  assert.ok(reserve, 'un forum que seul l’équipe voit');
  for (const p of ['autre', 'modo']) await appel('POST', `/api/forum/topic/${sujet}/follow`, p, { follow: true });
  await appel('POST', `/api/forum/topic/${sujet}/move`, 'modo', { boardId: reserve.id });
  assert.equal((await appel('GET', '/api/forum/topic/' + sujet, 'autre')).statut, 404);
  const suivis = await sql('SELECT username FROM forum_topic_follows WHERE topic_id = $1', [sujet]);
  assert.deepEqual(suivis.map((r) => r.username), ['modo']);
  await appel('POST', `/api/forum/topic/${sujet}/move`, 'modo', { boardId: forums.Frutiz });
});

test('le lien vers un message ouvre la page qui le porte', async (t) => {
  if (!dispo) return t.skip(SAUT);
  await sql(`INSERT INTO forum_posts (topic_id, author_username, content, created_at)
    SELECT $1, 'autre', 'message ' || g, now() + g * interval '1 second' FROM generate_series(2, 45) g`, [sujet]);
  const ids = (await sql('SELECT id FROM forum_posts WHERE topic_id = $1 ORDER BY created_at, id', [sujet])).map((r) => r.id);
  for (const [rang, page] of [[1, 1], [20, 1], [21, 2], [45, 3]]) {
    const vu = (await appel('GET', `/api/forum/topic/${sujet}?page=nonlu&message=${ids[rang - 1]}`, null)).corps;
    assert.equal(vu.page, page, 'le message n° ' + rang);
    assert.ok(vu.posts.some((p) => p.id === ids[rang - 1]));
  }
  for (const faux of ['999999', 'abc', '-1', '99999999999999']) {
    assert.equal((await appel('GET', `/api/forum/topic/${sujet}?page=nonlu&message=${faux}`, null)).corps.page, 3, faux);
  }
});

test('une @mention dit dans quel forum', async (t) => {
  if (!dispo) return t.skip(SAUT);
  const r = await appel('POST', '/api/forum/topic', 'auteur',
    { boardId: forums.Frutiz, title: 'Coucou', content: 'Dis-moi @autre, tu viens jouer ?' });
  assert.ok(r.corps.topicId);
  let lignes = [];
  for (let i = 0; i < 20 && !lignes.length; i++) {
    await wait(150);
    lignes = (await sql(`SELECT l.* FROM user_logs l JOIN users u ON u.id = l.user_id WHERE u.username = 'autre'`)).map((l) => JSON.stringify(l)).filter((l) => /mention/.test(l) && /Coucou/.test(l));
  }
  assert.equal(lignes.length, 1);
  assert.match(lignes[0], /Frutiz/);
});

test('les anciens pseudos : déclarés, bornés, gardés quand le champ manque', async (t) => {
  if (!dispo) return t.skip(SAUT);
  const smi = (champs) => fetch(BASE + '/do/smi', { method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(Object.assign({ sid: sids.auteur }, champs)).toString() });
  const fiche = async () => (await appel('GET', '/api/light/fiche?u=auteur', 'autre')).corps.frutiz.anciensPseudos;
  assert.deepEqual(await fiche(), [], 'rien tant qu’il n’a rien dit');
  await smi({ ap: ' Kiwi2005, kiwi2005 ,Élodie_du_parc,<b>x</b>, , a,b,c,d' });
  assert.deepEqual(await fiche(), ['Kiwi2005', 'Élodie_du_parc', 'bxb', 'a', 'b']);
  await smi({ ap: 'Kiwi2005, Pomme' });
  await smi({ c: 'Nantes' });                   // le bureau Flash ne connaît pas `ap`
  assert.deepEqual(await fiche(), ['Kiwi2005', 'Pomme']);
  const p = (await appel('GET', '/api/light/profil', 'auteur')).corps.profil;
  assert.equal(p.anciensPseudos, 'Kiwi2005, Pomme');
  await wait(200);
  assert.equal((await sql(`SELECT anciens_pseudos FROM users WHERE username = 'auteur'`))[0].anciens_pseudos, 'Kiwi2005, Pomme');
  await smi({ ap: '' });
  assert.deepEqual(await fiche(), [], 'un champ vidé le reste');
});

// ── Ce qui se lit sans serveur ──────────────────────────────────────────────

const FORUM = lire('public/fb/index.html');
const corps = (src, nom) => {
  const i = src.search(new RegExp('(async )?function ' + nom + '\\('));
  assert.ok(i >= 0, nom);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
};

test('[spoil] cache, s’imbrique, et ne fuit ni par une citation ni par un extrait', () => {
  const T = (k, fr) => fr;
  const f = new Function('T', `
    var escapeHtml = (s) => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    var replaceEmoticonsInline = (s) => s, marquerMentions = (s) => s;
    ${corps(FORUM, 'renderBBCode')}
    ${FORUM.match(/var CITATION_MAX = .*\nvar CITATION_ATOMES = .*/)[0]}
    ${corps(FORUM, 'abregerCitation')}
    return { renderBBCode, abregerCitation };`)(T);
  const h = f.renderBBCode('avant [spoil]la [b]fin[/b][/spoil] après');
  assert.match(h, /^avant <details class="bb-spoil"><summary>[^<]+<\/summary>la <strong>fin<\/strong><\/details> ?après$/);
  assert.equal(f.renderBBCode('[spoil]a[spoil]b[/spoil]c[/spoil]').split('<details').length - 1, 2);
  assert.equal(f.renderBBCode('[spoil]orpheline'), '[spoil]orpheline');
  assert.doesNotMatch(f.renderBBCode('[spoil]<img src=x onerror=y>[/spoil]'), /<img/);
  assert.doesNotMatch(f.abregerCitation('x'.repeat(290) + ' [spoil]le coupable est le jardinier[/spoil]'), /coupable/);
  const { resume } = require('../animations.js');
  assert.doesNotMatch(resume('Venez ! [spoil]secret[/spoil]'), /secret/);
});

test('les pages en haut, les pictos à la suite, le post-it non lu', () => {
  assert.match(FORUM, /pagesEnHaut\(data, 'boardPage'\)/);
  assert.match(FORUM, /pagesEnHaut\(data, 'topicPage'\)/);
  const clic = FORUM.slice(FORUM.indexOf('img.onclick = function'), FORUM.indexOf('picker.appendChild(img)'));
  assert.doesNotMatch(clic, /picker\.remove\(\)/, 'un clic ne referme plus le menu');
  assert.match(FORUM, /t\.unread \? 'folder_sticky_new\.gif' : 'folder_sticky\.gif'/);
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/folder_sticky_new.gif')));
});

test('« confuse » s’accorde en français, « confus » ne bouge pas, l’anglais garde sa phrase', () => {
  const SRV = lire('server.js');
  const i = SRV.indexOf('const CHAT_EMOTES = {};');
  const bloc = SRV.slice(i, SRV.indexOf('function kickUserFromChannel', i));
  const en = require('../i18n-serveur/en/chat.js');
  const m = new Function('rendreLigne', 't', 'escapeXml', bloc + '\nreturn { detectChatEmote, CHAT_EMOTE_PHRASES };');
  let rendre = null;
  const { detectChatEmote, CHAT_EMOTE_PHRASES } = m((p, f) => { rendre = f; },
    (l, k, fr) => (l === 'en' ? en[k] : fr), (s) => s);
  assert.equal(detectChatEmote('Confuse').label, 'est confuse');
  assert.equal(detectChatEmote('confus').label, 'est confus');
  assert.equal(CHAT_EMOTE_PHRASES.assomme, 'est confus');
  assert.equal(rendre('fr', { nom: 'Kiwi', f: 'est confuse' }, 'chat.emote.assomme').attrs.el, 'est confuse');
  assert.equal(rendre('fr', { nom: 'Kiwi' }, 'chat.emote.assomme').attrs.el, 'est confus');
  assert.equal(rendre('en', { nom: 'Kiwi', f: 'est confuse' }, 'chat.emote.assomme').attrs.el, 'is dazed');
});

test('le titre de l’onglet ne dit plus « Mobile »', () => {
  assert.match(lire('public/light.html'), /<title>Frutiparc<\/title>/);
});

test('un lien vers un message reste devant : le salon par défaut s’ouvre rangé', () => {
  const lire = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', f), 'utf8');
  assert.match(lire('public/light.html'), /BureauFrutiz\.ouvrirSalonEnFond\(id\);\s*\n\s*SalonsBureau\.regarder\(id\);\s*\n\s*return;/);
  assert.match(lire('public/bureau-frutiz.js'), /if \(enFond && !neuve && fenetres\[cle\]\.onglet\) \{ avertirSlot/);
});
