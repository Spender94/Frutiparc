/*
 * La BOUTIQUE du portage light — la fenêtre du bureau, reproduite.
 *
 * Le mobile n'ouvrait qu'un rayon sur cinq : les Accessoires. Le catalogue est
 * pourtant commun aux deux clients (SHOP_PACKS, servi au bureau par /ft/tree et
 * /ft/pack), et le bureau montre l'arbre entier — Accessoires, Fonds d'écran,
 * Pass, Feutres, Packs — avec, à droite, la fiche de l'article : aperçu encadré,
 * bouton Acheter dessous, accroche en gras, descriptif, puis le prix.
 *
 * Ce fichier tient les trois moitiés de la ressemblance :
 *   · le CATALOGUE — /api/light/shop sert les cinq rubriques, chacune avec de
 *     quoi se dessiner sans Flash (fond d'écran, picto d'époque, feutre) ;
 *   · les TEXTES — un accessoire porte les deux niveaux du bureau (accroche en
 *     gras puis descriptif), un pass reste toujours achetable et dit où on en
 *     est ;
 *   · les IMAGES et le RENDU — les vignettes sorties de shopitem.swf existent,
 *     et la fenêtre du light emploie les teintes relevées sur la vraie.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3503;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-boutique-fenetre';
const RUN = Date.now().toString(36).slice(-5);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let proc = null;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: CLE, XMLSOCKET_PORT: '5282', FRUTISCORE_PORT: '5283',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', () => {});
  proc.stderr.on('data', () => {});
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(BASE + '/api/loadFrutiSlots?game=snake3')).ok) return; } catch { /* pas prêt */ }
    await wait(250);
  }
  throw new Error('serveur indisponible');
});
after(() => { if (proc) proc.kill('SIGKILL'); });

const hdr = { 'Content-Type': 'application/json', 'x-admin-key': CLE };
const joueur = (b) => 'bou' + b + RUN;

async function inscrire(pseudo) {
  const body = JSON.stringify({ username: pseudo, password: 'secret123' });
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: hdr, body });
  const r = await fetch(BASE + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const sid = (await r.json()).sid;
  assert.ok(sid, 'session de ' + pseudo);
  return sid;
}
const boutique = async (sid) => (await fetch(`${BASE}/api/light/shop?sid=${sid}`)).json();
const rubrique = (d, nom) => (d.categories || []).find((c) => c.name === nom);

// ── Le catalogue : les cinq rayons du bureau ──────────────────────────────

test('la boutique exige une session', async () => {
  const r = await fetch(BASE + '/api/light/shop');
  assert.equal(r.status, 401, 'sans sid, pas de catalogue');
});

test('les rubriques du bureau sont servies, dans l\'ordre de ORDRE_RAYONS', async () => {
  const sid = await inscrire(joueur('rub'));
  const d = await boutique(sid);
  // Cinq rayons d'époque, plus les INCARNATIONS — les bouilles qu'on enfile à
  // la place de la sienne, qui ne sont pas des accessoires qu'on pose.
  assert.deepEqual((d.categories || []).map((c) => c.name),
    ['Feutres', "Fonds d'écran", 'Pass', 'Packs', 'Cartouches', 'Incarnations', 'Accessoires'],   // « Cartouches » : en rayon pour tous depuis le 26 décembre 2026
    'l\'arbre entier, pas seulement les accessoires');
  for (const c of d.categories) {
    assert.ok((c.items || []).length > 0, `la rubrique « ${c.name} » n'est pas vide`);
  }
  // Pas de rubrique VIDE : les DÉCORS n'ont pour l'instant qu'un article — le
  // mode nuit —, et il part retiré du rayon, le temps de le faire essayer.
  // Ouvrir la vente le fait apparaître, la refermer le fait disparaître : une
  // rubrique du bureau suit ce qu'elle contient, elle n'est pas une étagère
  // qu'on laisse en place.
  const rayon = (ouvert) => fetch(`${BASE}/api/admin/shop/42`,
    { method: 'PATCH', headers: hdr, body: JSON.stringify({ disabled: !ouvert }) });
  await rayon(true);
  try {
    const ouvert = await boutique(sid);
    assert.deepEqual((ouvert.categories || []).map((c) => c.name),
      ['Feutres', "Fonds d'écran", 'Pass', 'Packs', 'Cartouches', 'Décors', 'Incarnations', 'Accessoires'],
      'les Décors rejoignent l’arbre quand leur article est en vente');
    const decors = rubrique(ouvert, 'Décors');
    assert.equal(decors.items.length, 1);
    assert.equal(decors.items[0].name, 'Son temps viendra');
    // Trois captures sous un seul bouton « Aperçu ».
    assert.equal(decors.items[0].apercus.length, 3);
    assert.equal(decors.items[0].apercu, decors.items[0].apercus[0]);
    for (const u of decors.items[0].apercus) assert.ok(fs.existsSync(path.join(ROOT, 'public', u)), u);
  } finally {
    await rayon(false);
  }
  // L'ancienne clef survit : d'anciens appels s'y adossent.
  assert.ok(Array.isArray(d.items) && d.items.length > 0, '« items » sert encore les accessoires');
  assert.equal(d.items.length, rubrique(d, 'Accessoires').items.length);
});

