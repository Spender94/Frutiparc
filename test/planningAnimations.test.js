/*
 * LE PLANNING DES ANIMATIONS — ce qui se joue au parc en ce moment, et ce qui
 * vient, lu dans le forum « Animations officielles ».
 *
 * Un sujet de ce forum peut porter des dates (un début, une heure, une fin,
 * tout facultatif). Daté, il entre au planning que montrent les salons : le
 * panneau Animations du light (ouvert par /anims, ou par la ligne « … voir
 * les animations … » du salon des animations), et la réponse en texte que
 * reçoit le bureau Flash d'époque. Il en sort seul, une fois l'animation finie.
 *
 * Ce que ces tests tiennent :
 *   · le pur (animations.js) : l'heure telle qu'on la tape, les refus d'une
 *     date qui ne tient pas, l'heure de Paris (été comme hiver), la phrase des
 *     dates en français et en anglais, le résumé, le rangement du planning ;
 *   · le serveur, avec une base PostgreSQL de test (port 5433) : un sujet daté
 *     à sa création, une date fautive qui refuse le sujet ENTIER (et le dit,
 *     dans la langue du lecteur), le planning de /api/animations, les dates
 *     posées ou retirées après coup par qui modère le forum — et par lui seul —,
 *     les dates dans le sujet et dans la liste du forum, la copie du planning
 *     effacée quand un sujet disparaît, /anims au bureau Flash et la ligne de
 *     /aide ;
 *   · le client, dans sa source : /anims traité dans la page, la ligne du
 *     salon rangée avec celle des logs, aucune icône de plus, la colonne du
 *     bureau comptée dans le minimum de la fenêtre ;
 *   · le client, dans Chromium : sur le bureau, la ligne « … voir les
 *     animations (1 en cours) … » qui ouvre la colonne et élargit la fenêtre,
 *     /anims et /planning qui la basculent sans rien écrire au salon, la carte
 *     qui mène au sujet, « + Ajouter une animation » qui mène au formulaire
 *     daté ; sur le téléphone, le tiroir, un seul à la fois, le voile qui le
 *     range, et « + Ajouter » caché à qui n'est pas de l'équipe.
 *
 * Sans base, la partie serveur et Chromium sont sautés proprement ; sans
 * Playwright, Chromium seulement.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const A = require(path.join(ROOT, 'animations.js'));

// ── Le pur ───────────────────────────────────────────────────────────────────

test('pur : l’heure telle qu’on la tape', () => {
  assert.strictEqual(A.lireHeure('21h'), '21:00');
  assert.strictEqual(A.lireHeure('21 h 30'), '21:30');
  assert.strictEqual(A.lireHeure('9:05'), '09:05');
  assert.strictEqual(A.lireHeure('21H'), '21:00');
  assert.strictEqual(A.lireHeure(''), '');
  assert.strictEqual(A.lireHeure(null), '');
  assert.strictEqual(A.lireHeure('25:00'), null);
  assert.strictEqual(A.lireHeure('21:75'), null);
  assert.strictEqual(A.lireHeure('le soir'), null);
});

test('pur : les dates — ce qui passe, ce qui est refusé, et pourquoi', () => {
  const auj = '2026-12-15';
  assert.deepStrictEqual(A.lireDates({}, auj), { ok: true, vide: true });
  assert.deepStrictEqual(A.lireDates({ debut: '2026-12-31', heure: '21h' }, auj),
    { ok: true, debut: '2026-12-31', heure: '21:00', fin: '' });
  assert.deepStrictEqual(A.lireDates({ debut: '2026-12-08', fin: '2026-12-21' }, auj),
    { ok: true, debut: '2026-12-08', heure: '', fin: '2026-12-21' });
  assert.strictEqual(A.lireDates({ debut: '2026-12-24', fin: '2026-12-24' }, auj).fin, '', 'une fin le jour même : un seul jour');
  const refus = (b) => { const v = A.lireDates(b, auj); assert.strictEqual(v.ok, false, JSON.stringify(b)); return v.champ + '/' + v.code; };
  assert.strictEqual(refus({ fin: '2026-12-20' }), 'debut/debut', 'une fin sans début');
  assert.strictEqual(refus({ heure: '21h' }), 'debut/debut', 'une heure sans jour');
  assert.strictEqual(refus({ debut: '2026-02-30' }), 'debut/debut', 'le 30 février');
  assert.strictEqual(refus({ debut: '2026-12-20', heure: 'tard' }), 'heure/heure');
  assert.strictEqual(refus({ debut: '2026-12-20', fin: '20/12' }), 'fin/fin');
  assert.strictEqual(refus({ debut: '2026-12-20', fin: '2026-12-19' }), 'fin/finAvant');
  assert.strictEqual(refus({ debut: '2026-12-20', fin: '2027-04-01' }), 'fin/duree', 'plus de trois mois');
  assert.strictEqual(refus({ debut: '2028-01-10' }), 'debut/loin', 'plus d’un an devant');
  assert.match(A.lireDates({ debut: '2026-12-20', fin: '2026-12-19' }, auj).message, /La fin ne peut pas venir avant le début/);
});

test('pur : l’heure de Paris, en hiver comme en été', () => {
  // Le 31 décembre à 21 h, Paris est à UTC+1 ; le 14 juillet à 22 h 30, à UTC+2.
  assert.strictEqual(new Date(A.instantParis('2026-12-31', 21, 0)).toISOString(), '2026-12-31T20:00:00.000Z');
  assert.strictEqual(new Date(A.instantParis('2026-07-14', 22, 30)).toISOString(), '2026-07-14T20:30:00.000Z');
  const x = { debut: '2026-12-31', heure: '21:00', fin: '' };
  assert.strictEqual(A.etat(x, Date.parse('2026-12-31T19:59:00Z')), 'avenir');
  assert.strictEqual(A.etat(x, Date.parse('2026-12-31T20:00:00Z')), 'cours');
  // Un seul jour : jusqu'à minuit de Paris, minuit compris.
  assert.strictEqual(A.etat(x, Date.parse('2026-12-31T22:59:00Z')), 'cours');
  assert.strictEqual(A.etat(x, Date.parse('2026-12-31T23:00:00Z')), 'fini');
  // Plusieurs jours : jusqu'au soir du dernier.
  const y = { debut: '2026-12-08', heure: '', fin: '2026-12-21' };
  assert.strictEqual(A.etat(y, Date.parse('2026-12-21T22:30:00Z')), 'cours');
  assert.strictEqual(A.etat(y, Date.parse('2026-12-21T23:00:00Z')), 'fini');
});

test('pur : la phrase des dates, en français et en anglais', () => {
  assert.strictEqual(A.quand({ debut: '2026-12-08', heure: '', fin: '2026-12-21' }), 'du 08/12 au 21/12');
  assert.strictEqual(A.quand({ debut: '2026-12-31', heure: '21:00', fin: '' }), 'le 31/12, à partir de 21 h');
  assert.strictEqual(A.quand({ debut: '2026-12-31', heure: '21:30', fin: '2027-01-01' }), 'du 31/12 (21 h 30) au 01/01');
  assert.strictEqual(A.quand({ debut: '2026-12-24', heure: '', fin: '' }), 'le 24/12');
  assert.strictEqual(A.quand({ debut: '2026-12-08', heure: '', fin: '2026-12-21' }, 'en'), 'Dec 8 to Dec 21');
  assert.strictEqual(A.quand({ debut: '2026-12-31', heure: '21:00', fin: '' }, 'en'), 'Dec 31, from 21:00');
  assert.strictEqual(A.quand({ debut: '2026-12-24', heure: '', fin: '' }, 'en'), 'Dec 24');
});

test('pur : le résumé, tiré du premier message', () => {
  assert.strictEqual(A.resume('[b]Venez[/b] au [url=https://x.y/z]sapin[/url] ! [img]https://x.y/a.png[/img] [picto=sapin]'), 'Venez au sapin !');
  assert.strictEqual(A.resume('[quote="Pomme"]vieux texte[/quote]Le neuf https://lien.example/abc ici'), 'Le neuf ici');
  const long = A.resume('mot '.repeat(80));
  assert.ok(long.length <= A.RESUME_MAX + 1 && long.endsWith('…'), long);
  assert.ok(!/\s…$/.test(long), 'coupé sur un mot, sans espace avant les points');
});

test('pur : le planning — ce qui est en cours, ce qui vient, ce qui n’y est plus', () => {
  const now = Date.parse('2026-12-15T12:00:00Z');
  const sujets = [
    { id: 1, titre: 'La Cour des Fées', debut: '2026-12-08', heure: '', fin: '2026-12-21', premier: 'Les fées tiennent cour.' },
    { id: 2, titre: 'Le Sapin', debut: '2026-12-10', heure: '', fin: '2026-12-17', premier: '' },
    { id: 3, titre: 'Réveillon', debut: '2026-12-31', heure: '21h', fin: '', premier: '' },
    { id: 4, titre: 'Fini', debut: '2026-12-01', heure: '', fin: '2026-12-02', premier: '' },
    { id: 5, titre: 'Plus tôt', debut: '2026-12-20', heure: '', fin: '', premier: '' },
    { id: 6, titre: 'Sans date', debut: '', heure: '', fin: '', premier: '' },
  ];
  const p = A.planning(sujets, now);
  assert.deepStrictEqual(p.enCours.map((x) => x.id), [2, 1], 'celle qui finit le plus tôt d’abord');
  assert.deepStrictEqual(p.aVenir.map((x) => x.id), [5, 3], 'la plus proche d’abord ; la finie et la sans date n’y sont pas');
  assert.strictEqual(p.aVenir[1].quand, 'le 31/12, à partir de 21 h');
  assert.strictEqual(p.enCours[1].resume, 'Les fées tiennent cour.');
  const beaucoup = Array.from({ length: 9 }, (_, i) => ({ id: 10 + i, titre: 'n' + i, debut: A.jourPlus('2026-12-20', i) }));
  assert.strictEqual(A.planning(beaucoup, now).aVenir.length, A.A_VENIR_MAX, 'six au plus à venir');
});

// ── Le serveur (PostgreSQL de test) ──────────────────────────────────────────

const PORT = 3547;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-de-test-planning';
const DB = process.env.TEST_DATABASE_URL
  ? process.env.TEST_DATABASE_URL.replace(/\/[^/]+$/, '/frutiparc_planning')
  : 'postgres://postgres@127.0.0.1:5433/frutiparc_planning';
const RUN = Date.now().toString(36).slice(-5);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const FRUTIZ = 'pepin' + RUN, ANIM = 'anima' + RUN, MOD = 'moder' + RUN, ANGLO = 'anglo' + RUN;
const AUJ = A.jourDeParis();

let proc = null, dispo = false;
const sids = {};
let boardAnim = null, boardOrdinaire = null;
const sujets = {};

async function baseDisponible() {
  let Client;
  try { ({ Client } = require(path.join(ROOT, 'node_modules', 'pg'))); } catch { return false; }
  const admin = new Client({ connectionString: DB.replace(/\/[^/]+$/, '/postgres') });
  try {
    await admin.connect();
    await admin.query('DROP DATABASE IF EXISTS frutiparc_planning');
    await admin.query('CREATE DATABASE frutiparc_planning');
    await admin.end();
    return true;
  } catch { try { await admin.end(); } catch { /* rien */ } return false; }
}

