#!/usr/bin/env node
/*
 * LES ANIMATIONS D'UTOPIZ, tirées du SWF du prototype.
 *
 *   node scripts/utopiz-animations.js
 *     → public/utopiz/assets/construction.png   (le plateau monte, l'hologramme s'allume)
 *     → public/utopiz/assets/effondrement.png   (le bloc se défait en fil de fer)
 *     → public/utopiz/assets/impact.png         (l'éclat d'un tir qui touche)
 *
 * Les images fixes viennent du FLA (scripts/utopiz-dessins.py). Les
 * ANIMATIONS, elles, sont des dessins vectoriels animés à la main dans le
 * scénario de Flash : il n'y a pas d'image à en extraire, il faut les JOUER.
 * On les joue donc avec Ruffle (celui du parc), une image après l'autre, et
 * l'on photographie chacune sur fond transparent.
 *
 * COMMENT ON ISOLE UNE IMAGE. Le SWF du prototype (sources/utopiz/gfx.swf)
 * est une bibliothèque : cinquante-quatre symboles exportés par leur nom, et
 * un scénario principal qui n'est qu'une maquette. Pour chaque image voulue
 * on fabrique un petit SWF : toutes les DÉFINITIONS de l'original, sans son
 * scénario ; puis une seule pose — le symbole, au milieu de la scène, sous le
 * nom « a » — et une action : tellTarget("a") { gotoAndStop(n) }.
 *
 * LE CADRAGE. Dans le SWF, un bloc est son image (166 × 94) centrée sur son
 * origine ; les animations sont dessinées dans le même repère. On découpe
 * donc chaque image à ces 166 × 94 autour de l'origine : la planche se pose
 * EXACTEMENT sur le bloc, sans réglage. Une planche est une bande
 * horizontale, que la feuille de style déroule par crans (steps()).
 *
 * CE QU'ON GARDE. « construction » compte 64 images ; passé la 47e, elle
 * montre un bloc dont la peau clignote entre l'orange et le bleu (le
 * graphiste essayait ses deux couleurs dans le même clip). On s'arrête
 * avant : le plateau, le tube, l'hologramme et l'anneau n'ont pas de couleur,
 * et le vrai bloc prend le relais en fondu. « collapse » (dix images) est
 * neutre de bout en bout.
 *
 * Il faut Playwright et son Chromium (celui des tests).
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');

const RACINE = path.resolve(__dirname, '..');
const SOURCE = path.join(RACINE, 'sources/utopiz/gfx.swf');
const RUFFLE = path.join(RACINE, 'node_modules/@ruffle-rs/ruffle');
const SORTIE = path.join(RACINE, 'public/utopiz/assets');

// La scène du banc : un carré, l'origine du symbole en (OX, OY).
const COTE = 400, OX = 200, OY = 250;
// Le bloc : 166 × 94, centré sur l'origine.
const BLOC = { l: 166, h: 94 };
const CADRE_BLOC = { x: OX - BLOC.l / 2, y: OY - BLOC.h / 2, width: BLOC.l, height: BLOC.h };

const PLANCHES = [
  // Une image sur trois de la montée (40 images par seconde à l'origine).
  { symbole: 'construction', fichier: 'construction.png', images: [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34, 37, 40, 43, 46], cadre: CADRE_BLOC },
  { symbole: 'collapse', fichier: 'effondrement.png', images: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], cadre: CADRE_BLOC },
  // L'éclat est dessiné à droite de l'origine (au bout d'un rayon) : on le
  // découpe à sa boîte, l'écran le centre sur le point touché.
  { symbole: 'impact', fichier: 'impact.png', images: [1], cadre: { x: OX + 9, y: OY - 40, width: 74, height: 94 } },
];

// ── Le SWF d'origine : ses définitions, ses symboles exportés ───────────────
function lireSwf(fichier) {
  const brut = fs.readFileSync(fichier);
  const corps = brut.slice(0, 3).toString('latin1') === 'CWS' ? zlib.inflateSync(brut.slice(8)) : brut.slice(8);
  // L'en-tête : un rectangle (cinq bits disent sa taille), la cadence, le nombre d'images.
  let o = Math.ceil((5 + 4 * (corps[0] >> 3)) / 8) + 4;
  const definitions = [], exportes = {};
  // Les balises du scénario principal, qu'on laisse de côté : End, ShowFrame,
  // PlaceObject(2,3), RemoveObject(2), DoAction, FrameLabel, SetBackgroundColor,
  // les sons en flux.
  const SCENARIO = new Set([0, 1, 4, 5, 9, 12, 15, 19, 26, 28, 43, 45, 70]);
  while (o < corps.length) {
    const tete = corps.readUInt16LE(o);
    const type = tete >> 6;
    let longueur = tete & 63, debut = 2;
    if (longueur === 63) { longueur = corps.readUInt32LE(o + 2); debut = 6; }
    if (!SCENARIO.has(type)) definitions.push(corps.slice(o, o + debut + longueur));
    if (type === 56) {                                    // ExportAssets : (identifiant, nom)…
      let q = o + debut;
      const n = corps.readUInt16LE(q); q += 2;
      for (let i = 0; i < n; i++) {
        const id = corps.readUInt16LE(q); q += 2;
        let fin = q; while (corps[fin]) fin++;
        exportes[corps.slice(q, fin).toString('latin1')] = id;
        q = fin + 1;
      }
    }
    o += debut + longueur;
    if (type === 0) break;
  }
  return { definitions, exportes };
}

// ── L'écriture d'un SWF minimal ─────────────────────────────────────────────
function balise(type, corps) {
  if (corps.length < 63) {
    const t = Buffer.alloc(2); t.writeUInt16LE((type << 6) | corps.length);
    return Buffer.concat([t, corps]);
  }
  const t = Buffer.alloc(6); t.writeUInt16LE((type << 6) | 63); t.writeUInt32LE(corps.length, 2);
  return Buffer.concat([t, corps]);
}
function bits(chaine) {
  while (chaine.length % 8) chaine += '0';
  return Buffer.from(chaine.match(/.{8}/g).map((x) => parseInt(x, 2)));
}
// MATRIX : une translation seule (en vingtièmes de pixel), sur des entiers signés.
function translation(tx, ty) {
  const n = Math.max(Math.abs(tx), Math.abs(ty)).toString(2).length + 1;
  const signe = (v) => (v < 0 ? 2 ** n + v : v).toString(2).padStart(n, '0');
  return bits('0' + '0' + n.toString(2).padStart(5, '0') + signe(tx) + signe(ty));
}
function rectangle(l, h) {
  const n = Math.max(l, h).toString(2).length + 1;
  return bits(n.toString(2).padStart(5, '0') + [0, l, 0, h].map((v) => v.toString(2).padStart(n, '0')).join(''));
}
function swfIsole(swf, id, image) {
  // PlaceObject2 : un personnage, une matrice, un nom — à la profondeur 1.
  const pose = Buffer.concat([Buffer.from([0x26, 1, 0, id & 255, id >> 8]), translation(OX * 20, OY * 20), Buffer.from('a\0', 'latin1')]);
  // tellTarget("a") { gotoAndStop(image) } ; tellTarget("") ; fin.
  const action = (code, corps) => Buffer.concat([Buffer.from([code, corps.length & 255, corps.length >> 8]), corps]);
  const numero = Buffer.alloc(2); numero.writeUInt16LE(image - 1);
  const actions = Buffer.concat([action(0x8b, Buffer.from('a\0', 'latin1')), action(0x81, numero), Buffer.from([0x07]),
    action(0x8b, Buffer.from('\0', 'latin1')), Buffer.from([0x07, 0])]);
  const corps = Buffer.concat([rectangle(COTE * 20, COTE * 20), Buffer.from([0, 40, 1, 0]),   // 40 images/s, une image
    ...swf.definitions, balise(26, pose), balise(12, actions), balise(1, Buffer.alloc(0)), Buffer.from([0, 0])]);
  const tete = Buffer.from('FWS\x08\0\0\0\0', 'latin1'); tete.writeUInt32LE(corps.length + 8, 4);
  return Buffer.concat([tete, corps]);
}

// ── Le banc : un petit serveur (les SWF isolés, Ruffle), et un navigateur ───
function chromium() {
  for (const p of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(p).chromium; } catch { /* le suivant */ }
  }
  throw new Error('Playwright introuvable');
}
const PAGE = (fichier) => `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;background:transparent}</style><script src="/ruffle/ruffle.js"></script></head><body><div id="h"></div><script>
window.RufflePlayer = window.RufflePlayer || {};
// Le rendu « canvas » : le seul qui garde un fond transparent sans carte graphique.
window.RufflePlayer.config = { autoplay: 'on', unmuteOverlay: 'hidden', contextMenu: 'off', splashScreen: false,
  warnOnUnsupportedContent: false, logLevel: 'error', wmode: 'transparent', backgroundColor: null, letterbox: 'off',
  preferredRenderer: 'canvas', publicPath: '/ruffle/' };
const p = window.RufflePlayer.newest().createPlayer();
p.style.width = '${COTE}px'; p.style.height = '${COTE}px';
document.getElementById('h').appendChild(p);
p.load('/swf/${fichier}').then(() => { window.__charge = true; }).catch((e) => { window.__erreur = String(e); });
</script></body></html>`;

