'use strict';
/*
 * LE RANG DEV et son forum caché. On fait tourner les VRAIES routes de
 * server.js (découpées dans le source) sur une fausse base en mémoire : seuls
 * la liste DEVS du code fait un Dev, et « Admin / Dev » n'existe que pour eux — un modérateur qui en devine les numéros n'y peut rien.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const RACINE = path.join(__dirname, '..');
const SERVEUR = fs.readFileSync(path.join(RACINE, 'server.js'), 'utf8');
const DB = fs.readFileSync(path.join(RACINE, 'db.js'), 'utf8');

const entre = (a, b) => {
  const i = SERVEUR.indexOf(a), j = SERVEUR.indexOf(b, i);
  assert.ok(i >= 0 && j > i, `repères introuvables : ${a} … ${b}`);
  return SERVEUR.slice(i, j);
};
const route = (debut) => entre(debut, '\n});') + '\n});\n';
const fonction = (debut) => entre(debut, '\n}\n') + '\n}\n';

const ROUTES = [
  ["app.get('/api/forum/index'"], ["app.get('/api/forum/search'"], ["app.get('/api/forum/board/:id'"],
  ["app.get('/api/forum/topic/:id'"], ["app.post('/api/forum/topic/:id/follow'"], ["app.post('/api/forum/topic',"],
  ["app.post('/api/forum/post',"], ["app.put('/api/forum/post/:id'"], ["app.post('/api/forum/post/:id/reaction'"],
  ["app.delete('/api/forum/post/:id'"], ["app.post('/api/forum/topic/:id/sticky'"], ["app.post('/api/forum/topic/:id/lock'"],
  ["app.put('/api/forum/topic/:id'"], ["app.post('/api/forum/topic/:id/move'"], ["app.delete('/api/forum/topic/:id'"],
  ["app.post('/api/forum/poll/:id/vote'"], ["app.post('/api/forum/poll/:id/close'"],
].map(([d]) => route(d)).join('\n');

function monter() {
  const users = {
    sykka: {}, lama1: {}, joueur: {}, kasparov: {}, chapelier: { adminRole: 'chapelier' },
    modo: { isModerator: true }, anim: { isAnimator: true },
  };
  const boards = [
    { id: 1, name: 'Frutiz', category_id: 1, category_name: 'Frutiparc' },
    { id: 2, name: 'Animateur', category_id: 2, category_name: 'Gestion du site' },
    { id: 3, name: 'Admin / Dev', category_id: 2, category_name: 'Gestion du site' },
  ];
  const topics = [1, 2, 3].map((n) => ({ id: n, board_id: n, title: 'Sujet ' + n, author_username: 'ancien', last_post_by: 'ancien' }));
  const ecrits = [], envois = [];
  const rows = [1, 2, 3].map((n) => ({ id: n, topic_id: n, author_username: 'ancien', content: 'bonjour à tous' }));
  const db = new Proxy({
    pool: { query: async (q, p) => ({ rows: rows.filter((r) => r.id === Number(p[0])) }) },
    forumGetCategories: async () => [{ id: 1, name: 'Frutiparc' }, { id: 2, name: 'Gestion du site' }],
    forumGetBoards: async () => boards,
    forumGetBoard: async (id) => boards.find((b) => b.id === Number(id)) || null,
    forumGetTopic: async (id) => topics.find((x) => x.id === Number(id)) || null,
    forumGetTopics: async () => ({ topics: [], total: 0 }),
    forumGetPosts: async () => ({ posts: [], total: 0 }),
    forumGetPoll: async (id) => ({ id, topic_id: id }),
    forumVotePoll: async () => { ecrits.push('vote'); return { ok: true }; },
    forumCreateTopic: async () => { ecrits.push('sujet'); return { id: 9 }; },
    forumCreatePost: async () => { ecrits.push('message'); return { id: 9 }; },
    forumSearch: async (q) => { envois.push(q); return { resultats: [], total: 0 }; },
    forumTopicFollowers: async () => ['joueur', 'modo', 'kasparov'],
    forumSetTopicFollow: async (u) => { ecrits.push('suivi:' + u); return false; },
    forumGetReactions: async () => ({}), forumLastPost: async () => null, forumCountPosts: async () => 1,
    findUserByUsername: async (u) => (users[u] ? { username: u, admin_role: users[u].adminRole || null } : null),
    updateUser: async (u, f) => { ecrits.push([u, f]); },
  }, { get: (o, k) => o[k] || (async () => { ecrits.push(String(k)); return null; }) });

  const table = [];
  const app = {};
  for (const m of ['get', 'post', 'put', 'delete']) app[m] = (chemin, faire) => table.push({ m, chemin, faire });
  const ctx = {
    app, db, users, console: { log() {}, error() {} }, process: { env: { DATABASE_URL: 'x' } }, FORUM_REACTIONS: true,
    FORUM_SMILEYS: [':)'], MINIWAVE_FORUM_SMILEYS: [], FORUM_POSTS_PER_PAGE: 20, FORUM_RECHERCHE_PAR_PAGE: 20, FORUM_MAX_POSTS_PER_TOPIC: 500,
    xmlSocketClients: new Map(Object.keys(users).map((u) => [u, { logged: true, username: u }])),
    CMD: { newforummsg: 'ay' }, sendToClient: (s) => envois.push(s), escapeXml: String, getDisplayName: String,
    forumNotifyModeDe: () => 1, FORUM_NOTIFY_AUCUNE: 0, FORUM_NOTIFY_SUIVIS: 2,
    forumAuth: (req) => req.moi, resolveUsernameFromSid: (sid) => sid, isAnimator: (u) => !!(users[u] && users[u].isAnimator),
    getMuteInfoForUser: () => ({}), getBanInfoForUser: () => ({}), isForumContentTooShort: () => false,
    normalizeForumPoll: () => ({ ok: true }), censorProfanity: (x) => x, sansAccents: String, langueDeRequete: () => 'fr',
    libelleRubrique: (n) => n, descriptionRubrique: (n, d) => d, resolveKnownUsername: () => '',
    pousserNotifSuiviForum: async () => {}, notifierMentionsForum: async () => {}, dbErr: () => () => {},
  };
  const code = entre('const ADMIN_ROLES = {', 'const adminRoleLabel')
    + entre("const STAFF_ONLY_FORUM_CATEGORIES", '/*\n * LE PLANNING DES ANIMATIONS')
    + fonction('function isForumModerator') + fonction('function reservationBoard') + fonction('function peutRenommerSujet')
    + fonction('function notifyForumNews') + ROUTES
    + '\nreturn { isDev, adminRoleList, forumsCaches, peutEtrePrevenuDe };';
  // Tout ce que les routes appellent et que ce test ne regarde pas : sans effet.
  const milieu = new Proxy(ctx, {
    has: (o, k) => typeof k === 'string' && k !== 'eval' && (k in o || !(k in globalThis)),
    get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : () => null),
  });
  const outils = new Function('milieu', `with (milieu) { return (function () { ${code} })(); }`)(milieu);
  async function appel(moi, m, chemin, body = {}, query = {}) {
    const morceaux = chemin.split('/');
    let params;
    const r = table.find((x) => {
      const y = x.chemin.split('/');
      params = {};
      return x.m === m && y.length === morceaux.length
        && y.every((p, i) => (p[0] === ':' ? ((params[p.slice(1)] = morceaux[i]), true) : p === morceaux[i]));
    });
    assert.ok(r, m + ' ' + chemin);
    ecrits.length = 0; envois.length = 0;
    let statut = 200, corps;
    const res = { status(c) { statut = c; return res; }, json(x) { corps = x; return res; }, set() {} };
    await r.faire({ moi, params, body: Object.assign({ sid: moi }, body), query, headers: {} }, res);
    return { statut, corps, ecrits: ecrits.slice(), envois: envois.slice() };
  }
  return { users, appel, outils };
}

test('les Devs sont une liste dans le code, que ni l’admin ni le jeu ne changent', () => {
  const { isDev, adminRoleList } = monter().outils;
  for (const u of ['kasparov', 'KASPAROV', 'Lama1']) assert.ok(isDev(u), u);
  for (const u of ['kobbs', 'sykka', 'Sykka']) assert.ok(!isDev(u), u + ' n’est plus dev');
  for (const u of ['joueur', 'modo', 'anim', 'chapelier', '', null]) assert.ok(!isDev(u), String(u));
  assert.deepStrictEqual(adminRoleList('dev,scores'), ['scores'], '« dev » n’est pas un rôle de l’admin');
  assert.ok(!/DEVS\.(add|delete|clear)/.test(SERVEUR));
  assert.ok(!/api\/light\/dev|fiche-dev/.test(SERVEUR + fs.readFileSync(path.join(RACINE, 'public/light.html'), 'utf8')));
});

test('le forum des Devs ne paraît que chez eux', async () => {
  const { appel, users } = monter();
  const noms = async (u) => (await appel(u, 'get', '/api/forum/index')).corps.categories
    .map((c) => c.name + ' : ' + c.boards.map((b) => b.name).join(', '));
  assert.deepStrictEqual(await noms(null), ['Frutiparc : Frutiz']);
  assert.deepStrictEqual(await noms('joueur'), ['Frutiparc : Frutiz']);
  assert.deepStrictEqual(await noms('modo'), ['Frutiparc : Frutiz', 'Gestion du site : Animateur']);
  assert.deepStrictEqual(await noms('anim'), ['Frutiparc : Frutiz', 'Gestion du site : Animateur']);
  assert.deepStrictEqual(await noms('kasparov'), ['Frutiparc : Frutiz', 'Gestion du site : Admin / Dev']);
  assert.deepStrictEqual(await noms('lama1'), ['Frutiparc : Frutiz', 'Gestion du site : Admin / Dev']);
  assert.deepStrictEqual(await noms('sykka'), ['Frutiparc : Frutiz'], 'Sykka ne le voit plus');
  users.lama1.isModerator = true;
  assert.deepStrictEqual(await noms('lama1'), ['Frutiparc : Frutiz', 'Gestion du site : Animateur, Admin / Dev']);
  const exclus = async (u) => (await appel(u, 'get', '/api/forum/search', {}, { q: 'bonjour' })).envois[0].exclusBoards;
  assert.deepStrictEqual(await exclus('joueur'), [2, 3]);
  assert.deepStrictEqual(await exclus('modo'), [3]);
  assert.deepStrictEqual(await exclus('kasparov'), [2]);
});

const GESTES = [
  ['get', '/api/forum/board/3'], ['get', '/api/forum/topic/3'], ['post', '/api/forum/topic/3/follow'],
  ['post', '/api/forum/topic', { boardId: 3, title: 'x', content: 'bonjour' }],
  ['post', '/api/forum/post', { topicId: 3, content: 'bonjour' }],
  ['put', '/api/forum/post/3', { content: 'bonjour' }], ['post', '/api/forum/post/3/reaction', { code: ':)' }],
  ['delete', '/api/forum/post/3'], ['post', '/api/forum/topic/3/sticky'], ['post', '/api/forum/topic/3/lock'],
  ['put', '/api/forum/topic/3', { title: 'x' }], ['delete', '/api/forum/topic/3'],
  ['post', '/api/forum/poll/3/vote', { optionId: 1 }], ['post', '/api/forum/poll/3/close'],
  ['post', '/api/forum/topic/3/move', { boardId: 1 }], ['post', '/api/forum/topic/1/move', { boardId: 3 }],
];
test('aucun geste n’y est possible de l’extérieur, même en devinant les numéros', async () => {
  const { appel } = monter();
  // « ancien » a écrit là-bas du temps où il était Dev : il n'y touche plus.
  for (const qui of ['joueur', 'modo', 'anim', 'ancien']) {
    for (const [m, c, b] of GESTES) {
      const r = await appel(qui, m, c, b);
      assert.ok([403, 404].includes(r.statut), `${qui} ${m} ${c} → ${r.statut}`);
      assert.deepStrictEqual(r.ecrits, [], `${qui} ${m} ${c}`);
    }
  }
});
test('un Dev y lit, y écrit et y modère', async () => {
  const { appel } = monter();
  for (const [m, c, b] of GESTES.slice(0, -2)) {
    const r = await appel('kasparov', m, c, b);
    assert.strictEqual(r.statut, 200, `${m} ${c} → ${r.statut} ${JSON.stringify(r.corps)}`);
  }
  // …et nulle part ailleurs : ce n'est pas un modérateur.
  assert.strictEqual((await appel('kasparov', 'post', '/api/forum/topic/1/lock')).statut, 403);
  assert.strictEqual((await appel('kasparov', 'get', '/api/forum/board/2')).statut, 404);
});
test('les droits des autres forums ne changent pas', async () => {
  const { appel } = monter();
  assert.strictEqual((await appel('modo', 'post', '/api/forum/topic/1/lock')).statut, 200);
  assert.strictEqual((await appel('modo', 'post', '/api/forum/topic/2/lock')).statut, 200);
  assert.strictEqual((await appel('anim', 'post', '/api/forum/topic/1/lock')).statut, 403);
  assert.strictEqual((await appel('anim', 'get', '/api/forum/board/2')).statut, 200);
  const parti = await appel('modo', 'post', '/api/forum/topic/1/move', { boardId: 2 });
  assert.strictEqual(parti.statut, 200);
  assert.deepStrictEqual(parti.ecrits.filter((x) => /^suivi/.test(x)), ['suivi:joueur', 'suivi:kasparov']);
});

test('rien ne filtre : voyant, mentions, non-lus, palmarès', async () => {
  const { appel, outils } = monter();
  const r = await appel('lama1', 'post', '/api/forum/post', { topicId: 3, content: 'bonjour' });
  assert.deepStrictEqual(r.envois, ['kasparov'], 'le voyant ne s’allume que chez les Devs');
  const forum = { name: 'Admin / Dev', category_name: 'Gestion du site' };
  assert.strictEqual(await outils.peutEtrePrevenuDe('modo', forum), false);
  assert.strictEqual(await outils.peutEtrePrevenuDe('kasparov', forum), true);
  assert.deepStrictEqual(outils.forumsCaches('modo'), { categories: [], boards: ['Admin / Dev'], sauf: [] });
  assert.deepStrictEqual(outils.forumsCaches('kasparov'), { categories: ['Gestion du site'], boards: [], sauf: ['Admin / Dev'] });
  assert.match(SERVEUR, /if \(reserve && !\(await peutEtrePrevenuDe\(cible, reserve\)\)\) continue;/);
  assert.match(SERVEUR, /db\.palmares\(depuis, jourDebut, pnj, forumsCaches\(''\)\)/);
  assert.strictEqual(DB.split('b.name <> ALL(').length - 1, 2, 'compteur et palmarès');
  assert.ok(!/db\.forumCountUnread\([^;]*?forumNotifyMode(?:De)?\(\w+\)\)/.test(SERVEUR), 'tous les compteurs excluent les forums cachés');
});