before(async () => {
  dispo = await baseDisponible();
  if (!dispo) return;
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: DB, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: CLE, XMLSOCKET_PORT: '3548', FRUTISCORE_PORT: '3549',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', () => {});
  proc.stderr.on('data', () => {});
  const { Client } = require(path.join(ROOT, 'node_modules', 'pg'));
  for (let i = 0; i < 200; i++) {
    try {
      if ((await fetch(BASE + '/do/prefdef')).ok) {
        const c = new Client({ connectionString: DB });
        await c.connect();
        const { rows } = await c.query(
          `SELECT 1 FROM information_schema.columns WHERE table_name = 'forum_topics' AND column_name = 'anim_fin'`);
        await c.end();
        if (rows.length) return;
      }
    } catch { /* pas prêt */ }
    await wait(250);
  }
  throw new Error('serveur ou schéma indisponible');
});
after(() => { if (proc) proc.kill('SIGKILL'); });

const jhead = { 'Content-Type': 'application/json' };
const chead = { 'Content-Type': 'application/json', 'x-admin-key': CLE };
const post = (chemin, corps, entetes) => fetch(BASE + chemin, { method: 'POST', headers: entetes || jhead, body: JSON.stringify(corps) });
const json = async (r) => ({ statut: r.status, corps: await r.json() });