test('chaque article sait se dessiner sans Flash', async () => {
  const d = await boutique(await inscrire(joueur('vue')));

  const fond = rubrique(d, "Fonds d'écran").items[0];
  assert.equal(fond.kind, 'fond');
  assert.match(fond.wallpaper, /^\/.+\.(jpg|jpeg|png|gif)$/i, 'le fond est déjà une image');
  assert.ok(fs.existsSync(path.join(ROOT, 'public', fond.wallpaper)), fond.wallpaper + ' existe');

  for (const nom of ['Pass', 'Packs']) {
    for (const it of rubrique(d, nom).items) {
      assert.equal(it.kind, 'picto', `${it.name} porte un picto d'époque`);
      // Les pass des jeux du light n'ont pas de vignette d'époque : la leur
      // est une image à nous (pass_<jeu>.png).
      assert.match(it.picto, /^\/fb\/boutique\/((pass|pack)_\d+|pass_[a-z]+)\.png\?v=\d+$/);
      assert.ok(fs.existsSync(path.join(ROOT, 'public', it.picto.split('?')[0])),
        `${it.picto} a bien été sorti de shopitem.swf`);
    }
  }

  for (const it of rubrique(d, 'Feutres').items) {
    assert.equal(it.kind, 'feutre', `${it.name} est un stylo`);
    assert.ok(Number.isInteger(it.feutre) && it.feutre >= 0,
      `${it.name} porte l'index de sa couleur (le SWF teinte par code)`);
  }

  const acc = rubrique(d, 'Accessoires').items[0];
  assert.equal(acc.kind, 'accessoire');
  assert.match(acc.suffix9, /^[0-9a-z]{9}$/i, 'l\'accessoire se pose sur la bouille du joueur');
  assert.match(d.bouille, /^[0-9a-z]{24}$/i, 'et la bouille de base voyage avec');
});

