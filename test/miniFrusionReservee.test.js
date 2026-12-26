'use strict';
/*
 * LA MINI-FRUSION EST SERVIE D'OFFICE À DEUX COMPTES : Kasparov et Lama1 (Kobbs et Sykka en sont sortis le 26 décembre 2026).
 *
 * Le serveur seul en donne la clé (`miniFrusion` dans /api/light/bureau/objets),
 * et la page ne monte ni l'icône « Mes cartouches » ni la console sans elle.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'bureau-frutiz.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const PORT = 3991;
const BASE = `http://127.0.0.1:${PORT}`;
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-mini-'));

let proc = null;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', ESSAI_LOCAL: '1', ADMIN_KEY: 'cle-mini',
      XMLSOCKET_PORT: '5991', FRUTISCORE_PORT: '5992', FRUTI_DATA_DIR: DONNEES,
    }),
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(BASE + '/light')).ok) return; } catch { /* pas prêt */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('serveur indisponible');
});
after(() => {
  if (proc) proc.kill('SIGKILL');
  try { fs.rmSync(DONNEES, { recursive: true, force: true }); } catch { /* déjà parti */ }
});

// Une adresse par requête : les inscriptions sont limitées à cinq par adresse.
let hote = 0;
const poster = (route, corps) => fetch(BASE + route, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.' + (++hote) }, body: JSON.stringify(corps),
});
// Plus personne n'a la console d'office : dans ces essais, Kasparov et Lama1 sont deux joueurs qui
// ONT la console et toutes les cartouches (données par l'admin, comme un achat ou un cadeau).
const EQUIPES = new Set();
async function equiper(username) {
  if (!/^(kasparov|lama1)$/i.test(username) || EQUIPES.has(username)) return;
  EQUIPES.add(username);
  for (const feature of ['miniFrusion', 'cartoucheCorridor', 'cartoucheZibal', 'cartouchePoulpi', 'cartoucheCostomate']) {
    const r = await fetch(BASE + '/api/admin/users/' + username.toLowerCase() + '/game-feature', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': 'cle-mini' }, body: JSON.stringify({ feature, owned: true }),
    });
    assert.equal(r.status, 200, feature + ' donnée à ' + username);
  }
}
async function connecter(username, nu) {
  const compte = { username, password: 'essai-local-1' };
  await poster('/api/auth/register', compte);
  const { sid } = await (await poster('/api/auth/login', compte)).json();
  assert.ok(sid, username + ' est connecté');
  if (!nu) await equiper(username);
  return sid;
}
const lire = async (sid) => (await fetch(BASE + '/api/light/bureau/objets?sid=' + encodeURIComponent(sid))).json();
const poserCartouche = (sid) => poster('/api/light/bureau/objets',
  { sid, action: 'make', type: 'cartouche', uid: 'cart_corridor', pos: { x: 10, y: 10 } });

test('Kasparov et Lama1 non plus : sans achat ni cadeau, ni console ni cartouche', async () => {
  for (const nom of ['Kasparov', 'Lama1']) {
    const sid = await connecter(nom, true);            // tels quels, avant qu'on leur donne quoi que ce soit
    const d = await lire(sid);
    assert.doesNotMatch(JSON.stringify(d), /frusion|cartouche/i, nom);
    assert.equal((await poserCartouche(sid)).status, 404, nom);
    assert.equal((await fetch(BASE + '/zibal/?sid=' + sid)).status, 404, nom);
  }
});