async function inscrire(pseudo) {
  const body = JSON.stringify({ username: pseudo, password: 'secret123' });
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: jhead, body });
  const j = await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: jhead, body })).json();
  assert.ok(j.sid, 'session pour ' + pseudo);
  sids[pseudo] = j.sid;
}
async function sacrer(pseudo, champs) {
  const r = await fetch(`${BASE}/api/admin/users/${encodeURIComponent(pseudo)}`, { method: 'PATCH', headers: chead, body: JSON.stringify(champs) });
  assert.ok(r.ok, 'rôle posé sur ' + pseudo + ' (' + r.status + ')');
}
const ouvrir = (pseudo, boardId, titre, anim, contenu) => post('/api/forum/topic', {
  sid: sids[pseudo], boardId, title: titre, anim,
  content: contenu || 'Rendez-vous au [b]stand des animations[/b], venez nombreux !',
}).then(json);
const dater = (pseudo, topicId, dates) => post(`/api/forum/topic/${topicId}/animation`, Object.assign({ sid: sids[pseudo] }, dates)).then(json);
const planning = (pseudo) => fetch(`${BASE}/api/animations${pseudo ? '?sid=' + sids[pseudo] : ''}`).then(json);

test('serveur : mise en place — un Frutiz, un animateur, un modérateur, un anglophone', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  for (const p of [FRUTIZ, ANIM, MOD, ANGLO]) await inscrire(p);
  await sacrer(ANIM, { is_animator: true });
  await sacrer(MOD, { is_moderator: true });
  const r = await post('/api/light/langue', { sid: sids[ANGLO], lang: 'en' });
  assert.strictEqual(r.status, 200);
  await post('/api/admin/forum/seed', {}, chead);
  const index = await (await fetch(`${BASE}/api/forum/index?sid=${sids[MOD]}`)).json();
  for (const cat of index.categories || []) {
    for (const b of cat.boards || []) {
      if (b.name === 'Animations officielles') boardAnim = b.id;
      if (b.name === 'Frutiz') boardOrdinaire = b.id;
    }
  }
  assert.ok(boardAnim && boardOrdinaire, 'les deux forums existent');
  const vide = await planning();
  assert.strictEqual(vide.statut, 200);
  assert.deepStrictEqual([vide.corps.enCours, vide.corps.aVenir], [[], []], 'rien au planning pour commencer');
  assert.strictEqual(vide.corps.salon, 'pomme', 'le salon des animations');
  assert.strictEqual(vide.corps.peutPublier, false, 'un visiteur ne publie pas');
});

