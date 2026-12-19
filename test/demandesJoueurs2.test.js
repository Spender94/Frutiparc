/*
 * LES DEMANDES DES JOUEURS, SECOND LOT DE DÉCEMBRE 2026.
 *
 * Le forum (reposter passé un délai, l'alignement, la taille des images), la
 * recherche dans les fruti-mails, les prunostics (mois passés, pire du mois,
 * gain potentiel, compteur de la fiche) et les petites retouches des jeux. Le
 * sujet du salon et les extraits d'une seconde sont dans animateurs.test.js,
 * la pause de Motion Ball dans mb2Port.test.js, l'échange dans quetes.test.js.
 *
 * PostgreSQL de test requis (port 5433) pour les cas en base, sinon sautés.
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
const PORT = 3793;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-demandes2';
const DB = process.env.TEST_DATABASE_URL_DEMANDES2 || 'postgres://postgres@127.0.0.1:5433/frutiparc_demandes2';
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-demandes2-'));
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
      ADMIN_KEY: CLE, XMLSOCKET_PORT: '5793', FRUTISCORE_PORT: '5794', FRUTI_DATA_DIR: DONNEES,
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

test('reposter à la suite : non tout de suite, oui un jour plus tard', async (t) => {
  if (!dispo) return t.skip(SAUT);
  const id = (await appel('POST', '/api/forum/topic', 'auteur',
    { boardId: forums.Frutiz, title: 'Le topic des films', content: 'Vos films préférés ?' })).corps.topicId;
  const repondre = (qui) => appel('POST', `/api/forum/post`, qui, { topicId: id, content: 'Et j’ajoute un film.' });
  let r = await repondre('auteur');
  assert.equal(r.statut, 403);
  assert.equal(r.corps.error, 'double_post');
  assert.match(r.corps.message, /dans 24 h/);
  assert.equal((await appel('GET', '/api/forum/topic/' + id, 'auteur')).corps.topic.repostPermis, false);
  const vieillir = async (h) => {
    await sql(`UPDATE forum_posts SET created_at = now() - $2 * interval '1 hour' WHERE topic_id = $1`, [id, h]);
    await sql(`UPDATE forum_topics SET last_post_at = now() - $2 * interval '1 hour' WHERE id = $1`, [id, h]);
  };
  await vieillir(23);
  assert.match((await repondre('auteur')).corps.message, /dans 1 h/);
  await vieillir(25);
  assert.equal((await appel('GET', '/api/forum/topic/' + id, 'auteur')).corps.topic.repostPermis, true);
  r = await repondre('auteur');
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  assert.equal((await repondre('auteur')).statut, 403, 'le délai repart du nouveau message');
});

test('chercher dans ses fruti-mails : le texte entier, sans accents, dans le dossier', async (t) => {
  if (!dispo) return t.skip(SAUT);
  const ecrire = (subject, body) => appel('POST', '/api/light/mail/send', 'autre', { sid: sids.autre, to: 'auteur', subject, body });
  await ecrire('Bandas', 'x'.repeat(200) + ' rendez-vous à l’Élysée');
  await ecrire('Le chapeau', 'Bonjour');
  const trouver = async (q, f = 'inbox') => (await appel('GET', `/api/light/mail?folder=${f}&q=${encodeURIComponent(q)}`, 'auteur'))
    .corps.mails.map((m) => m.subject);
  assert.deepEqual(await trouver('elysee'), ['Bandas'], 'au-delà de l’extrait');
  assert.deepEqual(await trouver('CHAPEAU autre'), ['Le chapeau'], 'tous les mots, pseudo compris');
  assert.deepEqual(await trouver('chapeau elysee'), []);
  assert.equal((await trouver('')).length, 2);
  assert.deepEqual(await trouver('chapeau', 'outbox'), []);
});

test('les prunostics : les mois passés, le pire, le gain potentiel et le compteur de la fiche', async (t) => {
  if (!dispo) return t.skip(SAUT);
  const jour = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const decale = (n) => { const [a, m] = jour.split('-').map(Number); return new Date(Date.UTC(a, m - 1 + n, 15)).toISOString().slice(0, 7); };
  const pari = (j, u, choix, mise, statut, gain, plus = {}) => sql(`INSERT INTO challenge_paris (jour, jeu, type, username, choix, mise, statut, gain, cote, retour, regle_le)
    VALUES ($1, 'swapou2_classic', $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $6 = 'ouvert' THEN NULL ELSE now() END)`,
  [j, plus.type || 'podium', u, choix, mise, statut, gain, plus.cote || null, plus.retour || null]);
  for (const n of [-3, -2]) for (const i of [1, 2, 3]) {
    await pari(`${decale(n)}-0${i}`, 'auteur', 'x', 10, 'gagne', 30);
    await pari(`${decale(n)}-0${i}`, 'autre', 'y', 10, 'perdu', 0);
  }
  const mois = async (m) => appel('GET', '/api/paris/mois?m=' + m, 'auteur');
  const m2 = (await mois(decale(-2))).corps.mois;
  assert.deepEqual(m2.classement.map((c) => [c.pseudo, c.net, c.soi]), [['auteur', 60, true], ['autre', -30, false]]);
  assert.deepEqual([m2.pire.pseudo, m2.pire.net], ['autre', -30]);
  assert.deepEqual([m2.precedent, m2.suivant, m2.courant], [decale(-3), decale(-1), false]);
  assert.equal((await mois(decale(-3))).corps.mois.precedent, null, 'rien avant le premier pari');
  assert.equal((await mois(decale(-1))).corps.mois.classement.length, 0);
  for (const faux of ['', '2026-13', 'x', decale(1)]) assert.equal((await mois(faux)).statut, 400, faux);

  const fiche = async (u) => (await appel('GET', '/api/light/fiche?u=' + u, 'modo')).corps.frutiz.sacres;
  assert.deepEqual([await fiche('auteur'), await fiche('autre')], [2, 0]);

  // Mes paris en jeu : sûr à cote fixe, estimé sur le pot en mutuel.
  const demain = decale(1) + '-01';
  await pari(demain, 'auteur', 'x', 10, 'ouvert', 0);
  await pari(demain, 'autre', 'x', 10, 'ouvert', 0);
  await pari(demain, 'modo', 'z', 20, 'ouvert', 0);
  await pari(demain, 'auteur', 'x', 5, 'ouvert', 0, { type: 'or', cote: 3, retour: 15 });
  const reg = (await appel('GET', '/api/paris/registre', 'auteur')).corps;
  const jeu = reg.lignes.filter((l) => l.statut === 'ouvert').map((l) => [l.type, l.retour, l.estime]).sort();
  assert.deepEqual(jeu, [['or', 15, false], ['podium', 20, true]]);
  assert.ok(reg.lignes.filter((l) => l.statut !== 'ouvert').every((l) => l.retour === undefined));
  assert.deepEqual([reg.mois.courant, reg.mois.suivant, reg.mois.pire], [true, null, null]);
});

// ── Ce qui se lit sans serveur ──────────────────────────────────────────────

const FORUM = lire('public/fb/index.html');
const corps = (src, nom) => {
  const i = src.search(new RegExp('(async )?function ' + nom + '\\('));
  assert.ok(i >= 0, nom);
  return src.slice(i, src.indexOf('\n}\n', i) + 3);
};

test('le forum : l’alignement et la taille des images', () => {
  const rendre = new Function('T', `
    var escapeHtml = (s) => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    var replaceEmoticonsInline = (s) => s, marquerMentions = (s) => s;
    ${corps(FORUM, 'renderBBCode')} return renderBBCode;`)((k, fr) => fr);
  for (const [b, css] of [['gauche', 'left'], ['centre', 'center'], ['droite', 'right'], ['justifie', 'justify'], ['center', 'center']]) {
    assert.equal(rendre(`a\n[${b}]\nb\n[/${b}]\nc`), `a<br><div class="bb-align" style="text-align:${css}">b</div>c`);
  }
  assert.equal(rendre('[centre]a[droite]b[/droite][/centre]').split('<div').length - 1, 2, 'elles s’emboîtent');
  assert.equal(rendre('[centre]orpheline'), '[centre]orpheline');
  assert.doesNotMatch(rendre('[img]/a.gif[/img]'), /style/);
  assert.match(rendre('[img=300]/a.gif[/img]'), /src="\/a\.gif".*style="max-width:min\(300px,100%\)"/);
  assert.match(rendre('[img=9999]/a.gif[/img]'), /min\(1000px/);
  assert.equal(rendre('[img=3;x]/a.gif[/img]'), '[img=3;x]/a.gif[/img]');
});

test('le forum : la taille choisie va à l’image du curseur', () => {
  const ta = { value: '[img]/a.gif[/img] mot [img=500]/b.gif[/img] fin', focus() {}, setSelectionRange(a) { this.selectionStart = a; }, selectionStart: 5 };
  let alertes = 0;
  const f = new Function('document', 'alert', 'T', corps(FORUM, 'bbTailleImage') + ' return bbTailleImage;')(
    { getElementById: () => ta }, () => { alertes++; }, (k, fr) => fr);
  f('x', { value: '150' });
  assert.equal(ta.value, '[img=150]/a.gif[/img] mot [img=500]/b.gif[/img] fin');
  ta.selectionStart = ta.value.length;
  f('x', { value: '0' });
  assert.equal(ta.value, '[img=150]/a.gif[/img] mot [img]/b.gif[/img] fin');
  ta.value = 'rien'; f('x', { value: '300' });
  assert.deepEqual([ta.value, alertes], ['rien', 1]);
});

test('la page : aucun mot de passe hors formulaire, le titre au survol, qui joue n’est pas dérangé', () => {
  const L = lire('public/light.html'), B = lire('public/bureau-frutiz.js');
  const sansFormulaires = L.replace(/<form[\s\S]*?<\/form>/g, '');
  assert.doesNotMatch(sansFormulaires, /<input[^>]*type="password"/);
  assert.match(L, /reg-suppr-form"\)\.addEventListener\("submit", function \(e\) \{ e\.preventDefault/);
  assert.match(B, /o\.title = titre;/);
  assert.match(B, /o\.parentNode\.title = bulle \|\| texte/);
  assert.match(L, /blindtest\.enJeu = blindtest\.arme && !!monJeu && monJeu !== "forum";\s*\n\s*if \(blindtest\.enJeu\) blindtest\.arme = false;/);
});

test('Pixiz dit les points d’expérience, Miniwave cache son clavier sur ordinateur, Snake allège ses points', () => {
  const F = require('../public/minipixiz/faerie.js');
  const fee = Object.create(F.Fee.prototype);
  fee.fs = { $exp: 6509.7, $level: 41 };
  assert.deepEqual(fee.pointsExp(), { acquis: 6509, limite: 88200 });
  fee.fs.$level = F.NIVEAU_MAX;
  assert.equal(fee.pointsExp(), null);
  assert.match(lire('public/miniwave/index.html'), /@media \(min-width: 700px\) and \(pointer: fine\) \{ #clavier\.on \{ display: none; \} \}/);
  assert.match(lire('public/snake3/rendu.js'), /ctx\.globalAlpha \*= POPUP_OPACITE;\s*\n\s*this\.nombre\.dessiner/);
});