// Le stylo n'a qu'UN dessin dans shopitem.swf : le SWF colore son calque « col »
// par code. On le sort donc en couches superposables, que le light
// recolore au masque.
test('le porte-feutres est sorti en quatre couches superposables', () => {
  const dir = path.join(ROOT, 'public/fb/boutique');
  const COUCHES = ['feutre_corps.png', 'feutre_teinte.png', 'feutre_ombre.png', 'feutre_reflet.png'];
  for (const f of COUCHES) {
    assert.ok(fs.existsSync(path.join(dir, f)), f + ' existe');
  }
  const lire = (f) => {
    const b = fs.readFileSync(path.join(dir, f));
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  for (const f of COUCHES) assert.deepEqual(lire(f), lire('feutre_corps.png'),
    'même cadrage, sinon la teinte ne tomberait pas sur le stylo');
});

// ── Les textes : ceux que le bureau imprime ───────────────────────────────

test('un accessoire porte les deux niveaux de la fiche du bureau', async () => {
  const d = await boutique(await inscrire(joueur('txt')));
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const defaut = (nom) => {
    const m = new RegExp(`const ${nom} =\\s*\\n?\\s*"([^"]+)"`).exec(src);
    assert.ok(m, nom + ' est défini dans server.js');
    return m[1];
  };
  const l1 = defaut('DEFAULT_ACCESSORY_DESC_L1');
  const l2 = defaut('DEFAULT_ACCESSORY_DESC_L2');
  // Seuls les Cow-boréal (chapeauBoreal.js) ont leur propre fiche, au même
  // format {l1, l2} ; tous les autres gardent les paragraphes communs.
  const Boreal = require('../chapeauBoreal.js');
  const aEux = new Map(Boreal.TEINTES.map((t, i) => [630300 + i, [t.texte, Boreal.HISTOIRE]]));
  const items = rubrique(d, 'Accessoires').items;
  assert.ok(items.some((it) => !aEux.has(it.id)), 'le rayon a des accessoires sans fiche propre');
  for (const it of items) {
    const [accroche, descriptif] = aEux.get(it.id) || [l1, l2];
    assert.equal(it.comment, accroche, `${it.name} : l'accroche en gras est celle du bureau`);
    assert.equal(it.description, descriptif, `${it.name} : le descriptif est celui du bureau`);
    assert.notEqual(it.comment, it.description, 'et les deux niveaux diffèrent');
  }
});

// L'illustration d'un pass est plus grande que sa face : des masques la coupent.
// Ignorés, elle débordait sur le mot « PASS » et le masque blanc la recouvrait.
test('les masques du SWF sont lus, même ceux qui sont pris dans un autre', () => {
  const { ouvrir } = require('../scripts/lib/swf-sprites.js');
  const r = ouvrir(path.join(ROOT, 'public/swf/shopitem.swf'));
  const pieces = r.aplatir(94, r.IDENTITE, 0, 5, '', null, null, { n: 0 });   // le pass Swapou 2
  assert.ok(pieces.some((p) => p.sousMasque), 'des morceaux sont découpés');
  assert.ok(pieces.some((p) => p.masque && p.masqueParent), 'les pupilles : un masque dans un masque');
  const script = fs.readFileSync(path.join(ROOT, 'scripts/extract-boutique-pictos.js'), 'utf8');
  assert.match(script, /if \(pc\.masque\) \{/, 'un masque ne se dessine pas, il découpe');
});

test('un pass reste toujours achetable et dit où on en est', async () => {
  const d = await boutique(await inscrire(joueur('pass')));
  const passes = rubrique(d, 'Pass').items;
  assert.ok(passes.length >= 5, 'les pass des jeux à quota');
  for (const it of passes) {
    assert.equal(it.owned, false, `${it.name} se rachète : il se cumule`);
    assert.equal(it.cumulable, true);
    assert.ok(it.pass && it.pass.jeu, 'la fiche sait de quel jeu il s\'agit');
    assert.equal(it.pass.possede, 0, 'un nouveau venu n\'en a aucun');
    assert.ok(it.pass.parJour >= 1, 'et connaît son quota du jour');
    assert.ok(it.price > 0, 'un pass a un prix');
  }
});

// Le bureau offre d'office les rubriques qui ne sont ni Accessoires, ni Fonds
// d'écran, ni Pass — sauf les articles marqués `notDefault`, qui redeviennent
// achetables au milieu d'un rayon offert (feutre spécial, packs de jeu).
test('les rubriques offertes le disent, les articles « notDefault » restent à acheter', async () => {
  const d = await boutique(await inscrire(joueur('eu')));

  const feutres = rubrique(d, 'Feutres').items.filter((x) => !/multicolore/i.test(x.name));
  assert.ok(feutres.length >= 17, 'les feutres d\'origine');
  for (const it of feutres) {
    assert.equal(it.offert, true, `${it.name} est offert (rayon offert par le bureau)`);
    assert.equal(it.owned, true);
  }
  const mc = rubrique(d, 'Feutres').items.find((x) => /multicolore/i.test(x.name));
  assert.ok(mc, 'le feutre spécial est au rayon');
  assert.equal(mc.offert, false, 'lui n\'est pas offert (notDefault)');
  assert.equal(mc.owned, false);
  assert.ok(mc.price > 0);

  for (const it of rubrique(d, 'Packs').items) {
    assert.equal(it.offert, false, `${it.name} s'achète (notDefault)`);
    assert.ok(it.price > 0);
  }
  for (const it of rubrique(d, 'Accessoires').items) {
    assert.equal(it.offert, false, `${it.name} s'achète`);
  }
  for (const it of rubrique(d, "Fonds d'écran").items) {
    assert.equal(it.offert, false, `${it.name} se débloque (rayon non offert)`);
  }
});

test('acheter débite le solde et l\'article rejoint l\'inventaire', async () => {
  const pseudo = joueur('ach');
  const sid = await inscrire(pseudo);
  await fetch(`${BASE}/api/admin/users/${pseudo}/kikooz`, {
    method: 'PATCH', headers: hdr, body: JSON.stringify({ kikooz: 500 }) });

  const avant = await boutique(sid);
  const acc = rubrique(avant, 'Accessoires').items.find((x) => !x.owned);
  assert.ok(acc, 'un accessoire à acheter');

  const r = await (await fetch(BASE + '/api/light/shop/buy', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sid, id: acc.id }) })).json();
  assert.equal(r.ok, true, 'l\'achat passe');
  assert.equal(r.kikooz, avant.kikooz - acc.price, 'le solde est débité du prix affiché');

  const apres = await boutique(sid);
  assert.equal(apres.kikooz, r.kikooz, 'et la boutique rouvre sur le bon solde');
  assert.equal(rubrique(apres, 'Accessoires').items.find((x) => x.id === acc.id).owned, true,
    'l\'article est marqué possédé');
});