test('serveur : un sujet daté à sa création entre au planning', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  const cour = await ouvrir(ANIM, boardAnim, 'La Cour des Fées ' + RUN,
    { debut: A.jourPlus(AUJ, -3), fin: A.jourPlus(AUJ, 5) },
    '[b]Les fées[/b] tiennent cour au sapin : apportez-leur vos plus beaux vœux. [img]https://exemple.invalid/f.png[/img]');
  assert.ok(cour.corps.ok, JSON.stringify(cour.corps));
  sujets.cour = cour.corps.topicId;
  const rev = await ouvrir(ANIM, boardAnim, 'Réveillon ' + RUN, { debut: A.jourPlus(AUJ, 10), heure: '21h' });
  assert.ok(rev.corps.ok, JSON.stringify(rev.corps));
  sujets.rev = rev.corps.topicId;
  const sans = await ouvrir(MOD, boardAnim, 'Annonce sans date ' + RUN);
  assert.ok(sans.corps.ok);
  sujets.sans = sans.corps.topicId;

  const p = await planning(ANIM);
  assert.deepStrictEqual(p.corps.enCours.map((x) => x.id), [sujets.cour]);
  assert.deepStrictEqual(p.corps.aVenir.map((x) => x.id), [sujets.rev], 'le sujet sans date n’y est pas');
  const c = p.corps.enCours[0];
  assert.strictEqual(c.titre, 'La Cour des Fées ' + RUN);
  assert.strictEqual(c.resume, 'Les fées tiennent cour au sapin : apportez-leur vos plus beaux vœux.', 'le résumé, sans balise ni image');
  assert.strictEqual(c.quand, A.quand({ debut: A.jourPlus(AUJ, -3), heure: '', fin: A.jourPlus(AUJ, 5) }));
  assert.match(p.corps.aVenir[0].quand, /à partir de 21 h$/);
  assert.strictEqual(p.corps.boardId, boardAnim, 'le forum, pour « + Ajouter une animation »');
  assert.strictEqual(p.corps.peutPublier, true, 'l’animateur publie');
  assert.strictEqual((await planning(FRUTIZ)).corps.peutPublier, false, 'un Frutiz, non');
  // Et dans la langue du lecteur.
  const en = await planning(ANGLO);
  assert.match(en.corps.aVenir[0].quand, /, from 21:00$/);
});

