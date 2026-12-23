'use strict';
/*
 * LA PÉPINIÈRE (pepins.js, /api/pepins*, public/pepins/) : ce que les
 * frutiz déposent, leurs votes, et la prime versée à l'auteur.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { Client } = require('pg');
// Les primes sont éteintes par défaut ; on les allume ici (le serveur lancé plus
// bas en hérite) pour que leur versement reste éprouvé.
process.env.PEPINS_PRIMES = '1';
const P = require('../pepins');

const ROOT = path.join(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PORT = 3771;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-pepins';
const DB = process.env.TEST_DATABASE_URL_PEPINS || 'postgres://postgres@127.0.0.1:5433/frutiparc_pepins';
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-pepins-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Les règles ───────────────────────────────────────────────────────────────

test('règles : un dépôt se remet au propre, ou se refuse', () => {
  const bon = { type: 'bug', sujet: 'forum', titre: '  La   page se fige ', texte: 'a\r\n\r\n\r\n\r\nb ' };
  assert.deepEqual(P.valider(bon), { ok: true, type: 'bug', sujet: 'forum', titre: 'La page se fige', texte: 'a\n\nb' });
  const refus = (x) => P.valider(Object.assign({}, bon, x)).code;
  assert.equal(refus({ type: 'constructor' }), 'type');
  assert.equal(refus({ sujet: 'toString' }), 'sujet');
  assert.equal(refus({ titre: 'abc' }), 'titreCourt');
  assert.equal(refus({ titre: 'x'.repeat(81) }), 'titreLong');
  assert.equal(refus({ texte: 'x'.repeat(1001) }), 'texteLong');
  assert.equal(P.valider(undefined).ok, false);
});

test('règles : mûr à quinze votes dont 70 % pour, tant que c\'est ouvert', () => {
  assert.equal(P.mur({ etat: 'nouveau', pour: 14, contre: 0 }), false);
  assert.equal(P.mur({ etat: 'nouveau', pour: 15, contre: 0 }), true);
  assert.equal(P.mur({ etat: 'vu', pour: 14, contre: 6 }), true);
  assert.equal(P.mur({ etat: 'vu', pour: 13, contre: 7 }), false);
  assert.equal(P.mur({ etat: 'fait', pour: 50, contre: 0 }), false);
});

test('règles : la prime suit le type, se règle, et le staff n\'en a pas', () => {
  assert.deepEqual(P.PRIMES, { bug: 10, amelioration: 15, idee: 20 });
  assert.equal(P.primeDe({ type: 'idee', prime: null }), 20);
  assert.equal(P.primeDe({ type: 'idee', prime: 0 }), 0);
  assert.equal(P.primeDe({ type: 'idee', prime: 35, staff: true }), 0);
  for (const v of ['', null, -1, 101, 2.5, 'abc', undefined]) assert.equal(P.lirePrime(v), null, String(v));
  assert.equal(P.lirePrime('25'), 25);
});

test('règles : sans PEPINS_PRIMES, personne ne gagne rien et la page n\'en parle pas', () => {
  const env = Object.assign({}, process.env);
  delete env.PEPINS_PRIMES;
  const dit = execFileSync(process.execPath, ['-e',
    "const P=require('./pepins');console.log(P.PRIMES_ACTIVES,P.primeDe({type:'idee',prime:null}),P.primeDe({type:'bug',prime:50}))"], { cwd: ROOT, env });
  assert.equal(String(dit).trim(), 'false 0 0');
  const srv = lire('server.js');
  assert.match(srv, /primes: Pepins\.PRIMES_ACTIVES \? Pepins\.PRIMES : null/);
  assert.match(srv, /if \(!Pepins\.PRIMES_ACTIVES\) return pepinsRefus/);
});

// ── Les langues ──────────────────────────────────────────────────────────────

test('langues : chaque phrase de la page et du serveur a son anglais', () => {
  const html = lire('public/pepins/index.html');
  let dico = {};
  new Function('FPI18n', lire('public/i18n/en/pepins.js'))({ ajouter: (l, d) => { dico = Object.assign(dico, d); } });
  const cles = new Set([...html.matchAll(/(?:T|T\.n)\('(pepins\.[\w.]+)'|data-i18n="(pepins\.[\w.]+)"/g)].map((m) => m[1] || m[2]));
  assert.ok(cles.size > 60, cles.size + ' clés');
  for (const c of cles) assert.ok(dico[c], 'anglais manquant : ' + c);
  for (const c of Object.keys(dico)) assert.ok(cles.has(c), 'clé inutile : ' + c);
  const srv = lire('server.js');
  const bloc = srv.slice(srv.indexOf('const PEPINS_REFUS = {'), srv.indexOf('function pepinsRefus('));
  const refus = [...bloc.matchAll(/^ {2}(\w+): \[\d+, /gm)].map((m) => 'pepins.refus.' + m[1]);
  assert.deepEqual(Object.keys(require('../i18n-serveur/en/pepins')).sort(), refus.sort());
  const histo = require('../i18n-serveur/en/historique');
  for (const m of srv.matchAll(/pepinsPrevenir\([\w.]+, '(\w+)'/g)) assert.ok(histo['historique.pepin.' + m[1]], m[1]);
  assert.ok(histo['historique.kikooz.motif.pepin']);
});

test('mobile : écrire à l\'auteur depuis sa fiche range la Pépinière, sans toucher au bureau', () => {
  const html = lire('public/light.html');
  assert.match(html, /case "fiche-mp":\s+fermerFiche.*ouvrirPrive\(p\); rangerPepins\(\);/);
  assert.match(html, /case "fiche-mail":\s+fermerFiche.*rangerPepins\(\);/);
  assert.match(html, /function rangerPepins\(\) \{\s+if \(!document\.body\.classList\.contains\("bureau-frutiz"\)\) closePepinsSheet\(\);/);
});

// ── Le serveur ───────────────────────────────────────────────────────────────

let proc = null, dispo = false;
async function sql(q, params) {
  const c = new Client({ connectionString: DB });
  await c.connect();
  try { return (await c.query(q, params)).rows; } finally { await c.end(); }
}
before(async () => {
  const admin = new Client({ connectionString: DB.replace(/\/[^/]+$/, '/postgres') });
  try {
    await admin.connect();
    await admin.query('DROP DATABASE IF EXISTS ' + DB.split('/').pop());
    await admin.query('CREATE DATABASE ' + DB.split('/').pop());
    await admin.end();
  } catch { try { await admin.end(); } catch {} return; }
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, { PORT: String(PORT), DATABASE_URL: DB, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: CLE, XMLSOCKET_PORT: '5771', FRUTISCORE_PORT: '5772', FRUTI_DATA_DIR: DONNEES }),
    stdio: 'ignore',
  });
  for (let i = 0; i < 160 && !dispo; i++) {
    try { dispo = (await fetch(BASE + '/api/pepins')).ok; } catch {}
    if (!dispo) await wait(250);
  }
  if (!dispo) throw new Error('serveur ou schéma indisponible');
  for (const u of ['anais', 'basile', 'cyril', 'modo', 'gardien', 'gardienne']) await compte(u);
  for (const u of ['gardien', 'gardienne']) assert.ok((await fiche(u, { admin_role: 'pepins' })).ok);
  assert.ok((await fiche('modo', { is_moderator: true })).ok);
});
after(() => {
  if (proc) proc.kill('SIGKILL');
  fs.rmSync(DONNEES, { recursive: true, force: true });
});
const sansBase = (t) => (dispo ? false : (t.skip('Postgres indisponible'), true));

const sids = {};
const post = async (url, corps) => {
  const r = await fetch(BASE + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  return Object.assign(await r.json(), { http: r.status });
};
async function compte(u) {
  await post('/api/auth/register', { username: u, password: 'secret123' });
  sids[u] = (await post('/api/auth/login', { username: u, password: 'secret123' })).sid;
  assert.ok(sids[u], 'connexion de ' + u);
}
const fiche = (u, champs) => fetch(BASE + '/api/admin/users/' + u, {
  method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-admin-key': CLE }, body: JSON.stringify(champs) });
const boite = async (u, lang) => (await fetch(BASE + '/api/pepins?sid=' + (sids[u] || ''), { headers: lang ? { 'Accept-Language': lang } : {} })).json();
const un = async (id, u) => (await boite(u || 'gardien')).pepins.find((p) => p.id === id);
let n = 0;
const deposer = (u, x) => post('/api/pepins', Object.assign({ sid: sids[u], type: 'idee', sujet: 'forum', titre: 'Un pépin numéro ' + (++n), texte: '' }, x));
const voter = (u, id, vote) => post('/api/pepins/voter', { sid: sids[u], id, vote });
const gerer = (u, id, x) => post('/api/pepins/gerer', Object.assign({ sid: sids[u], id }, x));
const solde = async (u) => (await (await fetch(BASE + '/api/paris?sid=' + sids[u])).json()).solde;
const journal = async (u) => (await sql('SELECT l.* FROM user_logs l JOIN users x ON x.id = l.user_id WHERE x.username = $1', [u])).map((l) => JSON.stringify(l)).join('\n');

test('dépôt : il faut être connecté, et personne n\'a de limite', async (t) => {
  if (sansBase(t)) return;
  assert.equal((await post('/api/pepins', { type: 'bug' })).code, 'auth');
  assert.equal((await deposer('anais', { titre: 'x' })).code, 'titreCourt');
  for (let i = 0; i < 6; i++) assert.ok((await deposer('anais')).ok);
  const d = await boite('anais');
  assert.equal(d.staff, false);
  assert.ok(d.pepins.length && d.pepins.every((p) => !p.fiche), 'un joueur n\'a pas le raccourci vers la frutifiche');
  for (let i = 0; i < 5; i++) assert.ok((await deposer('modo')).ok);
  const m = await boite('modo');
  for (const b of [m, await boite('gardien')]) assert.ok(b.staff && b.pepins.every((p) => p.fiche), 'le staff ouvre la frutifiche de chaque auteur');
  assert.ok(m.pepins.filter((p) => p.soi).every((p) => p.staff && p.prime === 0));
});

test('dépôt : plus aucune limite par semaine, ni au serveur ni sur la page', () => {
  for (const f of ['pepins.js', 'server.js', 'db.js', 'public/pepins/index.html', 'public/i18n/en/pepins.js']) {
    assert.doesNotMatch(lire(f), /LIMITE_SEMAINE|pepinsDepuis|pepinsRestants|d\.restants|pepins\.form\.(plein|restants)/, f);
  }
  // « En déposer un autre » ouvre un formulaire NEUF : le clic n'est pas un pépin à retoucher.
  assert.match(lire('public/pepins/index.html'), /\$\('#encore'\)\.addEventListener\('click', function \(\) \{ ouvrirDepot\(\); \}\);/);
});

test('vote : un par frutiz, modifiable, retirable, jamais sur le sien', async (t) => {
  if (sansBase(t)) return;
  const { id } = await deposer('anais');
  assert.equal((await voter('anais', id, 1)).code, 'soi');
  assert.equal((await voter('', id, 1)).code, 'auth');
  assert.equal((await voter('basile', id, 5)).code, 'requete');
  assert.equal((await voter('basile', 999999, 1)).code, 'inconnu');
  await voter('basile', id, 1); await voter('basile', id, 1);
  let p = await un(id, 'basile');
  assert.deepEqual([p.pour, p.contre, p.mien], [1, 0, 1]);
  await voter('basile', id, -1);
  p = await un(id, 'basile');
  assert.deepEqual([p.pour, p.contre, p.mien], [0, 1, -1]);
  await voter('basile', id, 0);
  p = await un(id, 'basile');
  assert.deepEqual([p.pour, p.contre, p.mien], [0, 0, 0]);
  // « Peu importe » (2) : compté à part, ni pour ni contre ; il se change et se retire comme les autres.
  assert.ok((await voter('basile', id, 2)).ok);
  p = await un(id, 'basile');
  assert.deepEqual([p.pour, p.contre, p.neutre, p.mien], [0, 0, 1, 2]);
  await voter('basile', id, 1);
  p = await un(id, 'basile');
  assert.deepEqual([p.pour, p.contre, p.neutre, p.mien], [1, 0, 0, 1]);
  await voter('basile', id, 0);
});

test('« Peu importe » : un troisième bouton gris, qui ne pèse pas sur le mur', () => {
  const page = lire('public/pepins/index.html');
  assert.match(page, /bouton\(2, T\('pepins\.peuImporte', 'Peu importe'\), p\.neutre \|\| 0\)/);
  assert.match(page, /\.agir \.gel\.neutre\[aria-pressed=true\] \{ background: #8A8A8A;/);
  assert.match(lire('db.js'), /CHECK \(vote IN \(1, -1, 2\)\)/);
  // Le mur ne compte que les oui et les non.
  assert.equal(P.mur({ etat: 'nouveau', pour: 15, contre: 0, neutre: 40 }), true);
  assert.equal(P.mur({ etat: 'nouveau', pour: 10, contre: 0, neutre: 40 }), false);
});

test('gardiens : eux seuls changent les états, et leur rôle n\'ouvre pas l\'admin', async (t) => {
  if (sansBase(t)) return;
  const { id } = await deposer('anais');
  for (const u of ['anais', 'modo']) assert.equal((await gerer(u, id, { etat: 'fait' })).code, 'gardien', u);
  assert.equal((await un(id)).etat, 'nouveau');
  assert.equal((await boite('modo')).gere, false);
  assert.equal((await boite('gardien')).gere, true);
  assert.equal((await gerer('gardien', id, { etat: 'nimporte' })).code, 'requete');
  assert.equal((await gerer('gardien', id, { prime: 5000 })).code, 'prime');
  const r = await fetch(BASE + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'gardien', password: 'secret123' }) });
  assert.ok(r.status >= 400, 'pas de session d\'admin : ' + r.status);
});

test('réalisé : la prime réglée va à l\'auteur, une seule fois ; les votants sont remerciés sans rien gagner', async (t) => {
  if (sansBase(t)) return;
  const { id } = await deposer('anais', { titre: 'Trier le carnet par pseudo' });
  await voter('basile', id, 1); await voter('cyril', id, -1);
  const avant = { anais: await solde('anais'), basile: await solde('basile') };
  assert.ok((await gerer('gardien', id, { prime: 25 })).ok);
  // Les deux gardiens en même temps.
  await Promise.all([gerer('gardien', id, { etat: 'fait' }), gerer('gardienne', id, { etat: 'fait' })]);
  await wait(400);
  assert.equal(await solde('anais'), avant.anais + 25);
  assert.equal(await solde('basile'), avant.basile);
  assert.equal((await un(id)).versee, 25);
  assert.equal((await gerer('gardien', id, { prime: 30 })).code, 'primeVersee');
  assert.equal((await voter('basile', id, 0)).code, 'clos');
  // Défait puis refait : rien de plus.
  await gerer('gardien', id, { etat: 'encours' }); await gerer('gardien', id, { etat: 'fait' });
  await wait(300);
  assert.equal(await solde('anais'), avant.anais + 25);
  assert.match(await journal('anais'), /historique\.pepin\.faitPrime/);
  assert.match(await journal('basile'), /historique\.pepin\.soutenu/);
  assert.doesNotMatch(await journal('cyril'), /historique\.pepin\.soutenu/);
});

test('réalisé : ni le staff, ni un gardien sur son propre pépin, ne touchent de prime', async (t) => {
  if (sansBase(t)) return;
  const avant = [await solde('modo'), await solde('anais')];
  const a = await deposer('modo');
  await gerer('gardien', a.id, { etat: 'fait' });
  // Déposé comme joueur, puis devenu gardien.
  const b = await deposer('anais');
  await fiche('anais', { admin_role: 'pepins' });
  await gerer('anais', b.id, { etat: 'fait' });
  await fiche('anais', { admin_role: '' });
  await wait(300);
  assert.deepEqual([await solde('modo'), await solde('anais')], avant);
});

test('double : ses votes passent à l\'original, qui seul reste visible', async (t) => {
  if (sansBase(t)) return;
  const o = (await deposer('anais')).id, d = (await deposer('cyril')).id;
  await voter('basile', d, 1); await voter('anais', d, 1);
  assert.equal((await gerer('gardien', d, { etat: 'double', doubleDe: d })).code, 'original');
  assert.ok((await gerer('gardien', d, { etat: 'double', doubleDe: o })).ok);
  assert.equal((await un(o)).pour, 1, 'basile, mais pas anais sur son propre pépin');
  assert.equal(await un(d, 'basile'), undefined);
  assert.ok(await un(d, 'cyril'), 'son auteur le voit encore');
});

test('réponse et retrait : la réponse se lit, un pépin retiré disparaît', async (t) => {
  if (sansBase(t)) return;
  const { id } = await deposer('basile');
  await gerer('gardien', id, { reponse: 'On regarde ça <b>bientôt</b>' });
  assert.equal((await un(id, 'anais')).reponse, 'On regarde ça <b>bientôt</b>');
  await wait(200);
  assert.match(await journal('basile'), /historique\.pepin\.reponse/);
  await gerer('gardien', id, { etat: 'retire' });
  assert.equal(await un(id, 'anais'), undefined);
  assert.equal((await voter('anais', id, 1)).code, 'inconnu');
  assert.ok(await un(id, 'gardien'));
});

test('notifications : coupées, plus rien n\'arrive ; remises, ça reprend', async (t) => {
  if (sansBase(t)) return;
  const regler = (u, actives) => post('/api/pepins/notifs', { sid: sids[u], actives });
  assert.equal((await regler('', false)).code, 'auth');
  assert.equal((await regler('cyril', 'non')).code, 'requete');
  assert.equal((await boite('cyril')).notifs, true, 'activées au départ');
  assert.equal((await boite('')).notifs, null);
  assert.ok((await regler('cyril', false)).ok);
  assert.equal((await boite('cyril')).notifs, false);
  assert.equal((await boite('basile')).notifs, true, 'chacun la sienne');
  const { id } = await deposer('cyril', { titre: 'Un pépin silencieux' });
  await gerer('gardien', id, { etat: 'encours', reponse: 'On regarde' });
  await wait(200);
  assert.doesNotMatch(await journal('cyril'), /Un pépin silencieux/);
  assert.equal((await un(id, 'cyril')).reponse, 'On regarde', 'la réponse se lit toujours sur la page');
  assert.ok((await regler('cyril', true)).ok);
  await gerer('gardien', id, { etat: 'refuse' });
  await wait(200);
  assert.match(await journal('cyril'), /historique\.pepin\.refuse/);
});

test('notifications : toutes les nouvelles passent par la case', () => {
  const srv = lire('server.js');
  assert.equal((srv.match(/type: USER_LOG_TYPE\.PEPIN/g) || []).length, 1, 'un seul endroit prévient');
  assert.match(srv, /async function pepinsPrevenir[\s\S]{0,200}db\.pepinsNotifs\(qui\)[\s\S]{0,160}if \(!veut\) return;/);
  assert.match(lire('db.js'), /ADD COLUMN IF NOT EXISTS pepins_muet BOOLEAN NOT NULL DEFAULT FALSE/);
});
