#!/usr/bin/env node
/*
 * LA JAQUETTE DU DISQUE DE MINICORRIDOR, et sa vignette d'accueil.
 *
 *   node scripts/make-corridor-jaquette.js
 *     → public/frutiz/sprites/disc_jaquette_corridor.svg   (le disque, au light)
 *     → public/images/m/corridor.webp                      (l'accueil du téléphone)
 *
 * La bande des jaquettes de fileIcon.swf n'a jamais eu d'image pour Corridor.
 * Celle-ci n'est pas inventée ici : c'est le dessin que l'auteur du remake,
 * Sykka, livre avec son jeu (sources/minicorridor/Corridor.svg — un disque
 * percé, le vaisseau blanc dans son tunnel vert). On ne fait que le mettre au
 * gabarit de ses voisines (scripts/extract-frutiz-explorer.js) : 61 px, centré
 * sur l'origine, l'image en double définition ; le moyeu rouge est celui de
 * l'ANNEAU (disc_anneau_<type>.svg), que les clients posent dessous.
 *
 * Il faut ffmpeg (avec libwebp), comme pour scripts/accueil-mobile-images.js.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const RACINE = path.resolve(__dirname, '..');
const SOURCE = path.join(RACINE, 'sources/minicorridor/Corridor.svg');
const JAQUETTE = path.join(RACINE, 'public/frutiz/sprites/disc_jaquette_corridor.svg');
const VIGNETTE = path.join(RACINE, 'public/images/m/corridor.webp');

// Le fichier d'Inkscape ne contient qu'une image : un PNG, en base64, dont les
// lignes sont séparées par des entités « &#10; ».
const svg = fs.readFileSync(SOURCE, 'utf8');
const m = /xlink:href="data:image\/png;base64,([^"]+)"/.exec(svg);
if (!m) throw new Error('Corridor.svg : image introuvable');
const png = Buffer.from(m[1].replace(/&#10;|\s/g, ''), 'base64');
if (png.slice(1, 4).toString('latin1') !== 'PNG') throw new Error('Corridor.svg : ce n’est pas un PNG');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'corridor-jaquette-'));
try {
  const entree = path.join(tmp, 'source.png');
  fs.writeFileSync(entree, png);
  const ff = (...a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a]);
  // Le dessin ne remplit pas tout à fait son carré : on le ROGNE à son disque
  // (la boîte de ce qui n'est pas transparent), pour qu'il couvre l'anneau
  // comme ses voisines au lieu d'en laisser dépasser un liseré épais.
  const [l, h] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'stream=width,height', '-of', 'csv=p=0', entree]).toString().trim().split(',').map(Number);
  const px = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', entree, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    { maxBuffer: l * h * 4 + 1024 });
  let x0 = l, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    if (px[(y * l + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new Error('Corridor.svg : image vide');
  // Un carré, centré sur le disque.
  const cote = Math.max(x1 - x0 + 1, y1 - y0 + 1);
  const cx = Math.max(0, Math.min(l - cote, Math.round((x0 + x1 + 1 - cote) / 2)));
  const cy = Math.max(0, Math.min(h - cote, Math.round((y0 + y1 + 1 - cote) / 2)));
  const rogne = `crop=${cote}:${cote}:${cx}:${cy}`;
  // Le disque : 122 px (deux fois les 61 de la case), fond transparent gardé.
  const petit = path.join(tmp, 'disque.png');
  ff('-i', entree, '-vf', rogne + ',scale=122:122:flags=lanczos', '-pix_fmt', 'rgba', petit);
  fs.writeFileSync(JAQUETTE,
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30.5 -30.5 61 61" width="61" height="61">\n'
    + '<g transform="matrix(1,0,0,1,0,0)"><image x="-30.5" y="-30.5" width="61" height="61" href="data:image/png;base64,'
    + fs.readFileSync(petit).toString('base64') + '"/></g>\n</svg>\n');
  // La vignette de l'accueil : 300 px, comme les autres (public/images/m/).
  ff('-i', entree, '-vf', rogne + ',scale=300:300:flags=lanczos', '-c:v', 'libwebp', '-quality', '88', '-pix_fmt', 'yuva420p', VIGNETTE);
  for (const f of [JAQUETTE, VIGNETTE]) console.log(`${path.relative(RACINE, f)} : ${fs.statSync(f).size} octets`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
