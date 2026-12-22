/*
 * Modifier un fond d'écran depuis l'admin : une image et une couleur de bureau
 * par mode (clair, sombre), le prix, la vente, et un auteur qui touche sa part
 * comme pour un accessoire. Vrai serveur, sans base (tout vit en mémoire).
 */
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3791, BASE = `http://127.0.0.1:${PORT}`, CLE = 'cle-fonds';
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-fonds-'));
const RUN = Date.now().toString(36).slice(-5);
const hdr = { 'Content-Type': 'application/json', 'x-admin-key': CLE };
const IMAGE = fs.readFileSync(path.join(ROOT, 'public/wal/ch.jpg'));
let proc = null;

before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, { PORT: String(PORT), DATABASE_URL: '', ADMIN_KEY: CLE, REGISTER_MAX: '100',
      REGISTER_DAILY_MAX: '100', XMLSOCKET_PORT: '5931', FRUTISCORE_PORT: '5932', FRUTI_DATA_DIR: DONNEES }),
  });
  for (let i = 0; i < 160; i++) {
    try { if ((await fetch(BASE + '/do/prefdef')).ok) return; } catch { /* pas prêt */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('serveur indisponible');
});
after(() => { if (proc) proc.kill('SIGKILL'); fs.rmSync(DONNEES, { recursive: true, force: true }); });

const json = async (chemin, o) => { const r = await fetch(BASE + chemin, o); return { statut: r.status, ...(await r.json()) }; };
const modifier = (id, b) => json('/api/admin/wallpapers/' + id, { method: 'PATCH', headers: hdr, body: JSON.stringify(b) });
const image = (id, v, corps = IMAGE) => json(`/api/admin/wallpapers/${id}/image/${v}`,
  { method: 'POST', headers: { 'x-admin-key': CLE, 'Content-Type': 'image/jpeg' }, body: corps });
const fiche = async (id) => (await json('/api/admin/wallpapers', { headers: hdr })).wallpapers.find((w) => w.id === id);
async function joueur(nom) {
  const o = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: nom + RUN, password: 'secret123' }) };
  await fetch(BASE + '/api/auth/register', o);
  return (await json('/api/auth/login', o)).sid;
}
const inventaire = (sid) => json('/api/light/inventaire?sid=' + sid);
const acheter = (sid, id) => json('/api/light/shop/buy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sid, id }) });
const kikooz = async (sid) => (await acheter(sid, 999999999)).kikooz;

test('un fond déjà posé suit les images et couleurs réglées, puis revient à l’origine', async () => {
  const sid = await joueur('fan');
  assert.ok((await acheter(sid, 208)).ok);
  await json('/api/light/fond', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sid, id: 'wp_utopiz' }) });
  const avant = (await inventaire(sid)).fond;
  assert.equal(avant.url, '/wal/ut.jpg');
  assert.equal(avant.colorNuit, undefined);

  assert.equal((await modifier('utopiz', { name: 'Utopiz neuf', color: '#101010', colorNuit: '#abcdef' })).statut, 200);
  for (const v of ['jour', 'jour-mobile', 'nuit', 'nuit-mobile']) assert.equal((await image('utopiz', v)).statut, 200, v);

  const { fond, fonds, decorNuit } = await inventaire(sid);
  assert.match(fond.url, /^\/fond-image\/utopiz--jour--/);
  assert.equal(fond.cle, '/wal/ut.jpg', 'l’adresse d’origine reste connue pour les conversations privées');
  assert.match(fond.urlMobile, /--jour-mobile--/);
  assert.match(fond.urlNuit, /--nuit--/);
  assert.match(fond.urlNuitMobile, /--nuit-mobile--/);
  assert.equal(fond.color, '101010;FFFFFF', 'et le texte des icônes passe en blanc');
  assert.equal(fond.colorNuit, 'ABCDEF');
  assert.equal(fonds[0].url, fond.url, 'la vignette de l’inventaire est la même : le fond reste coché');
  assert.equal(decorNuit.url, '/fb/boutique/background_utopiz_dark.jpg', 'le ciel du parc ne bouge pas');
  const servie = await fetch(BASE + fond.url);
  assert.equal(servie.headers.get('content-type'), 'image/jpeg');
  assert.ok(Buffer.from(await servie.arrayBuffer()).equals(IMAGE));
  const recu = await json(`/api/light/fond/cadrages?sid=${sid}&url=wal/ut.jpg`);
  assert.equal(recu.url, fond.url, 'l’autre joueur, en privé, voit la nouvelle image');

  for (const v of ['jour', 'jour-mobile', 'nuit', 'nuit-mobile']) {
    await fetch(`${BASE}/api/admin/wallpapers/utopiz/image/${v}`, { method: 'DELETE', headers: hdr });
  }
  await modifier('utopiz', { colorNuit: null });
  const apres = (await inventaire(sid)).fond;
  assert.equal(apres.url, avant.url);
  assert.equal(apres.urlMobile, avant.urlMobile, 'renommer le fond ne perd pas ses dessins du dépôt');
  assert.equal(apres.urlNuit, avant.urlNuit);
  assert.equal(apres.colorNuit, undefined);
});