// ── Le rendu : la fenêtre du bureau, aux teintes relevées ─────────────────

test('la fenêtre du light est bâtie comme celle du bureau', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  // Les deux volets : l'arbre des rubriques à gauche, la fiche à droite.
  for (const id of ['bo-rubriques', 'bo-fiche', 'shop-wallet']) {
    assert.ok(html.includes(`id="${id}"`), `#${id} est dans le balisage`);
  }
  // Le dossier rose de l'arborescence, découpé sur la vraie fenêtre.
  assert.ok(html.includes('/fb/boutique/dossier.png'), 'les rubriques portent le dossier d\'époque');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/boutique/dossier.png')), 'et il existe');
  // Le stylo teinté au masque, comme le SWF le colore par code.
  assert.ok(html.includes('url("/fb/boutique/feutre_teinte.png?v=2")'), 'la teinte du stylo passe par un masque');
  assert.ok(html.includes('/fb/boutique/feutre_corps.png'), 'posée sur le corps du stylo');
  // Les teintes relevées au pixel sur un rendu Ruffle de la fenêtre.
  for (const [couleur, quoi] of [
    ['#CCF599', 'le fond de la carte'],
    ['#ADE76B', 'son filet vert'],
    ['#F1FAE4', 'le fond du cadre d\'aperçu'],
    ['#842929', 'le brun du titre'],
    ['#335511', 'le vert des textes'],
  ]) {
    assert.ok(html.includes(couleur), `${quoi} (${couleur}) est repris`);
  }
  // Le corps de la fenêtre est blanc : celui de l'inventaire, jaune, ne
  // conviendrait pas.
  assert.match(html, /#bo-corps\s*\{[^}]*background:\s*#FFFFFF/i,
    'le corps de la fenêtre Boutique est blanc');
});

