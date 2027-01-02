#!/usr/bin/env node
'use strict';
/*
 * LE PICTO DE SIROCCO — un écusson, comme ceux des cinq écuries.
 *
 *   node scripts/bkiwi-sirocco/picto.js
 *     → public/bkiwi/pictos/sirocco.png            40 × 40, coins transparents
 *
 * Burning Kiwi a trois familles de pictos : les bolides vus de dessus, les
 * coupes, et les écussons d'écurie (Games/burningKiwi/forum/team*.gif). Un
 * circuit n'est ni une voiture ni un trophée : il a son écusson. La charpente
 * est donc la leur, relevée au pixel — le carré arrondi et son liseré, le
 * reflet blanc en équerre en haut à gauche, l'étincelle de six pixels en bas à
 * droite, l'emblème cerné de blanc, le nom en capitales au pied.
 *
 * L'emblème dit le circuit : la crête de la dune dessine le S du nom, le soleil
 * est le kiwi de l'écusson KiwiX (mêmes verts), et la volute est le vent. Le
 * turquoise est celui des scarabées du décor ; aucune écurie ne le porte.
 *
 * LES LETTRES SONT CALÉES SUR LA GRILLE. À cette taille un trait de 1,5 pixel
 * posé entre deux colonnes devient une bouillie : chaque lettre part d'un pixel
 * entier (d'un demi pour les O, dont le creux en fait deux).
 *
 * On peint en 640 et l'on réduit par MOYENNE de blocs de 16 : c'est le rendu
 * des originaux, sans le renforcement de contour d'une réduction plus savante.
 */
const fs = require('fs');
const path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const SORTIE = path.join(__dirname, '../../public/bkiwi/pictos/sirocco.png');
const COTE = 40, FOIS = 16;

const C = {
  fond: '#3aa6b8', bord: '#2c97aa', lisere: '#3f9fb0',
  sable: '#ffdf9c', versant: '#b3662a', encre: '#3c1a05',
  kiwi: '#a5e22a', coeur: '#d9f78c', pepins: '#4e8a10',
};

/** La charpente commune aux écussons ; `dedans` est l'emblème. */
const ecusson = (dedans) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
<defs><clipPath id="c"><rect x="1" y="1" width="38" height="38" rx="3.4"/></clipPath>
<linearGradient id="h"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="v" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<rect width="40" height="40" rx="4.4" fill="${C.lisere}" fill-opacity=".62"/>
<rect x="1" y="1" width="38" height="38" rx="3.4" fill="${C.bord}"/>
<rect x="2" y="2" width="36" height="36" rx="2.4" fill="${C.fond}"/>
<g clip-path="url(#c)">${dedans}</g>
<path d="M4 2H30V3H8.2L6.4 4.4L4.6 7V4Z" fill="url(#h)"/>
<path d="M2 4L4 2H7.6L6 4L4.4 6.4L3 13V24H2Z" fill="url(#v)"/>
<path d="M36 35h2v2h-1v1h-3v-2h2z" fill="#fff"/></svg>`;

const soleil = (x, y, r) => {
  let g = `<circle cx="${x}" cy="${y}" r="${r + 1}" fill="#fff"/><circle cx="${x}" cy="${y}" r="${r}" fill="${C.kiwi}"/>`
    + `<circle cx="${x}" cy="${y}" r="${r * 0.25}" fill="${C.coeur}"/>`;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + 0.39;
    g += `<circle cx="${x + Math.cos(a) * r * 0.44}" cy="${y + Math.sin(a) * r * 0.44}" r="${r * 0.13}" fill="${C.pepins}"/>`;
  }
  return g;
};

// La dune : son profil, puis le versant à l'ombre, que la crête borde d'un S.
const PROFIL = 'M-1 27.5C5 27 9 24.5 12.5 20.5C15.5 17 18 13.4 23 11.8C26.5 16.5 31 22.5 41 25V41H-1Z';
const CRETE = 'M23 11.8C16.6 15.4 16.8 19.6 21.8 22C27.6 24.8 28.8 28.6 20 33C15 35.6 11 38 9 41';
const dune = `<path d="${PROFIL}" fill="#fff" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>
<path d="${PROFIL}" fill="${C.sable}"/><path d="${CRETE}H41V25C31 22.5 26.5 16.5 23 11.8Z" fill="${C.versant}"/>`;

const vent = `<g fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round">
<path d="M24.6 8.75H31.7A2.45 2.45 0 1 0 29.4 5.5"/><path d="M28 11.75H35.6"/><path d="M31 14.75H34.6"/></g>`;

const LETTRES = {
  S: 'M3.5 .75H1.6Q.75 .75 .75 1.7T1.6 3H2.1Q2.95 3 2.95 4.1T2.1 5.25H.2',
  I: 'M.75 0V6',
  R: 'M.75 6V.75H2.2Q3.1 .75 3.1 1.9T2.2 3.1H.75M2.1 3L3.3 6',
  O: 'M2 .75Q3.25 .75 3.25 3T2 5.25T.75 3T2 .75Z',
  C: 'M3.3 .75H2Q.75 .75 .75 3T2 5.25H3.3',
};
const DEPARTS = [4, 8, 10, 14.5, 19, 23, 27.5];
const nom = (() => {
  const g = [...'SIROCCO'].map((l, i) => `<path transform="translate(${DEPARTS[i]} 30)" d="${LETTRES[l]}"/>`).join('');
  return `<g fill="none" stroke="#fff" stroke-width="3.5" stroke-linejoin="round">${g}</g>`
    + `<g fill="none" stroke="${C.encre}" stroke-width="1.5">${g}</g>`;
})();

const SVG = ecusson(soleil(13, 12.6, 6.4) + dune + vent + nom);

(async () => {
  const nav = await chromium.launch();
  const page = await nav.newPage();
  const b64 = await page.evaluate(async ({ svg, cote, fois }) => {
    const G = cote * fois;
    const im = new Image();
    im.src = 'data:image/svg+xml;base64,' + btoa(svg.replace('<svg ', `<svg width="${G}" height="${G}" `));
    await im.decode();
    const toile = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
    const grand = toile(G).getContext('2d'), petit = toile(cote).getContext('2d');
    grand.drawImage(im, 0, 0, G, G);
    const src = grand.getImageData(0, 0, G, G).data, out = petit.createImageData(cote, cote);
    for (let y = 0; y < cote; y++) for (let x = 0; x < cote; x++) {
      let r = 0, v = 0, b = 0, a = 0;
      for (let j = 0; j < fois; j++) for (let i = 0; i < fois; i++) {
        const k = ((y * fois + j) * G + x * fois + i) * 4, al = src[k + 3];
        r += src[k] * al; v += src[k + 1] * al; b += src[k + 2] * al; a += al;
      }
      const k = (y * cote + x) * 4;
      if (a) { out.data[k] = r / a; out.data[k + 1] = v / a; out.data[k + 2] = b / a; }
      out.data[k + 3] = a / (fois * fois);
    }
    petit.putImageData(out, 0, 0);
    return petit.canvas.toDataURL('image/png').split(',')[1];
  }, { svg: SVG, cote: COTE, fois: FOIS });
  await nav.close();
  fs.mkdirSync(path.dirname(SORTIE), { recursive: true });
  fs.writeFileSync(SORTIE, Buffer.from(b64, 'base64'));
  console.log(path.relative(process.cwd(), SORTIE), fs.statSync(SORTIE).size + ' o');
})();
