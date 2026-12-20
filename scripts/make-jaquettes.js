#!/usr/bin/env node
/*
 * LES JAQUETTES REDESSINÉES DES DISQUES (décembre 2026).
 *
 *   node scripts/make-jaquettes.js [nom…]
 *     sources/jaquettes/<nom>.png → public/frutiz/sprites/disc_jaquette_<nom>.svg
 *     et, pour Corridor et Mini-Fever, leur vignette de l'accueil du téléphone
 *     (public/images/m/<nom>.webp) : le disque entier, contour compris.
 *
 * Les PNG sont les dessins de Sykka, en 512 px : un disque plein, sur fond
 * transparent, SANS contour (c'est l'anneau, disc_anneau_noir.svg, que les
 * clients posent dessous). Ce script ne fait que les mettre au gabarit :
 *
 *   · le centre du disque n'est PAS celui du carré de 61 px : il est en
 *     (0,5 ; -0,5), comme celui de l'anneau et des jaquettes d'époque ;
 *   · bord à 29,5 de rayon, trou à 8,2 (le moyeu de l'anneau y paraît).
 *     La feuille de style rogne encore le bord d'un demi-pixel : contour de 1,5 px.
 *
 * UNE JAQUETTE REMPLACÉE GARDE SON NOM, et /frutiz/sprites est servi
 * « immutable » : incrémenter son numéro dans VERSIONS_JAQUETTE
 * (public/bureau-frutiz.js) ET dans DISCS (public/light.html).
 *
 * Il faut ImageMagick (`magick`), avec WebP.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const RACINE = path.resolve(__dirname, '..');
const SOURCES = path.join(RACINE, 'sources/jaquettes');
const SPRITES = path.join(RACINE, 'public/frutiz/sprites');
// Dans fileIcon.swf, deux étiquettes visent le clip d'une autre : même dessin.
const JUMELLES = { swapou2: ['mele'], kaluga: ['kalugaPreview'] };
const VIGNETTES = ['corridor', 'minifever'];
const COTE = 244;                      // quatre fois les 61 px : net jusqu'au 3×

const magick = (args) => execFileSync('magick', args, { maxBuffer: 64e6 });

// Le cercle (centre, rayon) du bord du disque, aux moindres carrés. Un éclat
// qui dépasse (Swapou) est écarté : on refait le calcul sans les points loin.
function disque(fichier) {
  const [l, h] = magick(['identify', '-format', '%w %h', fichier]).toString().split(' ').map(Number);
  const a = magick([fichier, '-alpha', 'extract', '-depth', '8', 'gray:-']);
  const opaque = (x, y) => x >= 0 && y >= 0 && x < l && y < h && a[Math.floor(y) * l + Math.floor(x)] > 127;
  let pts = [];
  for (let d = 0; d < 360; d++) {
    const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180);
    for (let r = l * 0.72; r > 0; r -= 0.5) {
      if (opaque(l / 2 + r * c, h / 2 + r * s)) { pts.push([l / 2 + r * c, h / 2 + r * s]); break; }
    }
  }
  if (pts.length < 300) throw new Error(path.basename(fichier) + ' : pas de disque');
  const median = pts.map(([x, y]) => Math.hypot(x - l / 2, y - h / 2)).sort((p, q) => p - q)[pts.length >> 1];
  pts = pts.filter(([x, y]) => Math.abs(Math.hypot(x - l / 2, y - h / 2) - median) < 4);
  let cx = l / 2, cy = h / 2, r = median;
  for (let i = 0; i < 60; i++) {
    const ds = pts.map(([x, y]) => Math.hypot(x - cx, y - cy));
    r = ds.reduce((s, d) => s + d, 0) / ds.length;
    const nx = pts.reduce((s, [x], k) => s + x - r * (x - cx) / ds[k], 0) / pts.length;
    const ny = pts.reduce((s, p, k) => s + p[1] - r * (p[1] - cy) / ds[k], 0) / pts.length;
    cx = nx; cy = ny;
  }
  return { cx, cy, r };
}

function jaquette(nom) {
  const source = path.join(SOURCES, nom + '.png');
  const { cx, cy, r } = disque(source);
  const c = Math.round(2 * r);
  const webp = magick([source, '-crop', `${c}x${c}+${Math.round(cx - r)}+${Math.round(cy - r)}`, '+repage',
    '-filter', 'Lanczos', '-resize', `${COTE}x${COTE}!`, '-strip', '-quality', '90', 'webp:-']);
  // Le dessin est posé à 30,04 de rayon : un rien plus grand que sa découpe.
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30.5 -30.5 61 61" width="61" height="61">\n'
    + '<defs><mask id="disque" maskUnits="userSpaceOnUse" x="-30.5" y="-30.5" width="61" height="61">'
    + '<circle cx="0.5" cy="-0.5" r="29.5" fill="#fff"/><circle cx="0.5" cy="-0.5" r="8.2" fill="#000"/></mask></defs>\n'
    + '<g mask="url(#disque)"><g transform="translate(0.5 -0.5) scale(0.985)"><image x="-30.5" y="-30.5" width="61" height="61" href="data:image/webp;base64,'
    + webp.toString('base64') + '"/></g></g>\n</svg>\n';
  for (const n of [nom, ...(JUMELLES[nom] || [])]) {
    fs.writeFileSync(path.join(SPRITES, `disc_jaquette_${n}.svg`), svg);
    console.log(`disc_jaquette_${n}.svg : ${svg.length} octets (disque ${cx.toFixed(1)}, ${cy.toFixed(1)}, rayon ${r.toFixed(1)})`);
  }
}

// Le disque entier en 300 px : contour noir (30,5), dessin (29), moyeu (8,2), trou (5).
function vignette(nom) {
  const source = path.join(SOURCES, nom + '.png');
  const { cx, cy, r } = disque(source);
  const c = Math.round(2 * r), u = 150 / 30.5, M = 149.5;
  const rond = (rayon) => `circle ${M},${M} ${M},${(M - rayon * u).toFixed(2)}`;
  const sortie = path.join(RACINE, 'public/images/m', nom + '.webp');
  const d = Math.round(2 * 30.04 * u);
  magick(['(', source, '-crop', `${c}x${c}+${Math.round(cx - r)}+${Math.round(cy - r)}`, '+repage',
    '-filter', 'Lanczos', '-resize', `${d}x${d}!`, '-background', 'black', '-gravity', 'center', '-extent', '300x300', '-alpha', 'off', ')',
    '(', '-size', '300x300', 'xc:black', '-fill', 'white', '-draw', rond(29), '-fill', 'black', '-draw', rond(8.2), ')',
    '-compose', 'Multiply', '-composite',
    '(', '-size', '300x300', 'xc:black', '-fill', 'white', '-draw', rond(30.5), '-fill', 'black', '-draw', rond(5), ')',
    '-alpha', 'off', '-compose', 'CopyOpacity', '-composite', '-strip', '-quality', '88', sortie]);
  console.log(`${path.relative(RACINE, sortie)} : ${fs.statSync(sortie).size} octets`);
}

const tous = fs.readdirSync(SOURCES).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4));
for (const nom of (process.argv.length > 2 ? process.argv.slice(2) : tous)) {
  jaquette(nom);
  if (VIGNETTES.includes(nom)) vignette(nom);
}
