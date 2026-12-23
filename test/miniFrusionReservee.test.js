'use strict';
/*
 * LA MINI-FRUSION EST RÉSERVÉE À QUATRE COMPTES : Sykka, Kobbs, Kasparov et Lama1.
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
async function connecter(username) {
  const compte = { username, password: 'essai-local-1' };
  await poster('/api/auth/register', compte);
  const { sid } = await (await poster('/api/auth/login', compte)).json();
  assert.ok(sid, username + ' est connecté');
  return sid;
}
const lire = async (sid) => (await fetch(BASE + '/api/light/bureau/objets?sid=' + encodeURIComponent(sid))).json();
const poserCartouche = (sid) => poster('/api/light/bureau/objets',
  { sid, action: 'make', type: 'cartouche', uid: 'cart_corridor', pos: { x: 10, y: 10 } });

test('la liste tient en quatre noms', () => {
  const liste = /const MINI_FRUSION_POUR = new Set\(\[([^\]]*)\]\)/.exec(SRV)[1];
  assert.deepEqual([...liste.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort(), ['kasparov', 'kobbs', 'lama1', 'sykka']);
});

test('les quatre comptes l’ont, et posent leurs cartouches', async () => {
  for (const nom of ['Sykka', 'Kobbs', 'Kasparov', 'Lama1']) {
    const sid = await connecter(nom);
    assert.equal((await lire(sid)).miniFrusion, true, nom);
    assert.equal((await poserCartouche(sid)).status, 200, nom);
    assert.ok((await lire(sid)).objets.some((o) => o.uid === 'cart_corridor'), nom);
  }
});

test('personne d’autre : ni un joueur, ni un pseudo voisin, ni un visiteur', async () => {
  for (const nom of ['joueur', 'Sykka2', '_Kobbs', 'Kasparov_', 'Lama', 'Lama12']) {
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
  for (const nom of ['Sykka', 'Lama1']) {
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
  for (const nom of ['joueur', 'Sykka2', 'Lama12']) sids.push(await connecter(nom));
  for (const sid of sids) for (const f of FICHIERS_C2) assert.equal((await c2(f, sid)).status, 404, sid + ' ' + f);
});

test('Mini-Corridor 2 : rien d’autre du dossier ne sort, et rien n’est sous public/', async () => {
  const sid = await connecter('Kobbs');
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

test('la cartouche Mini-Corridor lance Mini-Corridor 2 ; le disque, le premier jeu', () => {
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
  assert.match(disques, /\{ tab: "corridor", jaquette: "corridor"/);
  assert.doesNotMatch(JS.slice(JS.indexOf('var JEUX_LIGHT'), JS.indexOf('var JEUX_LIGHT') + 1500), /corridor2/);
  assert.doesNotMatch(SRV.slice(SRV.indexOf('const GAME_DISCS'), SRV.indexOf('corridorlight: {') + 600), /corridor2/);
});

// LE PACK MINI FRUSION, en boutique : pour les mêmes comptes, et eux seuls.
const PACK = 640001;
const boutique = async (sid) => (await fetch(BASE + '/api/light/shop?sid=' + encodeURIComponent(sid))).json();
const acheter = async (sid) => (await poster('/api/light/shop/buy', { sid, id: PACK })).json();
const options = async (sid) => (await (await fetch(BASE + '/api/features?sid=' + encodeURIComponent(sid))).json()).features;

test('la Mini-Frusion en boutique : en rayon pour les quatre comptes, 100 kikooz', async () => {
  let achats = 0;
  for (const nom of ['Sykka', 'Kobbs', 'Kasparov', 'Lama1']) {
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

test('la Mini-Frusion en boutique : ni rayon, ni achat, ni nom pour les autres', async () => {
  for (const nom of ['joueur', 'Sykka2', 'Lama12']) {
    const sid = await connecter(nom);
    const texte = JSON.stringify(await boutique(sid));
    assert.doesNotMatch(texte, /frusion/i, nom);
    assert.ok(!texte.includes(String(PACK)), nom);
    const r = await acheter(sid);
    assert.equal(r.ok, false, nom);
    assert.equal(r.code, 1, nom + ' : article indisponible');
    assert.doesNotMatch(JSON.stringify(await options(sid)), /frusion/i, nom);
  }
  assert.doesNotMatch(JSON.stringify(await options('')), /frusion/i);
  // Le bureau Flash ne le montre à personne, même aux quatre.
  const sid = await connecter('Sykka');
  const arbre = await (await fetch(BASE + '/ft/tree?sid=' + sid)).text();
  assert.match(arbre, /<c n="Boutique"/);
  assert.doesNotMatch(arbre, /frusion|640001/i);
  assert.match(await (await fetch(BASE + '/ft/pack?sid=' + sid + '&id=' + PACK)).text(), /<r k="1" \/>/);
});

test('la cartouche Mini-Corridor en boutique : 80 kikooz, même rayon, mêmes comptes', async () => {
  const CART = 640002;
  for (const nom of ['Sykka', 'Kobbs', 'Kasparov', 'Lama1']) {
    const sid = await connecter(nom);
    const rayon = (await boutique(sid)).categories.find((c) => c.cle === 'Cartouches');
    assert.deepEqual(rayon.items.map((x) => x.id), [PACK, CART], nom);
    const a = rayon.items[1];
    assert.equal(a.name, 'Mini-Corridor');
    assert.equal(a.price, 80);
    assert.match(a.picto, /^\/fb\/boutique\/cartouche_minicorridor\.png\?v=\d+$/);
  }
  for (const nom of ['joueur', 'Sykka2']) {
    const sid = await connecter(nom);
    assert.ok(!JSON.stringify(await boutique(sid)).includes(String(CART)), nom);
    const r = await (await poster('/api/light/shop/buy', { sid, id: CART })).json();
    assert.equal(r.code, 1, nom);
    assert.doesNotMatch(JSON.stringify(await options(sid)), /corridor/i, nom);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/boutique/cartouche_minicorridor.png')));
});

test('la Mini-Frusion en boutique : la réserve tient dans le code, et survit à la base', () => {
  assert.match(SRV, /function packPermis\(p, username\) \{ return !p \|\| !p\.reserve \|\| essaieMiniFrusion\(username\); \}/);
  assert.match(SRV, /reserve: 'miniFrusion',\s+picto: 'img,\/fb\/boutique\/pack_minifrusion\.png',/);
  assert.match(SRV, /if \(def && def\.reserve\) p\.reserve = def\.reserve;/);
  assert.match(SRV, /if \(!offert && !packPermis\(pack, username\)\) return \{ ok: false, code: 1 \};/);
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
