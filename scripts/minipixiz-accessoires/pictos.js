#!/usr/bin/env node
'use strict';
/*
 * LES PICTOS DES ACCESSOIRES DE FÉES — l'icône du sac, au format des pictos.
 *
 *   node scripts/minipixiz-accessoires/pictos.js   (après generer.js)
 *     → public/minipixiz/pictos/<cle>.png          40 × 40, fond transparent
 *
 * Les pictos d'époque de Mini-Pixiz font 40 × 40 (Games/miniTroll/bmp/titems) :
 * ceux-ci aussi, pour tenir dans les mêmes rangées au forum et à l'inventaire.
 * En PNG plutôt qu'en SVG : l'icône de la couronne pèse 160 Ko, et un picto se
 * poste dix fois sur une page.
 */
const fs = require('fs');
const path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const PUB = path.join(__dirname, '../../public/minipixiz');
const SORTIE = path.join(PUB, 'pictos');
const { CATALOGUE } = require(path.join(PUB, 'accessoires.js'));
const COTE = 40;

(async () => {
  fs.mkdirSync(SORTIE, { recursive: true });
  const nav = await chromium.launch();
  const page = await nav.newPage({ viewport: { width: COTE, height: COTE } });
  for (const a of CATALOGUE) {
    const svg = fs.readFileSync(path.join(PUB, 'sprites/acc', a.type + '-icone.svg'));
    await page.setContent('<body style="margin:0"><img style="display:block;width:100vw;height:100vh;object-fit:contain"'
      + ' src="data:image/svg+xml;base64,' + svg.toString('base64') + '">');
    await page.waitForFunction(() => document.images[0].complete && document.images[0].naturalWidth > 0);
    const f = path.join(SORTIE, a.cle + '.png');
    await page.screenshot({ path: f, omitBackground: true });
    console.log(path.relative(process.cwd(), f), fs.statSync(f).size + ' o');
  }
  await nav.close();
})();