test('plus aucune liste : personne n’a la console d’office', () => {
  assert.doesNotMatch(SRV, /MINI_FRUSION_POUR|essaieMiniFrusion/);
  assert.match(SRV, /const voitMiniFrusion = \(username\) => \{\s+const u = String\(username \|\| ''\)\.toLowerCase\(\);\s+return userOwnsGameFeature\(users\[u\], 'miniFrusion'\);/);
});

test('les quatre comptes l’ont, et posent leurs cartouches', async () => {
  for (const nom of ['Kasparov', 'Lama1']) {
    const sid = await connecter(nom);
    assert.equal((await lire(sid)).miniFrusion, true, nom);
    assert.equal((await poserCartouche(sid)).status, 200, nom);
    assert.ok((await lire(sid)).objets.some((o) => o.uid === 'cart_corridor'), nom);
  }
});

test('personne d’autre : ni un joueur, ni un pseudo voisin, ni un visiteur', async () => {
  for (const nom of ['joueur', 'Sykka', 'Kobbs', 'Kasparov2', '_Lama1', 'Kasparov_', 'Lama', 'Lama12']) {
    const sid = await connecter(nom);
    const d = await lire(sid);
    assert.equal(d.ok, true, nom);
    assert.doesNotMatch(JSON.stringify(d), /frusion|cartouche/i, nom);
    assert.equal((await poserCartouche(sid)).status, 404, nom);
    assert.doesNotMatch(JSON.stringify(await lire(sid)), /cart_/, nom);
  }
  for (const sid of ['', 'invente']) {
    assert.doesNotMatch(JSON.stringify(await lire(sid)), /frusion/i);
    assert.equal((await poserCartouche(sid)).status, 401);
  }
});

// MINI-CORRIDOR 2 se joue par la cartouche : sa page ET ses fichiers suivent la
// même clé. Pour tout autre, l'adresse n'existe pas.
const FICHIERS_C2 = ['', 'src/style.css', 'src/font.js', 'src/bg.js', 'src/ship.js', 'src/home.js', 'src/sfx.js', 'src/menu.js', 'src/core.js', 'src/game.js'];
const c2 = (f, sid) => fetch(BASE + '/corridor2/' + f + (sid === null ? '' : '?sid=' + encodeURIComponent(sid)));

test('Mini-Corridor 2 : la page et le jeu, pour les quatre comptes seulement', async () => {
  for (const nom of ['Kasparov', 'Lama1']) {
    const sid = await connecter(nom);
    for (const f of FICHIERS_C2) {
      const r = await c2(f, sid);
      assert.equal(r.status, 200, nom + ' ' + f);
      assert.match(r.headers.get('cache-control'), /private/, f);
      const octets = Buffer.from(await r.arrayBuffer());
      const source = path.join(ROOT, 'sources/minicorridor2', f || 'page-parc.html');
      assert.ok(octets.equals(fs.readFileSync(source)), f + ' est servi tel quel');
    }
  }
  const sids = [null, '', 'invente'];
  for (const nom of ['joueur', 'Kasparov2', 'Lama12']) sids.push(await connecter(nom));
  for (const sid of sids) for (const f of FICHIERS_C2) assert.equal((await c2(f, sid)).status, 404, sid + ' ' + f);
});

test('Mini-Corridor 2 : rien d’autre du dossier ne sort, et rien n’est sous public/', async () => {
  const sid = await connecter('Lama1');
  for (const f of ['README.md', 'index.html', 'page-parc.html', 'tools/verify.js', 'src/', 'src/../NOTES.md', 'src/%2e%2e/README.md', 'src/..%2Ftools%2Fverify.js']) {
    assert.equal((await c2(f, sid)).status, 404, f);
  }
  assert.equal((await fetch(BASE + '/corridor2?sid=' + sid, { redirect: 'manual' })).status === 200, false);
  assert.ok(!fs.existsSync(path.join(ROOT, 'public/corridor2')));
  // La page reporte le sid sur chaque fichier du jeu, dans l'ordre de l'auteur.
  const page = fs.readFileSync(path.join(ROOT, 'sources/minicorridor2/page-parc.html'), 'utf8');
  const auteur = fs.readFileSync(path.join(ROOT, 'sources/minicorridor2/index.html'), 'utf8');
  const ordre = [...auteur.matchAll(/<script src="src\/([\w.]+)"/g)].map((m) => m[1]);
  assert.deepEqual(JSON.parse(/var fichiers = (\[[^\]]*\]);/.exec(page)[1].replace(/'/g, '"')), ordre);
  assert.match(page, /s\.src = 'src\/' \+ fichiers\[i\] \+ q;/);
});

test('la cartouche Mini-Corridor lance Mini-Corridor 2 ; le jeu n’a plus de disque', () => {
  const LIGHT = fs.readFileSync(path.join(ROOT, 'public', 'light.html'), 'utf8');
  assert.match(JS, /\{ jeu: 'corridor', onglet: 'corridor2', nom: 'Mini-Corridor', teinte: '#FFFFFF' \},/);
  assert.match(JS, /var tab = k\.onglet \|\| k\.jeu;[\s\S]{0,260}window\.activateTab\(tab\);\s+mettreJeuEnOnglet\(tab\);/);
  assert.match(JS, /corridor2:\s+\{ panneau: '#corridor2-panel'/);
  assert.match(LIGHT, /corridor2: "#corridor2-frame"/);
  assert.match(LIGHT, /corridor2: "\/corridor2\/"/);
  assert.match(LIGHT, /\$\("#corridor2-panel"\)\.classList\.toggle\("active", tab === "corridor2"\);/);
  // Sans disque, c'est par sa cartouche que le bureau reconnaît le jeu : fermer
  // sa fenêtre l'arrête (`JeuxPortes.decharger`), et son onglet a « Déporter ».
  assert.match(JS, /var t = CARTOUCHES\[i\]\.onglet \|\| CARTOUCHES\[i\]\.jeu, r = RUBRIQUES\[t\];\s+if \(r && r\.panneau === '#' \+ idPanneau\) return t;/);
  // Aucun disque, aucune entrée de menu : `corridor2` n'est nommé nulle part ailleurs.
  const disques = LIGHT.slice(LIGHT.indexOf('var DISCS = ['), LIGHT.indexOf('];', LIGHT.indexOf('var DISCS = [')));
  assert.ok(disques.length > 200 && !/corridor2/.test(disques));
  assert.doesNotMatch(disques, /tab: "(corridor|zibal)"/, 'ni Mini-Corridor ni Zibal n’ont de disque');
  assert.doesNotMatch(JS.slice(JS.indexOf('var JEUX_LIGHT'), JS.indexOf('var JEUX_LIGHT') + 1500), /corridor2/);
  const catalogue = SRV.slice(SRV.indexOf('const GAME_DISCS = {'), SRV.indexOf('utopizlight: {') + 600);
  assert.ok(catalogue.length > 2000);
  assert.doesNotMatch(catalogue, /corridor2|corridorlight: \{|ziballight: \{/);
});

// LE PACK MINI FRUSION, en boutique : pour les mêmes comptes, et eux seuls.
const PACK = 640001;
const boutique = async (sid) => (await fetch(BASE + '/api/light/shop?sid=' + encodeURIComponent(sid))).json();
const acheter = async (sid) => (await poster('/api/light/shop/buy', { sid, id: PACK })).json();
const options = async (sid) => (await (await fetch(BASE + '/api/features?sid=' + encodeURIComponent(sid))).json()).features;

test('la Mini-Frusion en boutique : en rayon, 100 kikooz, et l’achat la pose', async () => {
  let achats = 0;
  for (const nom of ['acheteur1', 'acheteur2']) {
    const sid = await connecter(nom);
    const packs = (await boutique(sid)).categories.find((c) => c.cle === 'Cartouches');
    const a = packs && packs.items.find((x) => x.id === PACK);
    assert.ok(a, nom + ' le voit');
    assert.equal(a.name, 'Mini-Frusion');
    assert.equal(a.price, 100);
    assert.equal(a.owned, false);
    assert.match(a.picto, /^\/fb\/boutique\/pack_minifrusion\.png\?v=\d+$/);
    assert.equal((await options(sid)).miniFrusion, false, 'pas encore acheté');
    // L'achat leur est ouvert : il passe s'ils ont de quoi, et n'est refusé que pour le prix.
    const avant = (await boutique(sid)).kikooz, r = await acheter(sid);
    if (avant < 100) { assert.equal(r.code, 3, nom); continue; }
    assert.equal(r.ok, true, nom);
    assert.equal(r.kikooz, avant - 100, nom);
    assert.equal((await options(sid)).miniFrusion, true, 'possession notée');
    const apres = (await boutique(sid)).categories.find((c) => c.cle === 'Cartouches').items.find((x) => x.id === PACK);
    assert.equal(apres.owned, true, nom);
    assert.equal((await acheter(sid)).code, 2, 'pas deux fois');
    achats++;
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/boutique/pack_minifrusion.png')));
});

test('la Mini-Frusion en boutique : en vente pour TOUS — plus de réserve aux quatre comptes', async () => {
  // (26 décembre 2026 : fin de l'essai. Tout joueur voit le rayon, et achète la console.)
  for (const nom of ['joueur', 'Kasparov2', 'Lama12']) {
    const sid = await connecter(nom);
    const rayon = (await boutique(sid)).categories.find((c) => c.cle === 'Cartouches');
    assert.ok(rayon, nom + ' voit le rayon');
    assert.deepEqual(rayon.items.map((x) => x.id), [PACK, 640002, 640103, 640104, 640005], nom);
    assert.equal((await options(sid)).miniFrusion, false, nom + ' : pas encore à lui');
    // Sans la console, pas de bureau de console ni de cartouche jouable.
    assert.equal((await (await fetch(BASE + '/api/light/bureau/objets?sid=' + sid)).json()).miniFrusion, undefined, nom);
    assert.equal((await fetch(BASE + '/corridor2/?sid=' + sid)).status, 404, nom);
  }
  // UNE CARTOUCHE NE SE VEND QU'À QUI A LA CONSOLE : la Mini-Frusion d'abord.
  const sid = await connecter('joueur');
  const avant = (await boutique(sid)).kikooz;
  let r = await (await poster('/api/light/shop/buy', { sid, id: 640103 })).json();
  assert.deepEqual([r.ok, r.code], [false, 4], 'cartouche refusée sans la console');
  assert.match(r.error, /Mini-Frusion/);
  assert.equal((await boutique(sid)).kikooz, avant, 'rien n’est débité');
  assert.ok(avant >= 150, 'de quoi acheter la console et une cartouche : ' + avant);
  {
    r = await acheter(sid);
    assert.equal(r.ok, true, 'la console s’achète');
    const bureau = await (await fetch(BASE + '/api/light/bureau/objets?sid=' + sid)).json();
    assert.equal(bureau.miniFrusion, true, 'la console est sur son bureau');
    assert.deepEqual(bureau.cartouches, [], 'sans cartouche encore');
    assert.equal((await fetch(BASE + '/zibal/?sid=' + sid)).status, 404, 'Zibal : pas sans sa cartouche');
    r = await (await poster('/api/light/shop/buy', { sid, id: 640103 })).json();
    assert.equal(r.ok, true, 'puis la cartouche Zibal');
    assert.deepEqual((await (await fetch(BASE + '/api/light/bureau/objets?sid=' + sid)).json()).cartouches, ['cart_zibal']);
    assert.equal((await fetch(BASE + '/zibal/?sid=' + sid)).status, 200, 'Zibal s’ouvre');
    assert.equal((await fetch(BASE + '/corridor2/?sid=' + sid)).status, 404, 'pas Mini-Corridor : il ne l’a pas achetée');
  }
  // Le bureau Flash ne montre ces articles à personne.
  const s4 = await connecter('Kasparov');
  const arbre = await (await fetch(BASE + '/ft/tree?sid=' + s4)).text();
  assert.match(arbre, /<c n="Boutique"/);
  assert.doesNotMatch(arbre, /frusion|640001/i);
  assert.match(await (await fetch(BASE + '/ft/pack?sid=' + s4 + '&id=' + PACK)).text(), /<r k="1" \/>/);
});

test('la cartouche Mini-Corridor en boutique : 50 kikooz, même rayon', async () => {
  const CART = 640002;
  for (const nom of ['Kasparov', 'Lama1']) {
    const sid = await connecter(nom);
    const rayon = (await boutique(sid)).categories.find((c) => c.cle === 'Cartouches');
    // … suivie de la cartouche Zibal (640103), au même régime.
    assert.deepEqual(rayon.items.map((x) => x.id), [PACK, CART, 640103, 640104, 640005], nom);
    assert.deepEqual(rayon.items.slice(3).map((x) => [x.name, x.price]), [['Poulpi', 50], ['Costomate Symphonie', 50]]);
    assert.match(rayon.items[3].picto, /^\/fb\/boutique\/cartouche_poulpi\.png\?v=\d+$/);
    assert.match(rayon.items[4].picto, /^\/fb\/boutique\/cartouche_costomate\.png\?v=\d+$/);
    assert.deepEqual([rayon.items[2].name, rayon.items[2].price], ['Zibal', 50]);
    assert.match(rayon.items[2].picto, /^\/fb\/boutique\/cartouche_zibal\.png\?v=\d+$/);
    const a = rayon.items[1];
    assert.equal(a.name, 'Mini-Corridor');
    assert.equal(a.price, 50);
    assert.match(a.picto, /^\/fb\/boutique\/cartouche_minicorridor\.png\?v=\d+$/);
  }
  // Les autres joueurs voient le même rayon (cf. le test « en vente pour TOUS »).
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/boutique/cartouche_minicorridor.png')));
});

test('la Mini-Frusion en boutique : ouverte à tous dans le code ; les quatre gardent tout, les cadeaux restent', () => {
  assert.match(SRV, /function packPermis\(p, username\) \{ return true; \}/);
  assert.match(SRV, /if \(!offert && cartoucheSansConsole\(pack, username\)\) return \{ ok: false, code: 4 \};/);
  // `reserve` ne retire plus l'article que du bureau Flash.
  assert.match(SRV, /reserve: 'miniFrusion',\s+picto: 'img,\/fb\/boutique\/pack_minifrusion\.png',/);
  assert.match(SRV, /const visible = SHOP_PACKS\.filter\(\(p\) => estPackEnRayon\(p\) && !p\.reserve\);/);
  assert.match(SRV, /if \(def && def\.reserve && !p\.wallpaperId\) p\.reserve = def\.reserve;/);
  // Qui a la console (achetée ou offerte par Père Melin) la voit ; les quatre comptes de l'essai aussi, d'office.
  assert.match(SRV, /return userOwnsGameFeature\(users\[u\], 'miniFrusion'\);/);
});

test('la page ne monte rien sans la clé du serveur', () => {
  assert.doesNotMatch(JS, /location\.hostname/, 'plus d’exception pour le local');
  assert.match(JS, /if \(d\.miniFrusion === true\) \{\s+cartouchesPermises = Array\.isArray\(d\.cartouches\) \? d\.cartouches : \[\];\s+ouvrirEssaiMini\(sid\);/);
  assert.equal(JS.split('ouvrirEssaiMini(').length - 1, 2, 'sa définition et ce seul appel');
  // L'icône et la console ne naissent que là.
  const essai = JS.slice(JS.indexOf('function ouvrirEssaiMini'), JS.indexOf('// Survolée, ou tant que son dossier'));
  assert.match(essai, /if \(!miniPermise\(\)\) return;\s+poserFrusion\(/);
  assert.match(essai, /appendChild\(batirMini\(\)\)/);
  assert.equal(JS.split('batirMini()').length - 1, 2);
  assert.equal(JS.split('poserFrusion(').length - 1, 2);
  assert.match(JS, /cle === 'cartouches' && !miniPermise\(\)\)\) return;/);
});

test('l’écran de la Mini Frusion : les deux fruits échangent le logo et la jaquette', () => {
  const fs = require('fs'), path = require('path');
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'bureau-frutiz.js'), 'utf8');
  // Les deux fruits, et eux seuls, appellent la bascule.
  assert.match(js, /=== 'orange' \|\| bouton\.getAttribute\('data-b'\) === 'fraise'\) mini\.basculer\(\)/);
  // Rien pendant le démarrage ni sans cartouche ; l'écran repart du logo.
  assert.match(js, /if \(!this\.avalee \|\| this\.auRepos !== this\.tour\) return;/);
  assert.match(js, /this\.jaquette = false;/);
  // Le démarrage fini, il passe de lui-même au visuel du jeu, en fondu.
  assert.match(js, /attendre\(calme \? 0 : 1000\)\.then\(function \(\) \{\s+if \(self\.tour !== tour\) return;\s+self\.jaquette = true;/);
  // Chaque cartouche a sa jaquette, aux dimensions de l'écran (deux pièces).
  const m = /var CARTOUCHES = \[([\s\S]*?)\];/.exec(js);
  for (const jeu of [...m[1].matchAll(/jeu: '(\w+)'/g)].map((x) => x[1])) {
    const f = path.join(__dirname, '..', 'public', 'frutiz', 'cartouches', jeu + '-ecran.webp');
    assert.ok(fs.existsSync(f), 'jaquette de ' + jeu);
  }
});

// POULPI se joue par sa cartouche : même clé que Mini-Corridor 2, et aucun score.
const FICHIERS_POULPI = ['', 'src/style.css', 'src/assets.js', 'src/sfx.js', 'src/core.js', 'src/game.js'];
const pp = (f, sid) => fetch(BASE + '/poulpi/' + f + (sid === null ? '' : '?sid=' + encodeURIComponent(sid)));

test('Poulpi : la page et le jeu, pour les quatre comptes seulement', async () => {
  for (const nom of ['Kasparov', 'Kasparov']) {
    const sid = await connecter(nom);
    for (const f of FICHIERS_POULPI) {
      const r = await pp(f, sid);
      assert.equal(r.status, 200, nom + ' ' + f);
      assert.match(r.headers.get('cache-control'), /private/, f);
      const octets = Buffer.from(await r.arrayBuffer());
      assert.ok(octets.equals(fs.readFileSync(path.join(ROOT, 'sources/poulpi', f || 'page-parc.html'))), f + ' est servi tel quel');
    }
  }
  const sids = [null, '', 'invente'];
  for (const nom of ['joueur', 'Kasparov2', 'Lama12']) sids.push(await connecter(nom));
  for (const sid of sids) for (const f of FICHIERS_POULPI) assert.equal((await pp(f, sid)).status, 404, sid + ' ' + f);
  // Rien d'autre du dossier ne sort, et rien n'est sous public/.
  const sid = await connecter('Lama1');
  for (const f of ['README.md', 'NOTES.md', 'index.html', 'page-parc.html', 'origine/poulpi.swf', 'tools/verify.js', 'tools/planche.html', 'src/', 'src/%2e%2e/README.md']) {
    assert.equal((await pp(f, sid)).status, 404, f);
  }
  assert.ok(!fs.existsSync(path.join(ROOT, 'public/poulpi')));
});

test('la cartouche Poulpi lance Poulpi, sans classement', () => {
  const LIGHT = fs.readFileSync(path.join(ROOT, 'public', 'light.html'), 'utf8');
  const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(JS, /\{ jeu: 'poulpi', nom: 'Poulpi', teinte: '#FFFFFF', lueur: '120,200,255', bulle: '#CDEBFF' \},/);
  assert.match(JS, /poulpi:\s+\{ panneau: '#poulpi-panel'/);
  assert.match(LIGHT, /poulpi: "#poulpi-frame"/);
  assert.match(LIGHT, /poulpi: "\/poulpi\/"/);
  assert.match(LIGHT, /\$\("#poulpi-panel"\)\.classList\.toggle\("active", tab === "poulpi"\);/);
  for (const f of ['poulpi.webp', 'poulpi-ecran.webp']) assert.ok(fs.existsSync(path.join(ROOT, 'public/frutiz/cartouches', f)), f);
  // En boutique (réservée aux comptes de l'essai) et dans la hotte de Père Melin.
  assert.match(SRV, /const CARTOUCHES_OFFERTES = \{ cart_corridor: 'cartoucheCorridor', cart_zibal: 'cartoucheZibal', cart_poulpi: 'cartouchePoulpi', cart_costomate: 'cartoucheCostomate' \};/);
  assert.match(SRV, /gameFeature: 'cartouchePoulpi',\s+reserve: 'miniFrusion',/);
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/boutique/cartouche_poulpi.png')));
  // La page du parc suit l'ordre de la page de démonstration, et n'appelle aucune route.
  const page = fs.readFileSync(path.join(ROOT, 'sources/poulpi/page-parc.html'), 'utf8');
  const demo = fs.readFileSync(path.join(ROOT, 'sources/poulpi/index.html'), 'utf8');
  const ordre = [...demo.matchAll(/<script src="src\/([\w.]+)"/g)].map((m) => m[1]);
  assert.deepEqual(JSON.parse(/var fichiers = (\[[^\]]*\]);/.exec(page)[1].replace(/'/g, '"')), ordre);
  // Deux routes, pas plus : le jeton avant, la partie après (pour la fruticard).
  assert.deepEqual([...new Set(page.match(/\/api\/[\w/]+/g))].sort(), ['/api/poulpi/partie', '/api/poulpi/score']);
  assert.doesNotMatch(/app\.post\('\/api\/poulpi\/score'[\s\S]*?\n\}\);/.exec(SRV)[0], /submitScore|medaille|quete|classement/i);
});

test('la fruticard de Poulpi : pour qui a la cartouche, et tenue par le serveur', async () => {
  const FCard = require(path.join(ROOT, 'fruticard.js'));
  const textes = (l) => JSON.stringify(l).match(/"text":"[^"]*"/g).map((t) => t.slice(8, -1));
  // La carte : meilleur score, niveau max, répartition des morts, combos.
  const pleine = textes(FCard.lignes('poulpi', { score: 399, scoreLe: '23/12/2026', niveau: 6,
    morts: { air: 1, mange: 3 }, combos: { mini: 4, combo: 2, extra: 1, bee: 5, kamikaze: 1 } }, 'x'));
  assert.deepEqual(pleine, ['meilleur score', '399 points  ·  23/12/2026', 'niveau max atteint', 'niveau 6',
    'fins de partie', 'asphyxié', '× 1  (25 %)', 'dévoré', '× 3  (75 %)',
    'combos', 'mini', '× 4', 'combo', '× 2', 'extra', '× 1', 'bee combo', '× 5', 'KAMIKAZE', '× 1']);
  assert.deepEqual(textes(FCard.lignes('poulpi', {}, 'x')), ['meilleur score', 'aucun record', 'niveau max atteint', 'aucun',
    'fins de partie', 'aucune partie', 'combos', 'pas encore de combo']);

  const sid = await connecter('Kasparov');
  const autre = await connecter('joueur');
  const carte = async (s, u) => fetch(BASE + '/api/light/fruticard?g=poulpi&u=' + u + '&sid=' + s);
  const fiche = async (s, u) => (await (await fetch(BASE + '/api/light/fiche?u=' + u + '&sid=' + s)).json());
  // Sur la fiche de qui a la cartouche — vue par n'importe qui — et pas sur celle des autres.
  assert.ok((await fiche(autre, 'kasparov')).scores.fcards.some((c) => c.id === 'poulpi'));
  assert.ok(!(await fiche(sid, 'joueur')).scores.fcards.some((c) => c.id === 'poulpi'));
  assert.equal((await carte(sid, 'joueur')).status, 400);
  assert.deepEqual(textes((await (await carte(autre, 'kasparov')).json()).lignes).slice(0, 2), ['meilleur score', 'aucun record']);

  // Les routes n'existent pas sans la cartouche.
  assert.equal((await poster('/api/poulpi/partie', { sid: autre })).status, 404);
  assert.equal((await poster('/api/poulpi/score', { sid: autre })).status, 404);

  // Une partie : le jeton porte la graine ; la partie est rejouée par le serveur.
  const C = require(path.join(ROOT, 'sources/poulpi/src/core.js'));
  const p = await (await poster('/api/poulpi/partie', { sid })).json();
  assert.ok(p.ok && p.jeton && /^\d+$/.test(p.graine));
  const st = C.create(p.graine, 0);
  let inp = '';
  while (!st.fini && inp.length < 20000) { C.image(st, 0); inp += '0'; }
  assert.ok(st.fini, 'le poulpe immobile finit par mourir');
  const stats = { game: 'poulpi', rules: 1, seed: p.graine, t0: 0, inp, frames: inp.length };
  // Rendue en une seconde, une partie d'une minute est un jeu accéléré : rien n'entre dans la carte.
  const r = await (await poster('/api/poulpi/score', { sid, jeton: p.jeton, score: st.scoreFinal, stats })).json();
  assert.equal(r.ok, true);
  assert.equal(r.record, false);
  assert.deepEqual(textes((await (await carte(sid, 'kasparov')).json()).lignes).slice(4, 6), ['fins de partie', 'aucune partie']);
  // Un jeton ne sert qu'une fois.
  const r2 = await (await poster('/api/poulpi/score', { sid, jeton: p.jeton, score: st.scoreFinal, stats })).json();
  assert.equal(r2.error, 'jeton_deja_rendu');
});

test('Costomate Symphonie : la cartouche, et la page pour les quatre comptes seulement', async () => {
  const LIGHT = fs.readFileSync(path.join(ROOT, 'public', 'light.html'), 'utf8');
  assert.match(JS, /\{ jeu: 'costomate', nom: 'Costomate Symphonie', teinte: '#FFFFFF', lueur: '225,160,225', bulle: '#F3D6F0' \},/);
  assert.match(JS, /costomate:\s+\{ panneau: '#costomate-panel'/);
  assert.match(LIGHT, /costomate: "#costomate-frame"/);
  assert.match(LIGHT, /costomate: "\/costomate\/"/);
  assert.match(LIGHT, /\$\("#costomate-panel"\)\.classList\.toggle\("active", tab === "costomate"\);/);
  for (const f of ['costomate.webp', 'costomate-ecran.webp']) assert.ok(fs.existsSync(path.join(ROOT, 'public/frutiz/cartouches', f)), f);
  // En boutique (réservée aux comptes de l'essai) et dans la hotte de Père Melin.
  assert.match(SRV, /gameFeature: 'cartoucheCostomate',\s+reserve: 'miniFrusion',/);
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/boutique/cartouche_costomate.png')));
  assert.ok(!fs.existsSync(path.join(ROOT, 'public/costomate')));
  for (const nom of ['Kasparov', 'Lama1']) {
    const sid = await connecter(nom);
    assert.ok((await lire(sid)).cartouches.includes('cart_costomate'), nom);
    const r = await fetch(BASE + '/costomate/?sid=' + sid);
    assert.equal(r.status, 200, nom);
    const page = await r.text();
    assert.match(page, /<title>Costomate Symphonie<\/title>/);
    // Le fichier de l'auteur, moins ses liens vers un autre site.
    assert.doesNotMatch(page, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
    assert.doesNotMatch(page, /\/api\//);
  }
  for (const nom of ['joueur', 'Kasparov2']) {
    const sid = await connecter(nom);
    assert.equal((await fetch(BASE + '/costomate/?sid=' + sid)).status, 404, nom);
  }
  assert.equal((await fetch(BASE + '/costomate/')).status, 404);
  assert.equal((await fetch(BASE + '/costomate/index.html?sid=' + (await connecter('Kasparov')))).status, 404);
  // L'original apporté par Sykka reste entier dans le dépôt.
  assert.match(fs.readFileSync(path.join(ROOT, 'sources/costomate/index.html'), 'utf8'), /fonts\.googleapis\.com/);
});

test('Poulpi et Costomate ont leur voyant « en partie » : le personnage du jeu, cerné de noir', async () => {
  const LIGHT = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  // Le code de statut, côté serveur et côté light (light seulement, comme Utopiz).
  assert.match(SRV, /\n  poulpi:    18,\n  costomate: 19,\n/);
  assert.match(LIGHT, /18: "poulpi", 19: "costomate" \};/);
  assert.match(LIGHT, /poulpi: "Poulpi", costomate: "Costomate Symphonie" \};/);
  assert.match(JS, /poulpi: 'Poulpi', costomate: 'Costomate Symphonie',/);
  // Les deux dessins : 88 × 88 comme les autres, transparents.
  for (const jeu of ['poulpi', 'costomate']) {
    const png = fs.readFileSync(path.join(ROOT, 'public/fb/voyant_' + jeu + '.png'));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [88, 88, 6], jeu);
  }
  // Chaque page bat (eject-watch.js) : c'est ce qui allume le voyant. Le fichier de Sykka reste intact.
  const sid = await connecter('Kasparov');
  assert.match(await (await fetch(BASE + '/poulpi/?sid=' + sid)).text(), /<script src="\/js\/eject-watch\.js" data-jeu="poulpi"><\/script>/);
  assert.match(await (await fetch(BASE + '/costomate/?sid=' + sid)).text(), /<script src="\/js\/eject-watch\.js" data-jeu="costomate"><\/script>\n<\/body>/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'sources/costomate/index.html'), 'utf8'), /eject-watch/);
  // Le battement allume bien le voyant : la fiche du site le dit « en partie ».
  const r = await (await fetch(BASE + '/api/check-ejected?fd=0&sid=' + sid + '&game=poulpi')).json();
  assert.equal(r.ejected, false);
});

test('Mini-Corridor par la cartouche allume le voyant de Mini-Corridor', async () => {
  // Sa page bat sous « corridor2 » : éjecter le DISQUE Mini-Corridor ne la referme pas.
  const sid = await connecter('Kasparov');
  assert.match(await (await fetch(BASE + '/corridor2/?sid=' + sid)).text(), /<script src="\/js\/eject-watch\.js" data-jeu="corridor2"><\/script>\n<\/body>/);
  // Même code que le disque, et le nom publié reste celui de l'icône.
  assert.match(SRV, /\n  corridor:  16,\n[\s\S]{0,400}\n  corridor2: 16,\n/);
  assert.match(SRV, /const STATUS_JEU_ALIAS = \{ swapou2: 'swapou', corridor2: 'corridor' \};/);
  const r = await (await fetch(BASE + '/api/check-ejected?fd=0&sid=' + sid + '&game=corridor2')).json();
  assert.equal(r.ejected, false);
});

test('Zibal et Poulpi ne prennent pas le numéro d’un fond d’écran ajouté depuis l’admin', () => {
  // En ligne, 640003 et 640004 étaient déjà des fonds : la ligne de la base l'emportait sur
  // l'article du code, et les deux cartouches manquaient au rayon.
  assert.match(SRV, /cartoucheZibal: \{\s+shopId: 640103,/);
  assert.match(SRV, /cartouchePoulpi: \{\s+shopId: 640104,/);
  assert.doesNotMatch(SRV, /shopId: 64000[34]\b/);
  // Une ligne de la base qui est un FOND le reste, même sous le numéro d'une option du code.
  assert.match(SRV, /if \(def && def\.gameFeature && !p\.wallpaperId\) \{ p\.gameFeature = def\.gameFeature;/);
  // Et un nouveau fond ne monte plus dans la plage du code.
  assert.match(SRV, /const ARTICLE_CODE_ID_BASE = 600000;\s+const prochainIdFond = \(\) =>\s+SHOP_PACKS\.reduce\(\(m, p\) => \(p\.id >= m && p\.id < ARTICLE_CODE_ID_BASE \? p\.id \+ 1 : m\), 300\);/);
});