test('UNE FEUILLE FERMÉE EST FERMÉE — et le corps ne porte plus de transform à vide', () => {
  /* Les feuilles du mobile (Boutique, « Modifier ma fiche », la bouille) se
     cachaient en glissant hors du bas de l'écran, et rien d'autre : un simple
     déplacement, qui suppose que « le bas de l'écran » veuille dire quelque
     chose.

     Or `applyViewport` — le rattrapage du clavier — posait
     `body.style.transform = translateY(0px)` sur TOUTES les machines : le
     bureau a `visualViewport` comme le téléphone, et `offsetTop` y vaut zéro.
     Un transform, même nul, fait du corps le BLOC CONTENEUR de ses descendants
     en `position: fixed` : le « bas de l'écran » des feuilles devenait le bas
     du DOCUMENT. Sur une page longue — le forum — elles réapparaissaient donc
     sous le contenu, ouvertes en apparence, et leur croix ne changeait rien
     puisqu'elle n'ôte que `.show`, déjà absente.

     Deux verrous : zéro ne pose plus aucun transform, et une feuille close est
     `visibility: hidden` — ce qui ne dépend d'aucun repère, et tient donc même
     quand le clavier ramène légitimement le transform. */
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');

  // 1. Le transform n'est posé que s'il y a vraiment un décalage.
  assert.match(html, /var decal = vv \? Math\.round\(vv\.offsetTop\) : 0;/);
  assert.match(html, /document\.body\.style\.transform = decal \? \("translateY\(" \+ decal \+ "px\)"\) : "";/);
  assert.doesNotMatch(html, /style\.transform = vv \? \("translateY\("/,
    'plus de translateY(0px) permanent');

  // 2. Fermée, la feuille ne se voit ni ne se clique.
  const close = /\n  \.sheet \{[\s\S]*?\n  \}/.exec(html);
  assert.ok(close, 'la règle .sheet');
  assert.match(close[0], /visibility: hidden;/);
  assert.match(close[0], /transform: translateY\(110%\)/, 'le glissement reste');
  // Le délai laisse le glissement de sortie se jouer entier avant l'effacement.
  assert.match(close[0], /transition: transform \.25s ease, visibility 0s linear \.25s;/);
  const ouverte = /\n  \.sheet\.show \{[\s\S]*?\n  \}/.exec(html);
  assert.ok(ouverte, 'la règle .sheet.show');
  assert.match(ouverte[0], /visibility: visible;/);
  assert.match(ouverte[0], /transition: transform \.25s ease, visibility 0s;/);

  // 3. AU BUREAU, les deux fenêtres EMPRUNTENT ces feuilles : le `hidden` de
  //    l'état clos les viderait. Leur remise à plat le lève, là où elle lève
  //    déjà `position` et `transform`.
  const css = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.css'), 'utf8');
  for (const id of ['shop-sheet', 'profil-sheet']) {
    const bloc = new RegExp('body\\.bureau-frutiz \\.fen #' + id + ' \\{[\\s\\S]*?\\n\\}').exec(css);
    assert.ok(bloc, 'la remise à plat de #' + id);
    assert.match(bloc[0], /visibility: visible;/, id + ' reste visible dans sa fenêtre');
    assert.match(bloc[0], /transform: none;/, 'et sans le glissement du mobile');
  }
});

test('un article déjà acquis n\'a pas de bouton, mais la phrase à la place du prix', () => {
  // `win.Shop.setItem` (main.swf 0x7a8d0) ne met l'entrée d'achat au menu que
  // `if (!item.alreadyBuy)` — il n'existe donc AUCUN bouton pour un article
  // possédé, ni actif ni grisé. Et `displayItemPage("description")` (0x7a9be)
  // écrit, exactement là où irait le prix et dans le même style `s="3"` :
  //
  //     if (item.alreadyBuy) page += Lang.fv('shop.already_have')
  //     else                 page += Lang.fv('shop.price', { p: item.price })
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  const f = /function renderShopFiche\(\) \{[\s\S]*?\n  \}/.exec(html);
  assert.ok(f, 'renderShopFiche doit exister');
  assert.match(f[0], /\? '<button type="button" class="bo-acheter" id="bo-acheter">' \+ T\("light\.acheter", "Acheter"\) \+ '<\/button>'\s*\n\s*: ''\)/,
    'pas de bouton quand l\'article est déjà là');
  assert.doesNotMatch(f[0], /<button[^>]*bo-acheter[^>]*disabled/,
    'et surtout pas de bouton grisé qui le dirait');
  assert.match(f[0], /\(achetable \? T\("light\.boPrix", "Prix : \{prix\} kikooz", \{ prix: prix \}\) : T\("light\.boDejaPossede", "Vous possédez déjà ce produit"\)\)/,
    'la ligne de prix devient la phrase');
});

