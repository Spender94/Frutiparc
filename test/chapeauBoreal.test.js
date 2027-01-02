'use strict';
/*
 * LE COW-BORÉAL — LE CHAPEAU DE COWBOY AU DÉGRADÉ ANIMÉ DE LA CASQUETTE
 *
 * « Essayons plutôt de mixer des accessoires. Par exemple : utiliser le motif
 * animé/dégradé de la casquette sur le chapeau de cowboy. » Puis : « Le rendu me
 * va, mettons le en boutique au prix normal. »
 *
 * Ce que ce test tient :
 *   · le DESSIN (chapeauBoreal.js) : les pièces de famille0.swf, toujours le
 *     même, dans les bornes du catalogue, à trois couleurs ;
 *   · ce qui TOURNE (`tourne`, bouille-variante.js) : deux halos en sens
 *     opposés, sans fin, et l'arrière du bord du même pas que l'avant, humeurs
 *     et émotes comprises — sinon le raccord se verrait ;
 *   · sa PLACE au catalogue, et ses articles qui la suivent ;
 *   · la BOUTIQUE : six teintes, soixante kikooz, une seule fois chacune.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..');
const Boreal = require(path.join(ROOT, 'chapeauBoreal.js'));
const Swf = require(path.join(ROOT, 'public/js/bouille-swf.js'));
require(path.join(ROOT, 'public/js/bouille-avm.js'));
const Moteur = require(path.join(ROOT, 'public/js/bouille-moteur.js'));
const Variante = require(path.join(ROOT, 'public/js/bouille-variante.js'));

const PORT = 3699;
const BASE = `http://127.0.0.1:${PORT}`;
const DB = process.env.TEST_DATABASE_URL_BOREAL || 'postgres://postgres@127.0.0.1:5433/frutiparc_boreal';
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-boreal-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const paire = (n) => Moteur.encode62(n, 2);

function famille0() {
  const brut = fs.readFileSync(path.join(ROOT, 'public/fbouille/famille0.swf'));
  return Swf.decompresser(brut.buffer.slice(brut.byteOffset, brut.byteOffset + brut.byteLength)).then(Swf.lire);
}
const etatAvec = (v, place, h, couleurs) => [0, 3, 0, h, 0, 2, 7, v.type, place].map(paire).join('') + couleurs;
/** Les clips qui tournent, avec leur nom et leur angle : devant la tête et derrière. */
function halosDe(mo) {
  const out = { ca: {}, cb: {} };
  const marcher = (clip, cote) => {
    for (const e of clip.enfants.values()) {
      if (!e.objet) continue;
      const c = e.nom === 'ca' || e.nom === 'cb' ? e.nom : cote;
      if (c && e.objet.def.n === 3 && /^col[23]$/.test(e.nom || '') && e.objet.def.varTeinte) out[c][e.nom] = e.objet;
      marcher(e.objet, c);
    }
  };
  marcher(mo.racine.face, null);
  return out;
}

// ── Le dessin ──────────────────────────────────────────────────────────────

test('les pièces gardées sont celles de famille0.swf', async () => {
  const { extraire, SORTIE } = require(path.join(ROOT, 'scripts/extraire-chapeau-boreal.js'));
  assert.deepEqual(JSON.parse(fs.readFileSync(SORTIE, 'utf8')), await extraire());
});

test('toujours le même, dans les bornes du catalogue, à trois couleurs', () => {
  const v = Boreal.varianteBoreale();
  assert.deepEqual(Boreal.varianteBoreale(), v);
  assert.deepEqual([v.famille, v.type, v.anim], [0, 4, undefined]);
  assert.ok(v.paths.length <= 500, v.paths.length + ' tracés');
  for (const p of v.paths) {
    assert.match(p.d, /^M/);
    assert.ok(p.d.length <= 20000, 'un tracé de ' + p.d.length);
    assert.doesNotMatch(p.d, /NaN|undefined/);
  }
  assert.deepEqual([...new Set(v.paths.map((p) => p.slot || 0))].sort(), [0, 1, 2, 3]);
  // Un masque par côté, chacun avec ses deux halos : les deux lumières se
  // croisent, et le motif passe derrière la tête comme devant.
  for (const [masque, avant] of [['boreal-dos', false], ['boreal-face', undefined]]) {
    const ici = v.paths.filter((p) => p.decoupe === masque);
    assert.ok(ici.every((p) => p.avant === avant));
    assert.ok(ici[0].estDecoupe, 'le masque d’abord');
    const halos = ici.filter((p) => p.tourne);
    assert.deepEqual(halos.map((p) => [p.slot, Math.sign(p.tourne.vite), p.tourne.hasard]), [[3, 1, undefined], [2, -1, undefined]]);
    assert.ok(halos.every((p) => p.degrade && p.degrade.radial));
  }
  // Le trait en dernier : il reste net par-dessus les halos.
  assert.equal(v.paths[v.paths.length - 1].fill, 'rgb(136,136,136)');
});

