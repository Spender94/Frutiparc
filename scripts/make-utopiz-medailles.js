#!/usr/bin/env node
/*
 * LES MÉDAILLES D'UTOPIZ, son voyant et sa vignette d'accueil — ce qu'il
 * faut à un jeu qui entre au Challenge.
 *
 *   node scripts/make-utopiz-medailles.js
 *     → public/fb/medal_{gold,silver,bronze}_utopiz.png   (les podiums, la fiche d'un joueur)
 *     → public/fb/voyant_utopiz.png                       (« joue à… », les listes du light)
 *     → public/images/m/utopiz.webp                       (l'accueil du téléphone)
 *
 * Utopiz n'est jamais sorti : awards.swf n'a pas d'image pour lui (MiniCorridor
 * et Zibal y avaient la leur, qu'on n'a eu qu'à photographier —
 * scripts/extract-medailles-pilotes.js). Rien n'est pourtant inventé ici :
 *
 *   · LES MÉDAILLES sont le JETON VIERGE d'awards.swf (public/fb/medal_<métal>.svg,
 *     sorti par scripts/extract-medailles-vierges.js), posé sur le disque vert
 *     du bureau exactement comme ses voisines (103 px, le jeton de 98 px en
 *     haut à gauche, le vert décalé de deux pixels en bas à droite), et GRAVÉ
 *     comme elles : le dessin en clair, cerné du ton sombre du métal (les deux
 *     bouts de ses propres dégradés). La gravure est une pile de trois blocs —
 *     la tour du jeu —, et le tir de son canon ;
 *   · LE VOYANT est une petite tour faite des dessins du jeu (un mur, un canon
 *     orange : public/utopiz/assets/, du fichier du graphiste de Motion Twin),
 *     la même que sur la jaquette du disque (scripts/make-utopiz-jaquette.js),
 *     sur une pastille du bleu de ses boutons ;
 *   · LA VIGNETTE D'ACCUEIL est une vue du jeu, recomposée avec ses dessins :
 *     son ciel, ses collines, deux tours face à face — l'orange, la bleue.
 *
 * Il faut Playwright et son Chromium (celui des tests) : tout se compose sur
 * une toile de navigateur.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const RACINE = path.resolve(__dirname, '..');
const DESSINS = path.join(RACINE, 'public/utopiz/assets');
const FB = path.join(RACINE, 'public/fb');
const VIGNETTE = path.join(RACINE, 'public/images/m/utopiz.webp');

function chromium() {
  for (const p of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(p).chromium; } catch { /* le suivant */ }
  }
  throw new Error('Playwright introuvable');
}
const donnee = (fichier, type) => `data:${type};base64,` + fs.readFileSync(fichier).toString('base64');
const dessin = (nom) => donnee(path.join(DESSINS, nom), /\.jpg$/.test(nom) ? 'image/jpeg' : /\.webp$/.test(nom) ? 'image/webp' : 'image/png');

/*
 * LA GRAVURE, dans les unités du jeton (son cercle va de -19 à 19 ; le
 * triangle de MiniCorridor tient à peu près dans [-8, 9]). Trois blocs vus de
 * face — des tambours, comme ceux du jeu, la tranche aux bouts arrondis — sur
 * leur socle, et le RAYON du canon du haut qui part vers l'adversaire (le
 * fût seul se lisait comme l'anse d'une tasse). Le trait fait une unité (deux
 * pixels et demi à 103 px), celui du triangle d'à côté.
 */
