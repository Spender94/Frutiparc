'use strict';
/*
 * LA FEUILLE DE GASPARD — L'ACCESSOIRE DES 200 JOURS
 *
 * « J'aimerais notamment offrir un accessoire unique déblocable après 200 j de
 * connexion consécutifs », « dans le même style que les accessoires existants,
 * et surtout, qui s'adapte correctement sur toutes les bouilles ». Et, après un
 * premier essai : « dans l'univers Frutiparc », des personnages ou des éléments
 * qui existent.
 *
 * Ce que ce test tient :
 *   · le DESSIN (feuilleGaspard.js) : celui des SWF d'origine, toujours le
 *     même, dans les bornes du catalogue, et posé au même endroit sur les 63
 *     coiffures du site ;
 *   · sa PLACE au catalogue : à la suite de ce qui existe déjà, puis pour
 *     toujours la même — c'est elle qui est écrite dans la bouille des joueurs ;
 *   · le PALIER : à 200 jours et pas avant, une seule fois, sans rien changer à
 *     celui des 100 jours ; rattrapé au démarrage ;
 *   · la main laissée à l'ADMIN : un dessin remplacé n'est pas écrasé, une
 *     feuille retirée ne s'offre plus ;
 *   · et il ne se vend pas, ni dans un sens ni dans l'autre.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { Client } = require('pg');
const WebSocket = require(path.join(__dirname, '..', 'node_modules', 'ws'));

const ROOT = path.join(__dirname, '..');
const Feuille = require(path.join(ROOT, 'feuilleGaspard.js'));
const Swf = require(path.join(ROOT, 'public/js/bouille-swf.js'));
require(path.join(ROOT, 'public/js/bouille-avm.js'));
const Moteur = require(path.join(ROOT, 'public/js/bouille-moteur.js'));
const Variante = require(path.join(ROOT, 'public/js/bouille-variante.js'));
const SERVEUR = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

const PORT = 3697;
const BASE = `http://127.0.0.1:${PORT}`;
const DB = process.env.TEST_DATABASE_URL_FEUILLE || 'postgres://postgres@127.0.0.1:5433/frutiparc_feuille';
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-feuille-'));
const ADMIN = { 'x-admin-key': 'cle-feuille', 'Content-Type': 'application/json' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const paire = (n) => Moteur.encode62(n, 2);

// ── Le dessin ──────────────────────────────────────────────────────────────

function famille0() {
  const brut = fs.readFileSync(path.join(ROOT, 'public/fbouille/famille0.swf'));
  return Swf.decompresser(brut.buffer.slice(brut.byteOffset, brut.byteOffset + brut.byteLength)).then(Swf.lire);
}

test('les dessins gardés sont ceux des SWF d’origine, au tracé près', async () => {
  const { extraire, SORTIE } = require(path.join(ROOT, 'scripts/extraire-feuille-gaspard.js'));
  assert.deepEqual(JSON.parse(fs.readFileSync(SORTIE, 'utf8')), await extraire());
});

test('le film : toujours le même, dans les bornes du catalogue, aux couleurs d’origine', () => {
  const v = Feuille.varianteFeuille();
  assert.deepEqual(Feuille.varianteFeuille(), v);
  assert.deepEqual([v.famille, v.type], [0, 3]);
  const n = v.anim.durees.length;
  assert.ok(n >= 2 && n <= 32, n + ' images');
  assert.ok(v.anim.durees.every((d) => Number.isInteger(d) && d >= 1 && d <= 96), 'des tenues entières, de 1 à 96');
  assert.ok(v.paths.length <= 2000, v.paths.length + ' tracés');
  for (const p of v.paths) {
    assert.match(p.d, /^M/);
    assert.ok(p.d.length <= 20000);
    assert.match(p.fill, /^rgb\(\d+,\d+,\d+\)$/);
    assert.ok(p.m.length === 6 && p.m.every(Number.isFinite), 'une matrice finie');
    // Ni niveau ni teinte : la feuille de Gaspard est verte, pour tout le monde.
    assert.equal(p.slot, undefined);
    assert.ok(!p.image || p.image <= n);
  }
  // La feuille est de toutes les images, et il y a toujours au moins un papillon.
  assert.equal(v.paths.filter((p) => !p.image).length, 11);
  const ORANGE = 'rgb(255,102,0)', ROSE = 'rgb(255,102,153)';
  const a = (k, teinte) => v.paths.some((p) => p.image === k && p.fill === teinte);
  const images = Array.from({ length: n }, (_, k) => k + 1);
  assert.ok(images.every((k) => a(k, ORANGE) || a(k, ROSE)), 'jamais seule');
  assert.ok(a(1, ORANGE) && !a(1, ROSE), 'l’orange d’abord : c’est lui, sur les vignettes');
  assert.ok(images.some((k) => a(k, ROSE) && !a(k, ORANGE)), 'puis le rose, à son tour');
  assert.ok(images.filter((k) => a(k, ORANGE) && a(k, ROSE)).length >= 16, 'et leurs rondes, à deux');
  // Animé pour de bon : une pose tenue une seconde ou plus ne fait pas le film.
  const total = v.anim.durees.reduce((x, y) => x + y, 0);
  assert.ok(v.anim.durees.filter((d) => d < 10).reduce((x, y) => x + y, 0) > total / 2, 'plus de la moitié en mouvement');
});

test('sans trou : elle descend jusqu’à la coupe des cheveux, et son envers passe derrière la tête', () => {
  const fixes = Feuille.varianteFeuille().paths.filter((p) => !p.image);
  const derriere = fixes.filter((p) => p.avant === false);
  assert.equal(derriere.length, 2, 'l’envers, derrière');
  const [fond, ...dessus] = fixes.filter((p) => p.avant !== false);
  assert.match(fond.d, /^M-61 -34\.6/, 'le fond d’abord, sous les aplats qui se touchent sans se recouvrir');
  assert.ok(dessus.length >= 6);
  // Sous une casquette, les franges du site sont coupées à plat vers y = 39 :
  // le bord gauche passe dessous. Et le sommet du crâne (y = 7) reste couvert.
  const y = (px, py) => fond.m[1] * px + fond.m[3] * py + fond.m[5];
  assert.ok(y(-30, -15) > 42 && y(-30, -15) < 45, 'le bord gauche : ' + y(-30, -15));
  assert.ok(y(3, -44.1) < 7, 'le sommet : ' + y(3, -44.1));
});

test('la ronde : les deux papillons ne se marchent pas dessus, et restent au-dessus des yeux', () => {
  const v = Feuille.varianteFeuille();
  const corps = require('../feuilleGaspard.dessins.json').papillon.corps[0];
  for (let k = 1; k <= v.anim.durees.length; k++) {
    // L'ancrage de chaque papillon, dans la scène de 100 × 100 : son corps.
    const ici = v.paths.filter((p) => p.image === k && p.d === corps.d).map((p) => [p.m[4], p.m[5]]);
    assert.ok(ici.length === 1 || ici.length === 2, 'image ' + k);
    for (const [, y] of ici) assert.ok(y > 8 && y < 40, 'image ' + k + ' : ' + y);
    if (ici.length === 2) assert.ok(Math.hypot(ici[0][0] - ici[1][0], ici[0][1] - ici[1][1]) > 17, 'image ' + k + ' : trop près');
  }
});

test('l’arrière reste ramassé : sa pointe ne descend pas plus bas que celle de Gaspard', () => {
  const fixes = Feuille.varianteFeuille().paths.filter((p) => !p.image);
  const points = fixes.flatMap((p) => [...p.d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [
    p.m[0] * m[1] + p.m[2] * m[2] + p.m[4], p.m[1] * m[1] + p.m[3] * m[2] + p.m[5]]));
  const bas = Math.max(...points.map((p) => p[1])), droite = Math.max(...points.map((p) => p[0]));
  // Chez Gaspard, sur la même scène, elle finit en (113,6 ; 74,6).
  assert.ok(bas < 72 && bas > 62, 'le bas : ' + bas);
  assert.ok(droite < 110, 'la droite : ' + droite);
  // Les dessins d'origine sont coupés aux bons endroits : sinon, rien n'aurait changé.
  const [contour, envers] = fixes.filter((p) => p.avant === false);
  const { envers: origine } = require('../feuilleGaspard.dessins.json');
  assert.match(origine[0].d, /L43\.2 21\.7L7\.1 15\.8/);
  assert.match(origine[1].d, /L8\.4 15\.2/);
  assert.ok(contour.d.split('Q').length > origine[0].d.split('Q').length);
  assert.ok(envers.d.split('Q').length > origine[1].d.split('Q').length);
});

test('elle se pose au même endroit sur toutes les coiffures du site', async () => {
  const defs = await famille0();
  const v = Feuille.varianteFeuille();
  const rep = Variante.repere(defs, v.type, v.coiffureRef);
  assert.equal(rep.variantes, Feuille.BASE_CASQUETTES, 'le compte des casquettes d’origine, dans famille0.swf');
  // « Au même endroit » : au tiers de point près, sur une scène de cent.
  for (let h = 4; h <= 66; h++) {
    const m = Variante.repere(defs, v.type, h).versScene;
    for (const k of ['a', 'b', 'c', 'd']) assert.ok(Math.abs(m[k] - rep.versScene[k]) < 0.02, `coiffure ${h}, ${k} : ${m[k]}`);
    for (const k of ['e', 'f']) assert.ok(Math.abs(m[k] - rep.versScene[k]) < 0.34, `coiffure ${h}, ${k} : ${m[k]}`);
  }
  // Injecté une fois, il se porte : le moteur accepte l'état, sur chacune.
  const place = Variante.injecter(defs, Object.assign({}, v, { index: Feuille.BASE_CASQUETTES })).variante;
  assert.equal(place, Feuille.BASE_CASQUETTES);
  for (const h of [4, 14, 25, 42, 58, 66]) {
    const mo = new Moteur.Moteur(defs, { alea: () => 0.5 });
    mo.creerVisage();
    mo.definir([0, 3, 0, h, 0, 2, 7, v.type, place, 0, 0, 0].map(paire).join(''));
    for (let i = 0; i < 400; i++) mo.avancer();
  }
});

test('le palier, l’article et l’ordre du démarrage', () => {
  assert.match(SERVEUR, /\{ jours: 200, packId: 630200, pret: \(\) => feuillePrete,/);
  assert.match(SERVEUR, /id: 630200,\s*\n\s*name: 'Feuille de Gaspard',[\s\S]{0,400}?recompense: true,/);
  // Jamais sans la base : d'abord la lire, puis s'y inscrire, puis offrir.
  assert.match(SERVEUR, /const enBase = await db\.loadBouilleVariantes\(\);[\s\S]{0,1600}?await installerVariantesLivrees\(\);\s*\n\s*\} catch[^\n]*\n[\s\S]{0,300}?rattraperCadeauSerie\(\)\.catch/);
  // Ni vendu par la vitrine, dans aucune couleur.
  assert.match(SERVEUR, /VITRINE_RESERVES\.add\(vitrineForme\(encode62\(v\.type\) \+ encode62\(v\.index, 2\) \+ '000000'\)\);\s*\n\s*feuillePrete =/);
  const en = Object.assign({}, require(path.join(ROOT, 'i18n-serveur/en/historique.js')), require(path.join(ROOT, 'i18n-serveur/en/boutique.js')));
  for (const k of ['historique.cadeauSerie200', 'boutique.630200.nom', 'boutique.630200.description', 'boutique.630200.commentaire']) assert.ok(en[k], k);
  assert.match(en['historique.cadeauSerie200'], /\{serie\}[\s\S]*\{nom\}/);
});

// ── Le cadeau, avec un vrai serveur et une vraie base ──────────────────────

let proc = null, dispo = false;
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
  } catch { try { await admin.end(); } catch { /* jamais ouverte */ } return false; }
}
async function demarrer(allumee = true) {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: DB, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: 'cle-feuille', XMLSOCKET_PORT: '5871', FRUTISCORE_PORT: '5872', FRUTI_DATA_DIR: DONNEES,
      FEUILLE_GASPARD: allumee ? '' : '0',
    }),
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  let journal = '';
  proc.stdout.on('data', (d) => { journal += d.toString('utf8'); });
  for (let i = 0; i < 240; i++) {
    try {
      if (journal.includes('[DB] Connected and schema ready')
        && (await fetch(BASE + '/api/loadFrutiSlots?game=snake3')).ok) { await wait(500); return; }
    } catch { /* pas encore levé */ }
    await wait(250);
  }
  throw new Error('serveur indisponible');
}
async function arreter() {
  if (!proc) return;
  const p = proc; proc = null;
  await new Promise((r) => { p.once('exit', r); p.kill('SIGKILL'); });
}
// Éteinte d'abord, comme un parc qui ne l'a jamais vue.
before(async () => { dispo = await baseNeuve(); if (dispo) await demarrer(false); });
after(async () => {
  await arreter();
  try { fs.rmSync(DONNEES, { recursive: true, force: true }); } catch { /* déjà parti */ }
});
const post = (url, body, h) => fetch(BASE + url, { method: 'POST', headers: h || { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
const jourParis = (recul) => {
  const d = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - recul);
  return d.toISOString().substring(0, 10);
};
async function connecter(pseudo) {
  let r = {};
  for (let i = 0; i < 20 && !r.sid; i++) {
    r = await post('/api/auth/login', { username: pseudo, password: 'secret123' }).catch(() => ({}));
    if (!r.sid) await wait(250);
  }
  assert.ok(r.sid, 'session de ' + pseudo);
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`);
  let recu = '';
  ws.on('message', (d) => { recu += d.toString('utf8'); });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  ws.send(`<k l="${pseudo}" s="${r.sid}" lc="1" />\0`);
  for (let i = 0; i < 80 && !recu.includes('<k'); i++) await wait(50);
  await wait(400);
  ws.close();
}
const cadeaux = (pseudo) => sql(`SELECT a.shop_id, a.name, a.value, u.fbouille FROM user_accessories a JOIN users u ON u.id = a.user_id
  WHERE u.username = $1 AND a.shop_id IN (630100, 630200) ORDER BY a.shop_id`, [pseudo]);
const laFeuilleDuSite = async () => (await (await fetch(BASE + '/api/light/variantes')).json()).liste.find((v) => v.nom === 'Feuille de Gaspard');
const serieA = (pseudo, n, recul = 1) => sql('UPDATE users SET daily_kikooz_day = $1, daily_streak = $2 WHERE username = $3', [jourParis(recul), n, pseudo]);

test('éteinte, rien n’en paraît : ni variante, ni article, ni cadeau', async (t) => {
  if (!dispo) return t.skip('Postgres indisponible sur 5433');
  await post('/api/auth/register', { username: 'sterne', password: 'secret123' });
  await wait(600);
  await arreter();                   // la série se lit en base au démarrage
  await serieA('sterne', 230);
  await demarrer(false);
  await connecter('sterne');
  assert.equal(await laFeuilleDuSite(), undefined);
  assert.equal((await sql('SELECT COUNT(*)::int AS n FROM shop_packs WHERE id = 630200'))[0].n, 0);
  assert.deepEqual((await cadeaux('sterne')).map((c) => c.shop_id), [630100], 'celui des 100 jours seulement');
  await arreter();
  await demarrer();
  assert.deepEqual((await cadeaux('sterne')).map((c) => c.shop_id), [630100, 630200], 'allumée : rattrapée au démarrage');
});

test('200 jours : la feuille, à la suite des variantes déjà publiées, une seule fois', async (t) => {
  if (!dispo) return t.skip('Postgres indisponible sur 5433');
  // Sur un catalogue vide, elle prend la première place libre.
  assert.equal((await laFeuilleDuSite()).index, Feuille.BASE_CASQUETTES);
  for (const p of ['sable', 'galet', 'ecume', 'varech']) await post('/api/auth/register', { username: p, password: 'secret123' });
  for (let i = 0; i < 80; i++) {
    if ((await sql(`SELECT COUNT(*)::int AS n FROM users WHERE username IN ('sable','galet','ecume','varech') AND fbouille IS NOT NULL`))[0].n === 4) break;
    await wait(150);
  }
  await wait(300);
  await arreter();
  // Un parc comme le nôtre : deux casquettes de graphistes publiées AVANT elle.
  await sql(`DELETE FROM bouille_variantes`);
  await sql(`DELETE FROM app_state WHERE key = 'variante_feuille_empreinte'`);
  await sql(`DELETE FROM shop_packs WHERE id = 630200`);
  const trace = JSON.stringify([{ d: 'M40 10L50 10L50 20Z', fill: '#ff0000' }]);
  await sql(`INSERT INTO bouille_variantes (id, nom, famille, type, idx, coiffure, paths, rang)
    VALUES ('v1', 'Toque', 0, 3, 38, 8, $1, 0), ('v2', 'Tricorne', 0, 3, 39, 8, $1, 1)`, [trace]);
  await serieA('sable', 199);        // y arrive en se connectant
  await serieA('galet', 198);        // pas encore
  await serieA('ecume', 150);        // entre les deux paliers
  await serieA('varech', 412, 30);   // parti depuis un mois, jamais servi
  await demarrer();
  const feuille = await laFeuilleDuSite();
  assert.equal(feuille.index, 40, 'à la suite, sans prendre la place de personne');
  const { paths, anim } = Feuille.varianteFeuille();
  assert.deepEqual([feuille.paths.length, feuille.anim], [paths.length, anim], 'le film entier');
  const suffixe = '3' + paire(40) + '000000';
  assert.equal((await sql('SELECT suffix9 FROM shop_packs WHERE id = 630200'))[0].suffix9, suffixe, 'l’article le suit');

  for (const p of ['sable', 'galet', 'ecume']) await connecter(p);
  const s = await cadeaux('sable');
  assert.deepEqual(s.map((c) => c.shop_id), [630100, 630200], 'la feuille, et le cadeau des 100 jours qui lui manquait');
  assert.equal(s[1].name, 'Feuille de Gaspard');
  assert.equal(s[1].value, String(s[1].fbouille).substring(0, 15) + suffixe, 'sur sa bouille');
  assert.deepEqual((await cadeaux('galet')).map((c) => c.shop_id), [630100], '199 jours : pas encore');
  assert.deepEqual((await cadeaux('ecume')).map((c) => c.shop_id), [630100]);
  assert.deepEqual((await cadeaux('varech')).map((c) => c.shop_id), [630100, 630200], 'absent : rattrapé au démarrage');
  const mots = await sql(`SELECT l.content FROM user_logs l JOIN users u ON u.id = l.user_id WHERE u.username = 'sable' AND l.content LIKE '%Feuille de Gaspard%'`);
  assert.equal(mots.length, 1);
  assert.match(mots[0].content, /^200 jours de connexion d'affilée ! .*il te donne son chapeau\. L'accessoire Feuille de Gaspard t'attend/);
  await connecter('sable');
  assert.equal((await cadeaux('sable')).length, 2, 'une seule fois');
  // Aucun des deux cadeaux ne se revend : rendu pour trente kikooz, il serait
  // redonné à la connexion suivante, et ainsi de suite.
  const { sid } = await post('/api/auth/login', { username: 'sable', password: 'secret123' });
  for (const id of [630100, 630200]) {
    assert.equal((await (await fetch(`${BASE}/api/light/shop/revente?sid=${sid}&id=${id}`)).json()).ok, false, 'pas d’offre pour ' + id);
    assert.equal((await post('/api/light/shop/vendre', { sid, id })).ok, false, 'pas de vente pour ' + id);
  }
  assert.equal((await cadeaux('sable')).length, 2, 'ils sont toujours là');
  // Et il ne s'achète pas.
  const boutique = await (await fetch(BASE + '/api/light/shop')).json().catch(() => ({}));
  assert.ok(!JSON.stringify(boutique).includes('630200'), 'absent des rayons');
});

test('l’admin garde la main : dessin remplacé, place tenue, retrait respecté', async (t) => {
  if (!dispo) return t.skip('Postgres indisponible sur 5433');
  const trace = [{ d: 'M10 10L60 10L60 40Z', fill: '#ffffff', slot: 1 }];
  // Une casquette publiée après elle se range après elle.
  const suivante = await post('/api/admin/variantes', { nom: 'Chapka', type: 3, base: 38, paths: trace }, Object.assign({}, ADMIN, { 'Content-Type': 'application/octet-stream' }));
  assert.equal(suivante.index, 41);
  const put = await (await fetch(BASE + '/api/admin/variantes/feuille-gaspard', { method: 'PUT',
    headers: Object.assign({}, ADMIN, { 'Content-Type': 'application/octet-stream' }), body: JSON.stringify({ paths: trace }) })).json();
  assert.equal(put.ok, true, JSON.stringify(put));
  await sql(`UPDATE shop_packs SET suffix9 = $1, name = 'Feuille de Noël' WHERE id = 630200`, ['3' + paire(40) + '070k0t']);
  await wait(200);
  await arreter();
  await demarrer();
  let feuille = await laFeuilleDuSite();
  assert.deepEqual([feuille.index, feuille.paths.length], [40, 1], 'le redémarrage ne repose pas le dessin du code');
  const [article] = await sql('SELECT suffix9, name FROM shop_packs WHERE id = 630200');
  assert.deepEqual([article.suffix9, article.name], ['3' + paire(40) + '070k0t', 'Feuille de Noël'], 'ni l’article, ni son nom');
  // Le jour où le dessin du CODE change, lui repasse.
  await arreter();
  await sql(`UPDATE app_state SET value = 'ancien-dessin' WHERE key = 'variante_feuille_empreinte'`);
  await demarrer();
  feuille = await laFeuilleDuSite();
  assert.ok(feuille.paths.length > 100 && feuille.index === 40, 'le nouveau dessin, à la même place');
  // Retirée : elle le reste, et le cadeau ne part plus.
  await fetch(BASE + '/api/admin/variantes/feuille-gaspard', { method: 'DELETE', headers: ADMIN });
  await wait(200);
  await arreter();
  await serieA('galet', 199);
  await demarrer();
  feuille = await laFeuilleDuSite();
  assert.deepEqual([feuille.retire, feuille.paths.length], [true, 0]);
  await connecter('galet');
  assert.deepEqual((await cadeaux('galet')).map((c) => c.shop_id), [630100], 'une feuille vide ne s’offre pas');
});