test('les halos tournent sans fin, l’arrière du même pas que l’avant, sur toutes les têtes', async () => {
  const defs = await famille0(), v = Boreal.varianteBoreale();
  assert.equal(Variante.repere(defs, v.type, 8).variantes, Boreal.BASE_COWBOYS, 'le compte des chapeaux d’origine');
  const place = Variante.injecter(defs, Object.assign({ index: Boreal.BASE_COWBOYS }, v)).variante;
  assert.equal(place, Boreal.BASE_COWBOYS);
  for (const h of [4, 14, 25, 42, 58, 66]) {
    const mo = new Moteur.Moteur(defs, { alea: Math.random });
    mo.creerVisage();
    mo.definir(etatAvec(v, place, h, '0s0O0B'));
    assert.ok(mo.enMouvement(), 'la bouille vit : le chapeau bouge tout seul');
    const pas = [];
    for (let i = 0; i < 300; i++) {
      // Une humeur, une émote : la tête se remonte, le raccord doit tenir.
      if (i === 60) mo.humeur(2);
      if (i >= 100 && i % 50 === 0) mo.jouerAnim(1 + (i - 100) / 50 + h % 5);
      const { ca, cb } = halosDe(mo);
      for (const nom of ['col2', 'col3']) {
        assert.ok(ca[nom] && cb[nom], `coiffure ${h}, tic ${i} : ${nom} des deux côtés`);
        assert.ok(Math.abs(Math.sin((ca[nom].drot - cb[nom].drot) * Math.PI / 360)) < 1e-9, `coiffure ${h}, tic ${i} : ${nom} décalé`);
      }
      if (i < 50) pas.push([ca.col2.drot, ca.col3.drot]);
      mo.avancer();
    }
    const tour = (k) => { let t = 0; for (let i = 1; i < pas.length; i++) { const e = pas[i][k] - pas[i - 1][k]; t += ((e + 540) % 360) - 180; } return t / (pas.length - 1); };
    assert.ok(tour(0) < -1, 'le premier halo, à rebours : ' + tour(0));
    assert.ok(tour(1) > 1, 'le second, dans l’autre sens : ' + tour(1));
  }
  // Et il se teint : trois couleurs, trois niveaux.
  const mo = new Moteur.Moteur(defs, { alea: () => 0.5 });
  mo.creerVisage();
  mo.definir(etatAvec(v, place, 20, '0s0O0B'));
  const { ca } = halosDe(mo);
  assert.deepEqual([ca.col2.teinte, ca.col3.teinte], [Moteur.PALETTE[Moteur.decode62('0O')], Moteur.PALETTE[Moteur.decode62('0B')]]);
});

test('qui ignore « tourne » dessine quand même chaque halo à sa place', async () => {
  const v = Boreal.varianteBoreale();
  const pose = async (paths) => {
    const defs = await famille0();
    const place = Variante.injecter(defs, Object.assign({}, v, { paths, index: 14 })).variante;
    return Variante.exporter(defs, 4, place, 8).filter((p) => p.degrade).map((p) => p.m.map((x) => Math.round(x * 50) / 50));
  };
  const avec = await pose(v.paths);
  assert.equal(avec.length, 4);
  assert.deepEqual(avec, await pose(v.paths.map(({ tourne, ...p }) => p)));
});