/*
 * Les trois retouches de look de la fenêtre.
 *
 * Le bureau porte l'icône de la boutique devant son titre, entre toujours par
 * les Accessoires, et son arborescence se plie et se déplie. Sur un téléphone,
 * ce dernier point n'est pas un ornement : la rubrique des Feutres compte
 * dix-huit articles, et sans repli elle chasse les autres rayons de l'écran.
 */
test('la barre de titre porte l\'icône de la fenêtre', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  assert.match(html, /<img class="sheet-ico" src="\/fb\/boutique\/icone\.png"[\s\S]{0,120}Boutique<\/span>/,
    'l\'icône précède le titre « Boutique »');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/boutique/icone.png')),
    'découpée sur la barre de titre du bureau');
  assert.match(html, /\.sheet-head \.sheet-ico \{/, 'et elle a sa taille');
});

test('la boutique s\'ouvre tous rayons repliés, et la fiche attend un choix', async () => {
  const d = await boutique(await inscrire(joueur('def')));
  assert.equal((d.categories || [])[0].name, 'Feutres',
    'le premier rayon est celui des feutres (ORDRE_RAYONS)');

  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  // Elle s'ouvrait sur le PREMIER rayon du catalogue — qui, selon ce que
  // l'admin a désactivé, pouvait être les fonds d'écran. Plus de rayon
  // d'entrée : tout est replié, la fiche dit d'ouvrir un rayon.
  assert.match(html, /var BO_RUBRIQUE_DEFAUT = -1;/, 'aucun rayon déplié à l\'ouverture');
  assert.match(html, /function reposerBoutique\(\) \{\s*\n\s*boRubrique = BO_RUBRIQUE_DEFAUT;\s*\n\s*boChoixR = -1;\s*\n\s*boArticle = 0;/,
    'l\'état de départ : rien de déplié, rien de montré');
  // L'ouverture REPOSE l'état : sans ça, on retombait sur la rubrique de la
  // visite précédente — la feuille du mobile comme la fenêtre du bureau.
  assert.match(html, /function openShopSheet\(\) \{[\s\S]{0,300}reposerBoutique\(\);/,
    'chaque ouverture de la feuille repart repliée');
  assert.match(html, /charger: function \(reposer\) \{\s*\n\s*if \(reposer\) reposerBoutique\(\);/,
    'le bureau peut demander la même chose');
  const bureau = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.js'), 'utf8');
  assert.match(bureau, /var neuve = !fenetres\['shop-sheet'\];\s*\n\s*ouvrirFenetre\('boutique'\);\s*\n\s*if \(window\.MagasinLight && MagasinLight\.charger\) MagasinLight\.charger\(neuve\);/,
    'une fenêtre neuve s\'ouvre repliée ; rappelée, elle garde son rayon');
  assert.match(html, /var r = boChoixR >= 0 \? shopCategories\[boChoixR\] : null;/,
    'sans choix, pas d\'article courant');
  assert.match(html, /Ouvrez un rayon dans la colonne de gauche\./, 'et la fiche le dit');
});

test('un dossier se replie quand on le rappuie, sans vider la fiche', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  // Le dossier ouvert se referme ; un autre s'ouvre ; un article se choisit.
  assert.match(html, /\} else if \(r === boRubrique\) \{[\s\S]{0,120}boRubrique = -1;/,
    'rappuyer sur le dossier ouvert le referme');
  assert.match(html, /boRubrique = -1;\s*\/\/ \(la fiche reste, elle\)/,
    'et la fiche reste affichée');
  // Deux états distincts : le dossier déplié et l'article montré.
  assert.match(html, /var boChoixR = -1;/, 'la fiche a sa propre rubrique');
  assert.match(html, /function boArticleCourant\(\) \{\s*var r = boChoixR >= 0 \? shopCategories\[boChoixR\] : null;/,
    'la fiche lit boChoixR, pas le dossier déplié');
  // L'état est annoncé aux lecteurs d'écran.
  assert.match(html, /aria-expanded="' \+ \(ouverte \? "true" : "false"\)/,
    'le dossier dit s\'il est déplié');
});

test('le feutre multicolore se montre en arc-en-ciel franc', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  const arc = /it\.feutre === 17\s*\? "linear-gradient\(135deg,([^"]+)\)"/.exec(html);
  assert.ok(arc, 'son dégradé est écrit en clair');
  assert.equal(arc[1].split(',').length, 7, 'sept couleurs, du rouge au violet');
});

