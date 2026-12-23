#!/usr/bin/env node
// Sort les VIGNETTES de la boutique (public/swf/shopitem.swf) en PNG, pour que
// le portage light montre les mêmes articles que le bureau.
//
//   node scripts/extract-boutique-pictos.js [capture-boutique.png]
//
// ── D'où elles viennent ──
//
// Un article de boutique porte un picto « <type>,<n> » : le bureau charge
// shopitem.swf, va à l'image du TYPE (la pellicule racine est étiquetée feutre,
// game, pass, item, pack, mini, wallpaper) et fait `gotoAndStop(n)` sur le clip
// qui s'y trouve. Les trois types dont le mobile a besoin :
//
//   · pass,N   → le clip des jeux (mb2, snake3, bkiwi, swapou2, kaluga…) ;
//   · pack,N   → le clip des packs de jeu (mêmes jeux, autre dessin) ;
//   · feutre,N → le porte-feutres, une image par couleur.
//
// On les sort en aplatissant le clip à l'image voulue (scripts/lib/swf-sprites),
// en recomposant les morceaux dans UN SVG, puis en le rendant dans Chrome — les
// dessins d'époque emploient des dégradés qu'un rendu maison approximerait.
//
// LES MASQUES COMPTENT. L'illustration du jeu est posée entière sur la boîte, et
// ce sont des masques qui la coupent au bord de chaque face (avec, dans Swapou,
// des masques dans les masques pour les pupilles). Les dessiner comme des formes
// ordinaires donnait des pass éventrés : l'image débordait sur le mot « PASS »,
// et le carré blanc du masque passait par-dessus.
//
// Chrome : celui de macOS, sinon /opt/pw-browsers/chromium, ou CHROME=<chemin>.
//
// Les fonds d'écran et les accessoires n'ont rien à faire ici : le fond est déjà
// une image (public/wal/*.jpg), et l'accessoire se voit sur la bouille du joueur.
//
// ── Le dossier rose ──
//
// La colonne des rubriques est une arborescence de main.swf, pas de shopitem :
// son DOSSIER rose ne se trouve donc pas dans ce binaire. On le prend là où il
// est sûr — dans une capture ×2 de la vraie fenêtre — en découpant à la boîte
// des pixels non blancs et en détourant le blanc du fond. Passer la capture en
// argument déclenche cette découpe (sans argument, on ne sort que les pictos).
//
//   node scripts/extract-boutique-pictos.js /chemin/capture-boutique.png
//
// Capture attendue : /legacy en ×2, fenêtre Boutique ouverte en haut à gauche,
// image entière (le dossier du premier rayon tombe alors vers 37,148).

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { ouvrir } = require('./lib/swf-sprites.js');
const { lireTextes } = require('./lib/swf-texte.js');