test('serveur : une date fautive refuse le sujet entier, et le dit', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  const titre = 'Fausse date ' + RUN;
  const r = await ouvrir(ANIM, boardAnim, titre, { debut: A.jourPlus(AUJ, 4), fin: A.jourPlus(AUJ, 2) });
  assert.strictEqual(r.statut, 400);
  assert.deepStrictEqual([r.corps.error, r.corps.champ, r.corps.code], ['anim', 'fin', 'finAvant']);
  assert.match(r.corps.message, /La fin ne peut pas venir avant le début/);
  const board = await (await fetch(`${BASE}/api/forum/board/${boardAnim}?sid=${sids[ANIM]}`)).json();
  assert.ok(!board.topics.some((x) => x.title === titre), 'aucun sujet créé sans ses dates');
  const h = await dater(ANIM, sujets.sans, { debut: A.jourPlus(AUJ, 4), heure: 'minuit' });
  assert.deepStrictEqual([h.statut, h.corps.champ, h.corps.code], [400, 'heure', 'heure']);
  assert.match(h.corps.message, /Une heure comme « 21:00 »/);
  // Le refus, dans la langue du compte qui écrit.
  const en = await ouvrir(ANGLO, boardAnim, titre, { debut: A.jourPlus(AUJ, 4), fin: A.jourPlus(AUJ, 900) });
  assert.strictEqual(en.corps.code, 'duree');
  assert.strictEqual(en.corps.message, 'Three months at most, from start to end.');
});

test('serveur : les dates, posées et retirées après coup — par qui modère ce forum seulement', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  const dates = { debut: A.jourPlus(AUJ, 2), heure: '20:30' };
  assert.strictEqual((await dater(FRUTIZ, sujets.sans, dates)).statut, 403, 'un Frutiz ne date rien');
  assert.strictEqual((await post(`/api/forum/topic/${sujets.sans}/animation`, dates).then(json)).statut, 401, 'sans session');
  const ok = await dater(MOD, sujets.sans, dates);
  assert.ok(ok.corps.ok, JSON.stringify(ok.corps));
  assert.deepStrictEqual(ok.corps.anim, { debut: dates.debut, heure: '20:30', fin: '', quand: A.quand({ debut: dates.debut, heure: '20:30', fin: '' }), etat: 'avenir' });
  let p = await planning();
  assert.deepStrictEqual(p.corps.aVenir.map((x) => x.id), [sujets.sans, sujets.rev], 'entré au planning aussitôt, à sa place');
  // Hors du forum de l'animation, pas de dates.
  const ailleurs = await ouvrir(FRUTIZ, boardOrdinaire, 'Coucou ' + RUN);
  const r = await dater(MOD, ailleurs.corps.topicId, dates);
  assert.strictEqual(r.statut, 400);
  assert.strictEqual(r.corps.error, 'pas_animations');
  assert.match(r.corps.message, /Seuls les sujets du forum Animations officielles portent des dates/);
  // Retirées (début vide) : il sort du planning.
  const retire = await dater(ANIM, sujets.sans, { debut: '', heure: '', fin: '' });
  assert.ok(retire.corps.ok);
  assert.strictEqual(retire.corps.anim, null);
  p = await planning();
  assert.deepStrictEqual(p.corps.aVenir.map((x) => x.id), [sujets.rev]);
});

test('serveur : le sujet et la liste du forum disent ses dates', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  const s = await (await fetch(`${BASE}/api/forum/topic/${sujets.cour}?sid=${sids[FRUTIZ]}`)).json();
  assert.strictEqual(s.topic.animations, true);
  assert.strictEqual(s.topic.anim.etat, 'cours');
  assert.strictEqual(s.topic.anim.quand, A.quand({ debut: A.jourPlus(AUJ, -3), heure: '', fin: A.jourPlus(AUJ, 5) }));
  const sans = await (await fetch(`${BASE}/api/forum/topic/${sujets.sans}?sid=${sids[FRUTIZ]}`)).json();
  assert.strictEqual(sans.topic.anim, null);
  const b = await (await fetch(`${BASE}/api/forum/board/${boardAnim}?sid=${sids[FRUTIZ]}`)).json();
  assert.strictEqual(b.board.animations, true);
  const ligne = b.topics.find((x) => x.id === sujets.rev);
  assert.strictEqual(ligne.anim.etat, 'avenir');
  const ord = await (await fetch(`${BASE}/api/forum/board/${boardOrdinaire}?sid=${sids[FRUTIZ]}`)).json();
  assert.strictEqual(ord.board.animations, false, 'un forum ordinaire ne porte pas de dates');
});

