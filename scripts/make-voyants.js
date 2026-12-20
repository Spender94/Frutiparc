#!/usr/bin/env node
/*
 * LES VOYANTS REDESSINÉS : l'icône posée à côté du pseudo d'un joueur en partie.
 *
 *   node scripts/make-voyants.js [nom…]     (ImageMagick requis)
 *
 * sources/voyants/<nom>.png (fond transparent) → public/fb/voyant_<nom>.png,
 * débarrassé de ses marges, centré, en 88 × 88 : l'icône se montre de 14 à
 * 22 px, il en faut donc 66 sur un téléphone à trois points par pixel.
 *
 * /fb est servi « immutable » : après un changement de dessin, monter le numéro
 * du jeu dans VOYANT_VERSION (public/light.html ET public/bureau-frutiz.js).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const RACINE = path.resolve(__dirname, '..');
const SOURCES = path.join(RACINE, 'sources/voyants');
const COTE = '88x88';

const noms = process.argv.length > 2 ? process.argv.slice(2)
  : fs.readdirSync(SOURCES).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4));
for (const nom of noms) {
  const sortie = path.join(RACINE, 'public/fb/voyant_' + nom + '.png');
  execFileSync('magick', [path.join(SOURCES, nom + '.png'), '-trim', '+repage',
    '-filter', 'Lanczos', '-resize', COTE, '-background', 'none', '-gravity', 'center',
    '-extent', COTE, '-strip', 'PNG32:' + sortie]);
  console.log(path.relative(RACINE, sortie) + ' : ' + fs.statSync(sortie).size + ' octets');
}
