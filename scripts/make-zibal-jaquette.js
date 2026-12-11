#!/usr/bin/env node
/*
 * LA JAQUETTE DU DISQUE DE ZIBAL (light seulement).
 *
 *   node scripts/make-zibal-jaquette.js
 *     → public/frutiz/sprites/disc_jaquette_zibal.svg
 *
 * Zibal est un jeu de Frutiparc 1 : la bande des jaquettes de fileIcon.swf
 * (dix-sept étiquettes) ne lui en a jamais gardé. On ne l'invente pas de
 * toutes pièces pour autant — elle est COMPOSÉE des dessins du jeu, ceux que
 * « Zibal 2 » tire du SWF d'origine (public/zibal/assets.js, produit par
 * scripts/zibal-integrer.js) : la tête de Zibal, deux de ses pattes tendues,
 * une pomme, sur le brun de ses grottes.
 *
 * Même gabarit que ses voisines (scripts/extract-frutiz-explorer.js) : un
 * disque de 61 px, centré sur l'origine, percé au milieu — le moyeu rouge est
 * celui de l'ANNEAU (disc_anneau_<type>.svg), posé dessous par les deux
 * clients. Tout est vectoriel : pas de bitmap, pas de navigateur.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RACINE = path.resolve(__dirname, '..');
const SORTIE = path.join(RACINE, 'public/frutiz/sprites/disc_jaquette_zibal.svg');

// Les dessins du jeu : assets.js pose `window.ZIBAL_ASSETS`.
const fenetre = {};
vm.runInNewContext(fs.readFileSync(path.join(RACINE, 'public/zibal/assets.js'), 'utf8'), { window: fenetre });
const A = fenetre.ZIBAL_ASSETS;
if (!A || !A.head || !A.fruits) throw new Error('public/zibal/assets.js : dessins introuvables (lancer scripts/zibal-integrer.js)');

// Le contenu d'un <svg> du jeu (ses <defs> et ses tracés), sans l'enveloppe.
// Les identifiants de dégradés sont préfixés : deux dessins ne se marchent pas dessus.
function dedans(svg, prefixe) {
  const m = /<svg[^>]*>([\s\S]*)<\/svg>\s*$/.exec(svg);
  if (!m) throw new Error('dessin illisible');
  return m[1].replace(/id="([^"]+)"/g, `id="${prefixe}$1"`).replace(/url\(#([^)]+)\)/g, `url(#${prefixe}$1)`)
    .replace(/xlink:href="#([^"]+)"/g, `xlink:href="#${prefixe}$1"`).replace(/ href="#([^"]+)"/g, ` href="#${prefixe}$1"`);
}

const tete = dedans(A.head.svg, 'zt-');
const pomme = dedans(A.fruits[0].svg, 'zp-');

// Zibal en haut à gauche, pendu par deux pattes ; la pomme en bas à droite.
const ZX = -13, ZY = -9, ZE = 1.08;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="-30.5 -30.5 61 61" width="61" height="61">
<defs>
<mask id="zd"><circle r="30.5" fill="#fff"/><circle r="7.6" fill="#000"/></mask>
<radialGradient id="zf" cx="0" cy="0" r="30.5" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#4a3d1c"/><stop offset="1" stop-color="#2a2210"/></radialGradient>
</defs>
<g mask="url(#zd)">
<rect x="-30.5" y="-30.5" width="61" height="61" fill="url(#zf)"/>
<path d="M-31 -31 H31 V-17 Q22 -13 15 -19 Q7 -25 -2 -22 Q-12 -19 -20 -24 Q-26 -27 -31 -22 Z" fill="#b89a52" stroke="#7d6730" stroke-width="1.2"/>
<path d="M-31 31 V14 Q-24 9 -17 14 Q-9 20 -1 17 Q8 13 16 19 Q24 24 31 18 V31 Z" fill="#b89a52" stroke="#7d6730" stroke-width="1.2"/>
<path d="M-31 15 Q-24 9.5 -17 14.5 Q-12 18 -7 18.5 L-8 21 Q-14 21 -19 17.5 Q-25 13.5 -31 18.5 Z" fill="#73b134"/>
<path d="M${ZX + 3} ${ZY - 6} L11 -19.5 M${ZX - 4} ${ZY - 6} L-17 -22.5" stroke="#ff9900" stroke-width="1.5" stroke-linecap="round" fill="none"/>
<circle cx="11" cy="-19.5" r="1.6" fill="#ff9900"/><circle cx="-17" cy="-22.5" r="1.6" fill="#ff9900"/>
<g transform="translate(${ZX} ${ZY}) scale(${ZE})">${tete}</g>
<g transform="translate(16.5 8.5) scale(0.5)">${pomme}</g>
</g>
</svg>
`;
fs.writeFileSync(SORTIE, svg);
console.log(`${path.relative(RACINE, SORTIE)} : ${svg.length} octets`);