test('l’auteur d’un fond touche dix pour cent de chaque vente', async () => {
  const artiste = await joueur('artiste'), client = await joueur('client');
  const r = await modifier('chorale', { price: 50, auteur: 'artiste' + RUN });
  assert.equal(r.auteurInconnu, false);
  const avant = await kikooz(artiste);
  const boutique = await json('/api/light/shop?sid=' + client);
  const article = JSON.stringify(boutique).match(/\{"id":202,[^}]*\}/)[0];
  assert.match(article, /"category":"Fonds d'écran"/);
  assert.match(article, new RegExp('"auteur":"artiste' + RUN));
  assert.ok((await acheter(client, 202)).ok);
  assert.equal(await kikooz(artiste), avant + 5);
  assert.equal((await modifier('chorale', { auteur: 'personne' + RUN })).auteurInconnu, true, 'un pseudo inconnu est signalé');
  await modifier('chorale', { auteur: '' });
  assert.equal((await fiche('chorale')).auteur, '');
});

test('la vente se coupe et se remet, sans toucher au reste', async () => {
  await modifier('moutarde', { enVente: false });
  assert.equal((await fiche('moutarde')).disabled, true);
  await modifier('moutarde', { enVente: true });
  const f = await fiche('moutarde');
  assert.equal(f.disabled, false);
  assert.equal(f.name, 'Chevalier moutarde');
});

test('la boutique montre chaque version qui existe, et elles seules', async () => {
  const sid = await joueur('curieux');
  const article = async (id) => (await json('/api/light/shop?sid=' + sid)).categories.flatMap((c) => c.items).find((a) => a.id === id);
  const vues = (a) => a.apercusFond.map((v) => v.mode + (v.mobile ? ' mobile' : ''));
  assert.deepEqual(vues(await article(205)), ['clair', 'sombre', 'clair mobile'], 'Mini-Pixiz : pas de nuit verticale');
  let a = await article(202);
  assert.deepEqual(vues(a), ['clair'], 'la Chorale n’a que son dessin');
  assert.equal(a.apercu, '/wal/fp.jpg');
  for (const v of ['nuit', 'jour-mobile', 'nuit-mobile']) await image('chorale', v);
  await modifier('chorale', { colorNuit: '#223344' });
  a = await article(202);
  assert.deepEqual(vues(a), ['clair', 'sombre', 'clair mobile', 'sombre mobile']);
  assert.equal(a.apercusFond[1].couleur, '#223344');
  assert.equal(a.apercus.length, 4);
  for (const u of a.apercus) assert.equal((await fetch(BASE + u)).status, 200, u);
});

test('les demandes bancales sont refusées', async () => {
  assert.equal((await modifier('moutarde', { color: 'rouge' })).statut, 400);
  assert.equal((await modifier('moutarde', { name: ' ' })).statut, 400);
  assert.equal((await modifier('moutarde', { price: -3 })).statut, 400);
  assert.equal((await modifier('constructor', { price: 3 })).statut, 404);
  assert.equal((await image('moutarde', 'soir')).statut, 404);
  assert.equal((await image('moutarde', 'nuit', Buffer.alloc(200, 65))).statut, 415);
  const sansCle = await fetch(BASE + '/api/admin/wallpapers/moutarde', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(sansCle.status, 403);
});