const RACINE = path.join(__dirname, '..');
const SWF = path.join(RACINE, 'public/swf/shopitem.swf');
const SORTIE = process.env.SORTIE || path.join(RACINE, 'public/fb/boutique');
const TRAVAIL = path.join(RACINE, 'data/boutique-travail');
const TAILLE = 256;
const CHROME = [process.env.CHROME, '/opt/pw-browsers/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((c) => c && fs.existsSync(c));
if (!CHROME) throw new Error('Chrome introuvable : donner son chemin dans CHROME');

// Les images à sortir, par type. Les index sont ceux des pictos du catalogue
// (server.js, SHOP_PACKS) : pass 1..8, pack 12/14, feutre 0..17.
const DEMANDES = [
  { type: 'pass', images: [1, 3, 4, 5, 6, 7, 8] },
  { type: 'pack', images: [12, 14] },
];

// Les feutres, eux, n'ont qu'UN dessin : le clip du porte-feutres ne compte
// qu'une image, et c'est le CODE du SWF qui teinte son calque « col » selon la
// couleur choisie. On sort donc le stylo en QUATRE couches, de bas en haut :
//
//   · corps  : l'ombre portée, le contour et le capuchon ;
//   · teinte : tout le calque « col », qui prend la couleur ;
//   · ombre  : sa seule partie grise (#CCCCCC). `FEMC.setColor` ne peint pas un
//              aplat, il DÉCALE les canaux : le blanc devient la couleur, et ce
//              gris la même couleur moins 51 — le bas du fût, plus sombre ;
//   · reflet : la bande blanche à 50 %, posée PAR-DESSUS la couleur. La laisser
//              avec le corps la cachait sous la teinte.
const FEUTRE = { clip: 'feutre', calqueTeinte: 'col' };

// Le clip posé sur l'image ÉTIQUETÉE `nom` de la pellicule racine.
function clipDuType(chemin, nom) {
  const raw = fs.readFileSync(chemin);
  const b = raw.slice(0, 3).toString('ascii') === 'CWS'
    ? zlib.inflateSync(raw.slice(8)) : raw.slice(8);
  let o = Math.ceil((5 + ((b[0] >> 3) & 0x1f) * 4) / 8) + 4;
  let image = 1, cible = 0, dansLaBonne = false;
  while (o < b.length - 1) {
    const hdr = b.readUInt16LE(o), code = hdr >> 6;
    let len = hdr & 0x3f, hs = 2;
    if (len === 0x3f) { len = b.readUInt32LE(o + 2); hs = 6; }
    if (code === 0) break;
    const corps = o + hs;
    if (code === 43) {
      const e = b.indexOf(0, corps);
      dansLaBonne = b.slice(corps, e).toString('latin1') === nom;
    }
    if (code === 26 && dansLaBonne) {
      const flags = b[corps];
      if (flags & 2) cible = b.readUInt16LE(corps + 3);   // HasCharacter
    }
    if (code === 1) { if (dansLaBonne && cible) break; image++; dansLaBonne = false; }
    o += hs + len;
  }
  if (!cible) throw new Error(`aucun clip sur l'image « ${nom} » de shopitem.swf`);
  return cible;
}

fs.mkdirSync(SORTIE, { recursive: true });
fs.mkdirSync(TRAVAIL, { recursive: true });

// LES TITRES. « FRUSION », en haut de la face d'un pack, est du TEXTE figé
// (DefineText), pas une forme : sans `textesEnFormes`, aplatir() le saute et la
// boîte sort sans son titre. On le rend avec les contours de sa fonte.
const r = ouvrir(SWF, { textesEnFormes: true });
const textes = lireTextes(r);
// LE CONTOUR. Le trait gris qui cerne la boîte d'un pass ou d'un pack n'est PAS
// dans le clip : c'est une forme posée sur la pellicule racine, juste SOUS lui
// (la boîte d'une cartouche, elle, porte le sien). Ne sortir que le clip
// donnait des boîtes sans bord. On la ramène dans le repère du clip — l'inverse
// de la matrice qui pose le clip sur la scène — et on la dessine en premier.
function contourDe(clip) {
  for (const [, image] of r.parSprite.get(0)) {
    const i = image.findIndex((p) => p.ch === clip);
    if (i < 1) continue;
    const dessous = image[i - 1], C = image[i].M;
    if (dessous.prof <= 2 || r.estSprite(dessous.ch) || process.env.SANS_CONTOUR) return [];
    const det = C.a * C.d - C.b * C.c;
    const inv = { a: C.d / det, b: -C.b / det, c: -C.c / det, d: C.a / det,
      e: (C.c * C.f - C.d * C.e) / det, f: (C.b * C.e - C.a * C.f) / det };
    return r.aplatir(dessous.ch, r.composer(inv, dessous.M), 1, undefined, '', dessous.cx, null, { n: 0 });
  }
  return [];
}
const cellules = [];
const formes = new Set();
for (const d of DEMANDES) {
  const clip = clipDuType(SWF, d.type);
  const contour = contourDe(clip);
  console.log(`type « ${d.type} » → clip #${clip}` + (contour.length ? `, contour #${contour[0].shape}` : ''));
  for (const n of d.images) {
    const pieces = r.aplatir(clip, r.IDENTITE, 0, n, '', null, null, { n: 0 });
    if (pieces.length) pieces.unshift(...contour);
    if (!pieces.length) { console.log(`  ${d.type},${n} : image vide, ignorée`); continue; }
    for (const p of pieces) formes.add(p.shape);
    cellules.push({ nom: `${d.type}_${n}`, pieces });
  }
}
// Le stylo, couche par couche. `aplatir` nomme le chemin de chaque morceau : le
// calque à teindre est celui qui passe par l'enfant « col ».
{
  const clip = clipDuType(SWF, FEUTRE.clip);
  const pieces = r.aplatir(clip, r.IDENTITE, 0, 1, '', null);
  console.log(`type « feutre » → clip #${clip} (${pieces.length} morceaux)`);
  const teinte = pieces.filter((p) => String(p.chemin || '').split('.').includes(FEUTRE.calqueTeinte));
  if (!teinte.length) throw new Error('calque « col » introuvable dans le porte-feutres');
  // Dans l'ordre des profondeurs : avant le calque, c'est dessous ; après, dessus.
  const corps = pieces.slice(0, pieces.indexOf(teinte[0]));
  const reflet = pieces.slice(pieces.indexOf(teinte[teinte.length - 1]) + 1);
  for (const p of pieces) formes.add(p.shape);
  // Toutes les couches partagent le MÊME cadrage : celui du stylo entier — sinon elles ne se superposeraient plus.
  cellules.push({ nom: 'feutre_corps', pieces: corps, cadreDe: pieces });
  cellules.push({ nom: 'feutre_teinte', pieces: teinte, cadreDe: pieces });
  cellules.push({ nom: 'feutre_ombre', pieces: teinte.map((p) => ({ ...p, seulement: '#cccccc' })), cadreDe: pieces });
  cellules.push({ nom: 'feutre_reflet', pieces: reflet, cadreDe: pieces });
}
execFileSync(process.execPath,
  [path.join(__dirname, 'extract-swf-shapes.js'), SWF, TRAVAIL,
    ...[...formes].filter((id) => !textes.statiques.has(id)).map(String)],
  { encoding: 'utf8' });
// Un texte se range comme une forme : même nom de fichier, même cadre.
for (const id of formes) {
  if (textes.statiques.has(id)) fs.writeFileSync(path.join(TRAVAIL, 'shape' + id + '.svg'), textes.svgStatique(id), 'utf8');
}

const cadre = (sh) => {
  const t = fs.readFileSync(path.join(TRAVAIL, 'shape' + sh + '.svg'), 'utf8');
  const m = /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(t);
  return { x: +m[1], y: +m[2], w: +m[3], h: +m[4] };
};

// Un picto = un SVG. Chaque morceau garde sa matrice ; ses identifiants de
// dégradé sont préfixés, puisque toutes les formes partagent le même document.
let compteur = 0;
const matrice = (pc) => [pc.M.a, pc.M.b, pc.M.c, pc.M.d, pc.M.e / 20, pc.M.f / 20].join(' ');
function dessiner(pc) {
  const pre = 'p' + (++compteur) + '_';
  const corps = fs.readFileSync(path.join(TRAVAIL, 'shape' + pc.shape + '.svg'), 'utf8')
    // `seulement` : ne garder que les aplats de cette couleur.
    .replace(/<path[^>]*>/g, (p) => (!pc.seulement || p.includes(`fill="${pc.seulement}"`) ? p : ''))
    .replace(/^[\s\S]*?<svg[^>]*>/, '').replace('</svg>', '')
    .replace(/id="/g, 'id="' + pre).replace(/url\(#/g, 'url(#' + pre)
    .replace(/href="#/g, 'href="#' + pre);
  // La teinte posée dans le SWF : la face avant d'un pass est 10 % plus sombre
  // que son côté.
  const c = pc.cx;
  const filtre = c ? `<filter id="${pre}cx" color-interpolation-filters="sRGB" x="-10%" y="-10%" width="120%" height="120%">`
    + `<feColorMatrix values="${c.mr / 256} 0 0 0 ${c.ar / 255} 0 ${c.mv / 256} 0 0 ${c.av / 255} `
    + `0 0 ${c.mb / 256} 0 ${c.ab / 255} 0 0 0 ${c.ma / 256} ${c.aa / 255}"/></filter>` : '';
  return `${filtre}<g transform="matrix(${matrice(pc)})"${c ? ` filter="url(#${pre}cx)"` : ''}>${corps}</g>`;
}
function composerSvg(c, taille) {
  // Cadré sur ce qui se voit : ni les masques, ni ce qu'ils coupent.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pc of (c.cadreDe || c.pieces)) {
    if (pc.sousMasque || pc.masqueParent) continue;
    const b = cadre(pc.shape);
    for (const [cx, cy] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) {
      const X = pc.M.a * cx + pc.M.c * cy + pc.M.e / 20;
      const Y = pc.M.b * cx + pc.M.d * cy + pc.M.f / 20;
      x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
    }
  }
  const masques = new Map();
  const parents = new Map();
  let dessin = '';
  // Découper un morceau, c'est le passer par son masque, puis par celui qui
  // contient ce masque, et ainsi de suite.
  const decouper = (svg, num) => {
    for (let n = num; n; n = parents.get(n)) svg = `<g mask="url(#masque${n})">${svg}</g>`;
    return svg;
  };
  for (const pc of c.pieces) {
    if (pc.masque) {
      masques.set(pc.numeroMasque, (masques.get(pc.numeroMasque) || '') + dessiner({ ...pc, cx: null }));
      parents.set(pc.numeroMasque, pc.masqueParent);
    } else dessin += decouper(dessiner(pc), pc.sousMasque);
  }
  const defs = [...masques].map(([n, d]) => `<mask id="masque${n}" style="mask-type:alpha" `
    + `maskUnits="userSpaceOnUse" x="-500" y="-500" width="1000" height="1000">${d}</mask>`).join('');
  // 3 % d'air de chaque côté ; preserveAspectRatio centre le dessin.
  const cote = Math.max(x1 - x0, y1 - y0) / 0.94;
  if (process.env.CADRES) console.log('cadre', c.nom, (x0 + x1) / 2, (y0 + y1) / 2, cote);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${taille}" height="${taille}" viewBox="`
    + `${(x0 + x1 - cote) / 2} ${(y0 + y1 - cote) / 2} ${cote} ${cote}"><defs>${defs}</defs>${dessin}</svg>`;
}
for (const c of cellules) {
  const page = path.join(TRAVAIL, c.nom + '.html');
  fs.writeFileSync(page, '<!doctype html><body style="margin:0;background:transparent">'
    + composerSvg(c, TAILLE).replace('<svg ', '<svg style="display:block" '));
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
    '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000',
    '--user-data-dir=' + path.join(TRAVAIL, 'profil-chrome'), `--window-size=${TAILLE},${TAILLE}`,
    '--screenshot=' + path.join(SORTIE, c.nom + '.png'), 'file://' + page], { stdio: 'ignore' });
  console.log(c.nom + '.png');
}

// Les morceaux de fenêtre, eux, se découpent dans une capture (Playwright).
const CAPTURE = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (CAPTURE && !fs.existsSync(CAPTURE)) throw new Error('capture introuvable : ' + CAPTURE);

const rendu = path.join(TRAVAIL, 'rendu.js');
fs.writeFileSync(rendu, `
const { chromium } = require(${JSON.stringify(process.env.PLAYWRIGHT_DIR || path.join(RACINE, 'node_modules/playwright'))});
const fs = require('fs');
const SORTIE = ${JSON.stringify(SORTIE)};
const CAPTURE = ${JSON.stringify(CAPTURE)};
// Ce qu'on découpe dans la capture ×2, et où : le dossier du PREMIER rayon, et
// l'icône que la barre de titre pose devant « Boutique ».
const DECOUPES = [
  { nom: 'dossier', x: 37, y: 146, w: 46, h: 40 },
  { nom: 'icone', x: 32, y: 49, w: 26, h: 30 },
];
(async () => {
  const nav = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const page = await nav.newPage({ viewport: { width: 200, height: 200 } });
  // Les morceaux de la fenêtre elle-même — le dossier rose des rubriques et
  // l'icône de la barre de titre —, découpés dans la capture du bureau. Le fond
  // est blanc : on le rend transparent, et on dé-multiplie ce blanc pour que le
  // dessin antialiasé garde sa teinte sur n'importe quel fond.
  if (CAPTURE) {
    const src64 = 'data:image/png;base64,' + fs.readFileSync(CAPTURE).toString('base64');
    await page.setContent('<img id="cap" src="' + src64 + '">');
    await page.waitForFunction(() => document.getElementById('cap').complete);
    for (const BOITE of DECOUPES) {
    const d = await page.evaluate((B) => {
      const im = document.getElementById('cap');
      const cv = document.createElement('canvas');
      cv.width = im.naturalWidth; cv.height = im.naturalHeight;
      const g2 = cv.getContext('2d');
      g2.drawImage(im, 0, 0);
      const px = g2.getImageData(B.x, B.y, B.w, B.h);
      let x0 = B.w, y0 = B.h, x1 = -1, y1 = -1;
      for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
        const i = (y * B.w + x) * 4;
        if (px.data[i] > 246 && px.data[i + 1] > 246 && px.data[i + 2] > 246) continue;
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      if (x1 < 0) return null;
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      const out = document.createElement('canvas');
      out.width = w; out.height = h;
      const dst = g2.getImageData(B.x + x0, B.y + y0, w, h);
      for (let i = 0; i < dst.data.length; i += 4) {
        const m = Math.min(dst.data[i], dst.data[i + 1], dst.data[i + 2]);
        const a = Math.min(255, Math.round((255 - m) * 255 / 200));
        if (a <= 0) { dst.data[i + 3] = 0; continue; }
        for (let k = 0; k < 3; k++) {
          const v = (dst.data[i + k] - 255 * (1 - a / 255)) / (a / 255);
          dst.data[i + k] = Math.max(0, Math.min(255, Math.round(v)));
        }
        dst.data[i + 3] = a;
      }
      out.getContext('2d').putImageData(dst, 0, 0);
      return { url: out.toDataURL('image/png'), w, h };
    }, BOITE);
    if (!d) console.log(BOITE.nom + ' : rien dans la boîte — capture mal cadrée ?');
    else {
      fs.writeFileSync(SORTIE + '/' + BOITE.nom + '.png', Buffer.from(d.url.split(',')[1], 'base64'));
      console.log(BOITE.nom + '.png — ' + d.w + 'x' + d.h);
    }
    }
  }
  await nav.close();
})();
`);
if (CAPTURE) execFileSync(process.execPath, [rendu], { stdio: 'inherit' });
console.log(`\n${cellules.length} vignettes dans ${SORTIE}`);
