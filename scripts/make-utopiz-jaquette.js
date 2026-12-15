#!/usr/bin/env node
/*
 * LA JAQUETTE DU DISQUE D'UTOPIZ.
 *
 *   node scripts/make-utopiz-jaquette.js
 *     → public/frutiz/sprites/disc_jaquette_utopiz.svg   (le disque, au light)
 *
 * Utopiz n'est jamais sorti : il n'a pas eu de jaquette. Celle-ci est
 * COMPOSÉE avec les dessins du jeu (public/utopiz/assets/, tirés du fichier du
 * graphiste de Motion Twin — sources/utopiz/NOTES.md) : un bout de son ciel,
 * et une petite tour sur son socle — un mur, un canon orange. Rien n'y est
 * redessiné.
 *
 * Elle est au gabarit de ses voisines (scripts/extract-frutiz-explorer.js) :
 * 61 px, centrée sur l'origine, l'image en double définition ; le moyeu rouge
 * est celui de l'ANNEAU (disc_anneau_<type>.svg), que les clients posent
 * dessous — d'où le trou au centre.
 *
 * Il faut Playwright et son Chromium (celui des tests) : la composition se
 * fait sur une toile de navigateur.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const RACINE = path.resolve(__dirname, '..');
const DESSINS = path.join(RACINE, 'public/utopiz/assets');
const JAQUETTE = path.join(RACINE, 'public/frutiz/sprites/disc_jaquette_utopiz.svg');

function chromium() {
  for (const p of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(p).chromium; } catch { /* le suivant */ }
  }
  throw new Error('Playwright introuvable');
}
const donnee = (nom, type) => `data:${type};base64,` + fs.readFileSync(path.join(DESSINS, nom)).toString('base64');

(async () => {
  const navigateur = await chromium().launch();
  try {
    const page = await navigateur.newPage();
    await page.setContent('<canvas id="c" width="122" height="122"></canvas>');
    const png = await page.evaluate(async (d) => {
      const charger = (src) => new Promise((ok, non) => { const i = new Image(); i.onload = () => ok(i); i.onerror = non; i.src = src; });
      const [ciel, socle, mur, canon] = await Promise.all([d.ciel, d.socle, d.mur, d.canon].map(charger));
      const c = document.getElementById('c'), g = c.getContext('2d');
      const C = 61, R = 59.5;
      // Le disque : tout ce qui suit est rogné à son cercle.
      g.save();
      g.beginPath(); g.arc(C, C, R, 0, Math.PI * 2); g.clip();
      g.drawImage(ciel, 120, 60, 360, 360, 0, 0, 122, 122);
      // La tour, à 62 % : le socle, un mur, un canon (38 px d'un étage au suivant).
      const e = 0.62, x = C - 83 * e, y0 = 73;
      g.drawImage(socle, C - 79 * e, y0 + 50 * e, 158 * e, 56 * e);
      g.drawImage(mur, x, y0, 166 * e, 94 * e);
      g.drawImage(canon, x, y0 - 38 * e, 166 * e, 94 * e);
      g.restore();
      // Un liseré clair, comme une tranche de disque.
      g.beginPath(); g.arc(C, C, R, 0, Math.PI * 2);
      g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.75)'; g.stroke();
      // Le trou du moyeu : l'anneau du client y paraît.
      g.globalCompositeOperation = 'destination-out';
      g.beginPath(); g.arc(C, C, 13, 0, Math.PI * 2); g.fill();
      return c.toDataURL('image/png').split(',')[1];
    }, { ciel: donnee('ciel.jpg', 'image/jpeg'), socle: donnee('socle.png', 'image/png'), mur: donnee('bloc-D-3.png', 'image/png'), canon: donnee('bloc-A-0.png', 'image/png') });
    fs.writeFileSync(JAQUETTE,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30.5 -30.5 61 61" width="61" height="61">\n'
      + '<g transform="matrix(1,0,0,1,0,0)"><image x="-30.5" y="-30.5" width="61" height="61" href="data:image/png;base64,' + png + '"/></g>\n</svg>\n');
    console.log(`${path.relative(RACINE, JAQUETTE)} : ${fs.statSync(JAQUETTE).size} octets`);
  } finally {
    await navigateur.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