// ── Les accessoires en grille ─────────────────────────────────────────────

test('les accessoires se rangent en deux sous-rayons, affichés en grille', async () => {
  // Un article signé ouvre le rayon maison, à côté de celui d'époque.
  const cree = await fetch(`${BASE}/api/admin/shop`, { method: 'POST', headers: hdr,
    body: JSON.stringify({ id: 700123, name: 'Essai maison', suffix9: '030010106', price: 60, auteur: 'testeur' }) });
  assert.equal(cree.status, 200);
  try {
    const d = await boutique(await inscrire(joueur('gri')));
    assert.deepEqual(d.categories.slice(-2).map((c) => c.cle), ['Accessoires', 'Accessoires maison'],
      'les deux clefs sur lesquelles la page reconnaît ses grilles');
  } finally {
    await fetch(`${BASE}/api/admin/shop/700123`, { method: 'DELETE', headers: hdr });
  }
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  assert.match(html, /var BO_GRILLES = \{ "Accessoires": 1, "Accessoires maison": 1 \};/);
  assert.match(html, /T\("light\.boAccHebdo", "Accessoires hebdomadaires"\)/);
  assert.match(html, /T\("light\.boAccMaison", "Accessoires maison"\)/);
});

test('le sous-dossier vert déroule sa liste juste sous lui, et se replie au second clic', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  const src = html.slice(html.indexOf('  function boNomsArticles('), html.indexOf('    /*\n     * LA COLONNE NE SE REFAIT'));
  const rendre = new Function('T', 'xmlEscape', 'shopCategories', 'boRubrique', 'plie', `
    var boSousPlie = plie, boChoixR = 1, boArticle = 0, box = {}, $ = () => box;
    var boEnGrille = (i) => i === 0 || i === 1, boNomSousRayon = (c) => c.cle;
    ${src}
      return html;
    }
    return renderShopRubriques();`);
  const cats = [{ cle: 'Hebdo', items: [{ name: 'A' }, { name: 'B', owned: true }] },
    { cle: 'Maison', items: [{ name: 'C' }] }, { cle: 'Pass', name: 'Pass', items: [{ name: 'P' }] }];
  // Une liste repliée est dans la page, mais cachée : on ne lit que ce qui se voit.
  const noms = (r, plie) => [...rendre((c, fr) => fr, String, cats, r, !!plie)
    .replace(/<div class="bo-plis"><div>.*?<\/div><\/div>/g, '').matchAll(/<button[^>]*class="bo-(\w+)[^>]*>(?:<img[^>]*><span>)?([^<]*)/g)]
    .map((m) => m[1] + ':' + m[2]);
  assert.deepEqual(noms(0), ['rub:Accessoires', 'sous:Hebdo', 'art:A', 'art:B', 'sous:Maison', 'rub:Pass']);
  assert.deepEqual(noms(1), ['rub:Accessoires', 'sous:Hebdo', 'sous:Maison', 'art:C', 'rub:Pass']);
  assert.deepEqual(noms(0, true), ['rub:Accessoires', 'sous:Hebdo', 'sous:Maison', 'rub:Pass'], 'replié : le dossier rose reste ouvert');
  assert.match(html, /boSousPlie = r === boRubrique && !boSousPlie;/);
  assert.deepEqual(noms(-1), ['rub:Accessoires', 'rub:Pass'], 'dossier replié : rien dessous');
});

test('la carte d\'un accessoire : la bouille dans son cadre, son nom dessous, rien d\'autre', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  const src = /function renderShopGrille\(box\) \{[\s\S]*?\n  \}/.exec(html)[0];
  assert.match(src, /class="bo-carte-img">' \+ boApercu\(it\) \+ '<\/span>'\s*\n\s*\+ '<span class="bo-carte-nom">' \+ xmlEscape\(it\.name\) \+ '<\/span><\/button><\/div>'/);
  assert.doesNotMatch(html, /bo-caddie|boCartePied/, 'l\'achat se fait sur la fiche');
});

test('l\'inventaire dit qu\'un accessoire se revend à moitié prix', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.js'), 'utf8');
  const src = /function alerteDossier\(uid, entrees, tirage\) \{[\s\S]*?\n  \}/.exec(js)[0];
  const alerte = new Function('T', src + '; return alerteDossier;')((cle, fr) => fr);
  const quatre = [1, 2, 3, 4].map(() => ({ type: 'bouille', desc: ['x', ''] }));
  assert.match(alerte('inv_accessories', quatre), /moitié de son prix en double-cliquant dessus/);
  // La phrase promet la moitié : le serveur doit rendre la moitié.
  assert.match(fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'), /const REVENTE_PART = 0\.5;/);
});

test('le reflet du feutre passe au-dessus de sa couleur, et le bas du fût est plus sombre', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  const apercu = /return '<span class="bo-feutre">'[\s\S]*?<\/span>';/.exec(html)[0];
  const rangs = ['feutre_corps', 'class="teinte"', 'class="teinte ombre"', 'feutre_reflet'].map((x) => apercu.indexOf(x));
  assert.ok(rangs.every((r, i) => r > (i ? rangs[i - 1] : -1)), 'corps, couleur, ombre, reflet : ' + rangs);
  const src = /function boOmbreFeutre\(c\) \{[\s\S]*?\n  \}/.exec(html)[0];
  const ombre = new Function(src + '; return boOmbreFeutre;')();
  assert.equal(ombre('#FF6600'), 'rgb(204,51,0)', 'FEMC.setColor : la couleur moins 51');
  assert.equal(ombre('hsl(20 90% 60%)'), 'rgba(0,0,0,.2)');
});