(async () => {
  const swf = lireSwf(SOURCE);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'utopiz-anim-'));
  const TYPES = { '.swf': 'application/x-shockwave-flash', '.js': 'text/javascript', '.wasm': 'application/wasm', '.html': 'text/html' };
  const serveur = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (u.startsWith('/page/')) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(PAGE(u.slice(6))); }
    const f = u.startsWith('/ruffle/') ? path.join(RUFFLE, u.slice(8)) : u.startsWith('/swf/') ? path.join(tmp, u.slice(5)) : null;
    if (!f || !(f.startsWith(RUFFLE + path.sep) || f.startsWith(tmp + path.sep))) { res.writeHead(404); return res.end(); }
    fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(d); });
  });
  await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + serveur.address().port;
  const navigateur = await chromium().launch();
  try {
    const ctx = await navigateur.newContext({ viewport: { width: COTE, height: COTE }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const atelier = await ctx.newPage();              // où l'on colle les images en bande
    await atelier.setContent('<canvas id="c"></canvas>');
    fs.mkdirSync(SORTIE, { recursive: true });
    for (const pl of PLANCHES) {
      const id = swf.exportes[pl.symbole];
      if (id === undefined) throw new Error('symbole absent du SWF : ' + pl.symbole);
      const vues = [];
      for (const image of pl.images) {
        const nom = `${pl.symbole}-${image}.swf`;
        fs.writeFileSync(path.join(tmp, nom), swfIsole(swf, id, image));
        await page.goto(`${base}/page/${nom}`);
        await page.waitForFunction(() => window.__charge || window.__erreur, null, { timeout: 20000 });
        await page.waitForTimeout(700);               // le temps que Ruffle pose l'image demandée
        vues.push((await page.screenshot({ omitBackground: true, clip: pl.cadre })).toString('base64'));
      }
      const bande = await atelier.evaluate(async ({ vues, l, h }) => {
        const c = document.getElementById('c'); c.width = l * vues.length; c.height = h;
        const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
        for (let i = 0; i < vues.length; i++) {
          const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + vues[i])).blob());
          g.drawImage(img, i * l, 0);
        }
        return c.toDataURL('image/png').split(',')[1];
      }, { vues, l: pl.cadre.width, h: pl.cadre.height });
      fs.writeFileSync(path.join(SORTIE, pl.fichier), Buffer.from(bande, 'base64'));
      console.log(`${pl.fichier.padEnd(20)} ← ${pl.symbole}, ${pl.images.length} image(s) de ${pl.cadre.width} × ${pl.cadre.height}`);
    }
  } finally {
    await navigateur.close();
    serveur.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