// L'import (bouille-custom.js) a besoin d'un navigateur : on tient ici que le nom
// écrit par l'export est celui que l'import relit, décodage d'Illustrator compris.
test('le gabarit SVG nomme ce qui tourne, et ses masques ne se confondent pas', async () => {
  const defs = await famille0(), v = Boreal.varianteBoreale();
  const svg = Variante.exporterSVG(defs, { type: 4, variante: 14, coiffure: 8, source: v });
  for (const nom of ['tourne-49-40-horaire3', 'tourne-49-40-antihoraire4']) assert.ok(svg.includes(`id="${nom}"`) && svg.includes(`id="${nom}-n2"`), nom);
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'un identifiant ne sert qu’une fois');
  assert.ok(ids.includes('boreal-dos') && ids.includes('boreal-face'));
  const IMPORT = fs.readFileSync(path.join(ROOT, 'public/js/bouille-custom.js'), 'utf8');
  const lire = new RegExp(/var m = \/(\^\\s\*tourne.*?)\/i\.exec/.exec(IMPORT)[1], 'i');
  const decoder = (id) => id.replace(/_x([0-9a-f]{2,4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const lus = ids.filter((i) => /^tourne/.test(i)).map((i) => lire.exec(decoder(i)));
  assert.deepEqual(lus.map((m) => m && [+m[1], +m[2], (m[3] ? -1 : 1) * +m[4]]), [[49, 40, 3], [49, 40, -4], [49, 40, 3], [49, 40, -4]]);
  assert.deepEqual(lire.exec(decoder('tourne_x2D_49_x2D_40_x2D_horaire3')).slice(1, 5), ['49', '40', undefined, '3'], 'passé par Illustrator');
});

// ── La boutique, avec un vrai serveur et une vraie base ────────────────────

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
async function demarrer() {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: DB, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: 'cle-boreal', XMLSOCKET_PORT: '5873', FRUTISCORE_PORT: '5874', FRUTI_DATA_DIR: DONNEES,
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
before(async () => { dispo = await baseNeuve(); if (dispo) await demarrer(); });
after(async () => {
  await arreter();
  try { fs.rmSync(DONNEES, { recursive: true, force: true }); } catch { /* déjà parti */ }
});
const post = (url, body) => fetch(BASE + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
async function session(pseudo) {
  for (let i = 0; i < 20; i++) {
    const r = await post('/api/auth/login', { username: pseudo, password: 'secret123' }).catch(() => ({}));
    if (r.sid) return r.sid;
    await wait(250);
  }
  throw new Error('pas de session pour ' + pseudo);
}
const catalogue = async () => (await (await fetch(BASE + '/api/light/variantes')).json()).liste;
const IDS = Boreal.TEINTES.map((t, i) => 630300 + i);

test('six teintes au rayon des accessoires, à soixante kikooz, dans les deux langues', async (t) => {
  if (!dispo) return t.skip('Postgres indisponible sur 5433');
  await post('/api/auth/register', { username: 'sable', password: 'secret123' });
  await wait(600);
  const sid = await session('sable');
  const rayon = async (suite) => (await (await fetch(`${BASE}/api/light/shop?sid=${sid}${suite || ''}`)).json())
    .categories.find((c) => c.cle === 'Accessoires').items.filter((a) => IDS.includes(a.id));
  const fr = await rayon();
  assert.deepEqual(fr.map((a) => [a.id, a.name, a.price, a.suffix9, a.owned]),
    Boreal.TEINTES.map((x, i) => [630300 + i, 'Cow-boréal — ' + x.nom, 60, '40e' + x.couleurs, false]));
  assert.equal(fr[0].comment, Boreal.TEINTES[0].texte);
  assert.equal(fr[0].description, Boreal.HISTOIRE);
  const langue = (l) => fetch(`${BASE}/api/light/langue`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sid, lang: l }) });
  await langue('en');
  const en = await rayon();
  await langue('fr');
  assert.equal(en[0].name, 'Cow-borealis — Aurora');
  assert.match(en[0].comment, /^Purple night/);
  assert.match(en[0].description, /cap of a thousand glows/);
});

test('il s’achète, il se porte, et il garde sa place après les chapeaux déjà publiés', async (t) => {
  if (!dispo) return t.skip('Postgres indisponible sur 5433');
  await arreter();
  // Un parc où un graphiste a déjà publié un chapeau de cowboy.
  await sql(`DELETE FROM bouille_variantes`);
  await sql(`DELETE FROM app_state WHERE key = 'variante_boreal_empreinte'`);
  await sql(`INSERT INTO bouille_variantes (id, nom, famille, type, idx, coiffure, paths, rang)
    VALUES ('v1', 'Stetson', 0, 4, 14, 8, $1, 0)`, [JSON.stringify([{ d: 'M40 10L50 10L50 20Z', fill: '#ff0000' }])]);
  await sql(`UPDATE users SET kikooz = 100 WHERE username = 'sable'`);
  // L'admin a changé un prix : il reste.
  await sql(`UPDATE shop_packs SET price = 75 WHERE id = 630305`);
  await demarrer();
  const boreal = (await catalogue()).find((v) => v.nom === 'Cow-boréal');
  assert.equal(boreal.index, 15, 'à la suite, sans prendre la place de personne');
  assert.equal(boreal.paths.length, Boreal.varianteBoreale().paths.length);
  assert.deepEqual(boreal.paths.filter((p) => p.tourne).map((p) => p.tourne), Boreal.varianteBoreale().paths.filter((p) => p.tourne).map((p) => p.tourne));
  assert.deepEqual(await sql('SELECT id, suffix9, price FROM shop_packs WHERE id BETWEEN 630300 AND 630399 ORDER BY id'),
    Boreal.TEINTES.map((x, i) => ({ id: IDS[i], suffix9: '40f' + x.couleurs, price: i === 5 ? 75 : 60 })), 'les articles le suivent, chacun sa couleur');

  const sid = await session('sable');
  const achat = await post('/api/light/shop/buy', { sid, id: IDS[0] });
  assert.equal(achat.ok, true, JSON.stringify(achat));
  assert.equal(Number(achat.kikooz), 40, JSON.stringify(achat));
  assert.equal((await post('/api/light/shop/buy', { sid, id: IDS[0] })).ok, false, 'pas deux fois le même');
  assert.equal((await post('/api/light/shop/buy', { sid, id: IDS[1] })).ok, false, 'et plus assez pour le suivant');
  await wait(400);
  const [a] = await sql(`SELECT a.value FROM user_accessories a JOIN users u ON u.id = a.user_id WHERE u.username = 'sable' AND a.shop_id = $1`, [IDS[0]]);
  assert.equal(a.value.substring(15), '40f0s0O0B');

  await arreter();
  await demarrer();
  assert.equal((await catalogue()).find((v) => v.nom === 'Cow-boréal').index, 15, 'et la même au redémarrage suivant');
});