// « Aperçu » sous « Acheter » pour les packs Frutisnake et Swapou, et le
// dossier Incarnations au-dessus d'Accessoires dans l'inventaire du bureau.
test('packs : un aperçu ; inventaire : Incarnations avant Accessoires', async () => {
  const d = await boutique(await inscrire(joueur('apc')));
  const packs = rubrique(d, 'Packs').items;
  for (const it of packs) {
    assert.match(it.apercu || '', /^\/fb\/boutique\/apercu_(frutisnake|swapou)\.webp$/, it.name + ' a son aperçu');
    assert.ok(fs.existsSync(path.join(ROOT, 'public', it.apercu)));
  }
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  assert.match(html, /class="bo-acheter bo-apercu" id="bo-apercu"/);
  assert.match(html, /function boMontrerApercu\(it\)/);
  // Plusieurs captures : les triangles rouges de la roue, l'un vers l'arrière, l'autre vers l'avant.
  assert.match(html, /\.ap-fl\.gauche \{[^}]*mandalaGauche_up\.svg/);
  assert.match(html, /\.ap-fl\.droite \{[^}]*mandalaDroite_up\.svg/);
  for (const it of packs) assert.equal(it.apercus, undefined, it.name + ' : une seule capture, pas de flèches');
  // Sur le bureau : une fenêtre de la boutique (melon en pastille), fermée
  // par sa seule croix — pas de bouton « Fermer ».
  const bureau = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.js'), 'utf8');
  assert.match(bureau, /apercu:\s+\{ panneau: '#ap-panel',[^}]*fruit: 'winShop',[^}]*sansOnglet: true/);
  assert.doesNotMatch(html, /ap-fermer/);
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(srv, /<f u="inv_incarnations" n="Incarnations" t="inventory" \/>\s+<f u="inv_accessories"/);
  assert.match(srv, /`<f u="inv_incarnations" n="Incarnations" t="folder" \/>` \+\s+`<f u="inv_accessories"/);
});