function gravure(clair, sombre) {
  const trait = `fill="${clair}" stroke="${sombre}" stroke-width="1" stroke-linejoin="round"`;
  const bloc = (y) => `<rect x="-8.6" y="${y}" width="13" height="5.4" rx="2.3" ${trait}/>`;
  return [
    // le socle : une coupe évasée sous la pile
    `<path d="M-11.2 9.6 Q-2.1 12.6 7 9.6 L5.6 8.1 Q-2.1 10.4 -9.8 8.1 Z" ${trait}/>`,
    bloc(2.9), bloc(-2.7), bloc(-8.3),
    // le rayon : trois traits qui filent vers la droite, depuis le bloc du haut
    `<path d="M6.2 -5.6 L11.6 -5.6 M6.9 -7.9 L10.2 -8.9 M6.9 -3.3 L10.2 -2.3" fill="none" stroke="${sombre}" stroke-width="1.1" stroke-linecap="round"/>`,
  ].join('\n    ');
}
// Une médaille entière : le disque vert du bureau, le jeton, la gravure.
function medaille(metal) {
  const svg = fs.readFileSync(path.join(FB, `medal_${metal}.svg`), 'utf8');
  const interieur = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  // Les deux bouts des dégradés du métal : le ton le plus clair (le cœur du
  // jeton), le plus sombre (le bord de l'anneau).
  const tons = [...svg.matchAll(/stop-color="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase());
  if (tons.length < 2) throw new Error(`medal_${metal}.svg : dégradés introuvables`);
  const clarte = (c) => { const n = parseInt(c.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
  tons.sort((a, b) => clarte(b) - clarte(a));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="103" height="103" viewBox="0 0 103 103">
  <circle cx="53.5" cy="53" r="49" fill="#73b01e"/>
  <svg x="2.5" y="2" width="98" height="98" viewBox="-19 -19 38 38">${interieur}
    ${gravure(tons[0], tons[tons.length - 1])}
  </svg>
</svg>`;
}

(async () => {
  const navigateur = await chromium().launch();
  try {
    const page = await navigateur.newPage();
    await page.setContent('<canvas id="c"></canvas>');
    // Charger un dessin dans la page (une image, prête à poser sur la toile).
    await page.evaluate(() => {
      window.charger = (src) => new Promise((ok, non) => { const i = new Image(); i.onload = () => ok(i); i.onerror = non; i.src = src; });
    });
    const ecrire = (fichier, base64) => {
      fs.writeFileSync(fichier, Buffer.from(base64, 'base64'));
      console.log(`${path.relative(RACINE, fichier)} : ${fs.statSync(fichier).size} octets`);
    };

    // ── Les trois médailles ──
    for (const metal of ['gold', 'silver', 'bronze']) {
      const png = await page.evaluate(async (src) => {
        const img = await window.charger(src);
        const c = document.getElementById('c'); c.width = 103; c.height = 103;
        const g = c.getContext('2d');
        g.clearRect(0, 0, 103, 103);
        g.drawImage(img, 0, 0, 103, 103);
        return c.toDataURL('image/png').split(',')[1];
      }, 'data:image/svg+xml;base64,' + Buffer.from(medaille(metal)).toString('base64'));
      ecrire(path.join(FB, `medal_${metal}_utopiz.png`), png);
    }

    // ── Le voyant : un canon orange sur un mur, sur une pastille bleue, 44 px ──
    // (Les blocs sont blancs : nus, ils disparaîtraient sur les listes claires
    // du light — le cas du vaisseau de MiniCorridor, posé sur son vert. Le
    // bleu est celui des boutons du jeu.)
    const voyant = await page.evaluate(async (d) => {
      const [mur, canon] = await Promise.all([d.mur, d.canon].map(window.charger));
      const c = document.getElementById('c'); c.width = 88; c.height = 88;   // double définition, réduite ensuite
      const g = c.getContext('2d');
      g.clearRect(0, 0, 88, 88);
      const bleu = g.createLinearGradient(0, 0, 0, 88);
      bleu.addColorStop(0, '#7fd0ff'); bleu.addColorStop(1, '#2fa8f5');
      g.beginPath(); g.arc(44, 44, 43, 0, Math.PI * 2); g.fillStyle = bleu; g.fill();
      // Un bloc fait 166 × 94, un étage 38 : deux blocs, 132 de haut.
      const e = 70 / 166, h = (94 + 38) * e, x = (88 - 166 * e) / 2, y = (88 - h) / 2 + 2;
      g.drawImage(mur, x, y + 38 * e, 166 * e, 94 * e);
      g.drawImage(canon, x, y, 166 * e, 94 * e);
      const p = document.createElement('canvas'); p.width = 44; p.height = 44;
      const pg = p.getContext('2d');
      pg.imageSmoothingQuality = 'high';
      pg.drawImage(c, 0, 0, 44, 44);
      return p.toDataURL('image/png').split(',')[1];
    }, { mur: dessin('bloc-D-3.png'), canon: dessin('bloc-A-0.png') });
    ecrire(path.join(FB, 'voyant_utopiz.png'), voyant);

    // ── La vignette d'accueil : deux tours face à face, 300 px ──
    const vignette = await page.evaluate(async (d) => {
      const im = {};
      await Promise.all(Object.keys(d).map(async (k) => { im[k] = await window.charger(d[k]); }));
      const c = document.getElementById('c'); c.width = 600; c.height = 600;  // double définition
      const g = c.getContext('2d');
      // Le ciel du jeu (700 × 480), un carré pris au milieu.
      g.drawImage(im.ciel, 110, 0, 480, 480, 0, 0, 600, 600);
      // Les collines au loin, le sol devant (les bandes du décor, 710 de large).
      g.drawImage(im.collines, 0, 0, 710, 262, -40, 300, 680, 251);
      g.drawImage(im.sol, 0, 0, 710, 331, -40, 410, 680, 317);
      // Une tour : le socle, puis les blocs de bas en haut (chacun recouvre le
      // dessus de celui d'en dessous, comme à l'écran).
      const e = 1.12, pas = 38 * e;
      const tour = (cx, base, blocs) => {
        g.drawImage(im.socle, cx - 79 * e, base + 50 * e, 158 * e, 56 * e);
        blocs.forEach((b, i) => g.drawImage(im[b], cx - 83 * e, base - i * pas, 166 * e, 94 * e));
      };
      tour(165, 400, ['D', 'S0', 'A0', 'B0']);
      tour(435, 400, ['A1', 'D', 'S1', 'A1']);
      const p = document.createElement('canvas'); p.width = 300; p.height = 300;
      const pg = p.getContext('2d');
      pg.imageSmoothingQuality = 'high';
      pg.drawImage(c, 0, 0, 300, 300);
      return p.toDataURL('image/webp', 0.88).split(',')[1];
    }, { ciel: dessin('ciel.jpg'), collines: dessin('collines.webp'), sol: dessin('sol.webp'), socle: dessin('socle.png'),
      D: dessin('bloc-D-3.png'), A0: dessin('bloc-A-0.png'), A1: dessin('bloc-A-1.png'),
      S0: dessin('bloc-S-0.png'), S1: dessin('bloc-S-1.png'), B0: dessin('bloc-B-0.png') });
    ecrire(VIGNETTE, vignette);
  } finally {
    await navigateur.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