test('serveur : un sujet supprimé sort du planning tout de suite', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  const r = await fetch(`${BASE}/api/forum/topic/${sujets.rev}?sid=${sids[MOD]}`, { method: 'DELETE' });
  assert.ok(r.ok, 'supprimé (' + r.status + ')');
  const p = await planning();
  assert.deepStrictEqual(p.corps.aVenir, [], 'pas d’attente d’une minute : la copie est effacée');
  assert.deepStrictEqual(p.corps.enCours.map((x) => x.id), [sujets.cour]);
});

test('serveur : /anims au bureau Flash, en texte et à lui seul ; la ligne de /aide', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  const WebSocket = require(path.join(ROOT, 'node_modules', 'ws'));
  const ouvrirClient = async (pseudo, light) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`);
    const trames = [];
    let tampon = '';
    ws.on('message', (d) => {
      tampon += d.toString('utf8');
      const bouts = tampon.split('\0'); tampon = bouts.pop();
      for (const x of bouts) if (x.trim()) trames.push(x.trim());
    });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    ws.send(`<k l="${pseudo}" s="${sids[pseudo]}"${light ? ' lc="1" la="fr"' : ''} />\0`);
    const attendre = async (pred, quoi) => {
      for (let i = 0; i < 160; i++) { const x = trames.find(pred); if (x) return x; await wait(50); }
      throw new Error(pseudo + ' : ' + quoi + ' — jamais reçu. ' + trames.join(' ').slice(-800));
    };
    await attendre((x) => x.startsWith('<k'), 'identification');
    ws.send('<o g="pomme" />\0');
    await attendre((x) => x.startsWith('<p') && x.includes('g="pomme"'), 'le salon');
    return { ws, trames, attendre, dire: (txt) => ws.send(`<t g="pomme" t="m" p="">${txt}</t>\0`) };
  };
  const swf = await ouvrirClient(FRUTIZ, false);
  const voisin = await ouvrirClient(MOD, true);
  swf.dire('/anims');
  const rep = await swf.attendre((x) => x.includes('En ce moment'), 'la réponse à /anims');
  assert.match(rep, /^<t u="admin" t="c" p="" g="pomme"/, 'une ligne privée de l’animation');
  assert.ok(rep.includes('La Cour des Fées ' + RUN + ' (' + A.quand({ debut: A.jourPlus(AUJ, -3), heure: '', fin: A.jourPlus(AUJ, 5) }) + ')'), rep);
  assert.ok(rep.includes('Le détail de chacune'), rep);
  await wait(300);
  assert.ok(!voisin.trames.some((x) => x.includes('En ce moment')), 'le voisin ne la lit pas');
  assert.ok(!voisin.trames.some((x) => x.includes('/anims')), 'et la commande ne part pas au salon');
  voisin.dire('/aide');
  const aide = await voisin.attendre((x) => x.includes('Commandes du chat'), '/aide');
  assert.match(aide, /\/anims — les animations en cours et à venir/);
  swf.ws.close(); voisin.ws.close();
});

// ── Le client : la source ────────────────────────────────────────────────────

const fs = require('node:fs');
const lire = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('source : /anims s’ouvre sur place, et la ligne du salon vient avec celle des logs', () => {
  const LIGHT = lire('public/light.html');
  assert.match(LIGHT, /var CMD_ANIMS = \["\/anims", "\/animations", "\/planning"\];/);
  assert.match(LIGHT, /if \(CMD_ANIMS\.indexOf\(cmd\) !== -1\) \{ ouvrirAnims\(salon \|\| state\.room\); return true; \}/,
    'traitée dans la page : rien ne part au salon');
  assert.match(LIGHT, /montrerLienHisto\(room, set\);[\s\S]{0,120}montrerLienAnims\(room, set\);/);
  // Une nouvelle entrée la ramène, comme le lien des logs.
  assert.strictEqual((LIGHT.match(/delete histoMontre\[[^\]]+\];\s*\n\s*delete animsMontre\[/g) || []).length, 2);
  // Le cadre d'un salon du bureau naît le panneau fermé et vide.
  assert.match(LIGHT, /"#bouille-overlay-stage", "#anims-list"\]/);
  // Aucune icône de plus dans la barre du salon.
  const barre = LIGHT.slice(LIGHT.indexOf('<header id="topbar"'), LIGHT.indexOf('</header>', LIGHT.indexOf('<header id="topbar"')));
  assert.ok(barre.length > 0 && !/anims/i.test(barre), 'la barre d’icônes ne bouge pas');
});

test('source : sur le bureau, une colonne de plus que la fenêtre compte dans son minimum', () => {
  const CSS = lire('public/bureau-frutiz.css');
  const JS = lire('public/bureau-frutiz.js');
  assert.match(CSS, /grid-template-columns: auto minmax\(0, 1fr\) auto auto;/);
  assert.match(CSS, /#chat-panel #anims-drawer \{ grid-area: 1 \/ 3 \/ -1 \/ 4; \}\s*\n\s*body\.bureau-frutiz \.fen #chat-panel #users-drawer \{ grid-area: 1 \/ 4 \/ -1 \/ 5; \}/,
    'entre le fil et les connectés');
  assert.match(JS, /var droite = \{ w: \(connectes \? 128 : 0\) \+ \(anims \? 184 : 0\),/);
  assert.match(JS, /recalerSalon: function \(panneau\) \{/);
});

// ── Le client : dans Chromium ────────────────────────────────────────────────

function playwright() {
  for (const p of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(p); } catch { /* suivant */ }
  }
  return null;
}
// Le premier passage d'un compte neuf ouvre l'éditeur de bouille : on le range.
const rangerEditeur = (page) => page.evaluate(() => document.querySelectorAll('#fb-editor-backdrop.show, #fb-editor.show')
  .forEach((n) => n.classList.remove('show')));

test('Chromium, bureau : la ligne du salon des animations ouvre la colonne, /anims la bascule, ses liens mènent au forum', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  const pw = playwright();
  if (!pw) return t.skip('Playwright absent');
  const nav = await pw.chromium.launch();
  try {
    const ctx = await nav.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fr-FR' });
    await ctx.addInitScript(() => { try { localStorage.setItem('fp_lang', 'fr'); } catch (e) { /* rien */ } });
    const page = await ctx.newPage();
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    await page.goto(BASE + '/light?sid=' + sids[ANIM]);
    await page.waitForFunction(() => window.BureauFrutiz && BureauFrutiz.actif() && !document.getElementById('fb-chargement'), null, { timeout: 40000 });
    await page.evaluate(() => SalonsBureau.rejoindre('pomme'));
    const S = '[data-salon="pomme"]';
    // La ligne, avec le compte du planning (une en cours, rien à venir).
    await page.waitForFunction((s) => [...document.querySelectorAll(s + ' #messages .sys-lien')]
      .some((b) => b.textContent === '... voir les animations (1 en cours) ...'), S, { timeout: 20000 });
    await rangerEditeur(page);
    const largeur = () => page.evaluate((s) => document.querySelector(s).closest('.fen').getBoundingClientRect().width, S);
    const avant = await largeur();
    await page.evaluate((s) => [...document.querySelectorAll(s + ' #messages .sys-lien')]
      .find((b) => /voir les animations/.test(b.textContent)).click(), S);
    await page.waitForSelector(S + ' #anims-drawer.open .an-carte');
    const carte = await page.textContent(S + ' #anims-drawer .an-carte');
    assert.ok(carte.includes('La Cour des Fées ' + RUN), carte);
    assert.ok(carte.includes('Les fées tiennent cour au sapin'), 'le résumé');
    assert.match(await page.textContent(S + ' #anims-drawer .an-section'), /^En cours \(1\)$/);
    await page.waitForTimeout(200);
    assert.ok(await largeur() >= Math.max(avant, 332), 'la fenêtre s’élargit à son nouveau minimum');
    assert.ok(await page.isVisible(S + ' #anims-ajouter'), 'l’animateur peut publier');
    // La commande bascule, et ne part pas au salon.
    const taper = async (txt) => {
      await page.fill(S + ' #compose-input', txt);
      await page.press(S + ' #compose-input', 'Enter');
      await page.waitForTimeout(250);
    };
    const ouvert = () => page.evaluate((s) => !!document.querySelector(s + ' #anims-drawer.open'), S);
    await taper('/anims');
    assert.strictEqual(await ouvert(), false);
    await taper('/planning');
    assert.strictEqual(await ouvert(), true);
    assert.ok(!(await page.$$eval(S + ' #messages .msg', (l) => l.some((x) => /\/(anims|planning)/.test(x.textContent)))),
      'aucune ligne « /anims » dans le fil');
    // « › Voir le sujet du forum », puis « + Ajouter une animation ».
    await page.evaluate((s) => document.querySelector(s + ' #anims-drawer .an-lien').click(), S);
    await page.waitForFunction((id) => (document.querySelector('#forum-frame').getAttribute('src') || '').includes('sujet=' + id), sujets.cour);
    await page.evaluate((s) => document.querySelector(s + ' #anims-ajouter').click(), S);
    await page.waitForFunction((id) => (document.querySelector('#forum-frame').getAttribute('src') || '').includes('nouveau=' + id), boardAnim);
    // Le forum s'ouvre sur le formulaire, avec la ligne des dates.
    const forum = page.frameLocator('#forum-frame');
    await forum.locator('#newtopic-anim-debut').waitFor({ timeout: 15000 });
    await page.evaluate((s) => document.querySelector(s + ' .anims-fermer').click(), S);
    assert.strictEqual(await ouvert(), false, 'la croix referme');
    assert.deepStrictEqual(erreurs, []);
    await ctx.close();
  } finally { await nav.close(); }
});

test('Chromium, téléphone : /anims sort le tiroir, le voile le range ; un Frutiz ne voit pas « + Ajouter »', async (t) => {
  if (!dispo) return t.skip('pas de base PostgreSQL de test disponible');
  const pw = playwright();
  if (!pw) return t.skip('Playwright absent');
  const nav = await pw.chromium.launch();
  try {
    const ctx = await nav.newContext(Object.assign({}, pw.devices['iPhone 13'], { locale: 'fr-FR' }));
    await ctx.addInitScript(() => { try { localStorage.setItem('fp_lang', 'fr'); } catch (e) { /* rien */ } });
    const page = await ctx.newPage();
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    await page.goto(BASE + '/light?sid=' + sids[FRUTIZ]);
    await page.waitForFunction(() => typeof activateTab === 'function', null, { timeout: 30000 });
    await rangerEditeur(page);
    await page.evaluate(() => activateTab('chat'));
    await page.waitForFunction(() => !document.querySelector('#compose-input').disabled && document.querySelector('#room-select').value === 'pomme', null, { timeout: 30000 });
    // La ligne vient ici aussi.
    await page.waitForFunction(() => [...document.querySelectorAll('#chat-panel #messages .sys-lien')]
      .some((b) => /voir les animations \(1 en cours\)/.test(b.textContent)), null, { timeout: 20000 });
    await page.fill('#compose-input', '/anims');
    await page.press('#compose-input', 'Enter');
    await page.waitForSelector('#chat-panel #anims-drawer.open .an-carte');
    assert.ok(await page.isVisible('#drawer-backdrop'), 'le voile');
    assert.strictEqual(await page.isVisible('#anims-ajouter'), false, 'publier est réservé à l’équipe');
    // Ouvrir les connectés range les animations : un tiroir à la fois.
    await page.click('#users-btn');
    await page.waitForSelector('#users-drawer.open');
    assert.strictEqual(await page.evaluate(() => !!document.querySelector('#chat-panel #anims-drawer.open')), false);
    await page.click('#users-btn');
    await page.fill('#compose-input', '/anims');
    await page.press('#compose-input', 'Enter');
    await page.waitForSelector('#chat-panel #anims-drawer.open');
    await page.waitForTimeout(300);
    await page.mouse.click(20, 400);
    await page.waitForTimeout(350);
    assert.strictEqual(await page.evaluate(() => !!document.querySelector('#chat-panel #anims-drawer.open')), false, 'le voile range le tiroir');
    assert.deepStrictEqual(erreurs, []);
    await ctx.close();
  } finally { await nav.close(); }
});
