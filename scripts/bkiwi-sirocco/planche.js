#!/usr/bin/env node
'use strict';
/*
 * SIROCCO — la PLANCHE D'OBJETS du désert, tirée des planches d'origine.
 *
 *   node scripts/bkiwi-sirocco/planche.js
 *     → public/bkiwi/data/img/track06-1.webp   tous les objets, fond transparent
 *     → scripts/bkiwi-sirocco/planche.json     où est chacun, et sa taille
 *
 * Motion-Twin dessinait une planche par univers (Games/burningKiwi/images/
 * textureSet-*.jpg) — ou plutôt UNE planche, repeinte à chaque fois : les
 * cailloux de Green Hill, de Terre Grise et de Solstice sont les mêmes, à la
 * couleur près. Le désert, lui, n'a eu que sa vignette (teaserDesert.jpg),
 * jamais posée dans le jeu. On compose donc la planche qui lui manquait avec
 * celles des autres : les rochers, les buissons et le tuyau de Terre Grise,
 * les cristaux de Jupiter IV (des roses des sables, ici), les coquillages de
 * Mistral kiwi (des fossiles), les bulles de Green Hill. De ceux-là, rien n'est redessiné ;
 * les rochers sont repeints en grès — ce que Motion-Twin faisait.
 *
 * LE DÉTOURAGE. Les planches d'époque sont des JPEG : chaque objet y est
 * peint avec son ombre sur le sol de SON univers, un aplat. Poser l'herbe
 * d'un caillou sur du sable se verrait tout de suite. On sépare donc chaque
 * pixel en trois :
 *   · le SOL — la couleur de l'aplat, à peu de chose près : transparent ;
 *   · l'OMBRE — la même couleur, assombrie d'un facteur k : du noir, d'alpha
 *     1 − k. Elle se posera sur n'importe quel sol avec la bonne teinte ;
 *   · l'OBJET — tout le reste, et ce que l'objet entoure : tel quel.
 * Un bord d'objet mêle les deux dans le JPEG : il prend la couleur de son
 * voisin plein, et garde l'alpha — sinon chaque caillou traînerait un liseré
 * vert ou rouge.
 *
 * LES INÉDITS. Aux objets d'origine s'ajoutent ceux de l'atelier (atelier.js,
 * objets.js) : cactus, dattier, affaires de l'explorateur. Ils arrivent déjà
 * détourés, avec leur ombre, et ne font que se ranger avec les autres.
 */
const fs = require('fs');
const path = require('path');
const { peindre, png } = require('./atelier');
const INEDITS = require('./objets');
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const RACINE = path.join(__dirname, '../..');
const SOURCES = path.join(RACINE, 'Games/burningKiwi/images');
const SORTIE = path.join(RACINE, 'public/bkiwi/data/img/track06-1.webp');

// Les aplats des planches (la couleur la plus fréquente de chacune).
const SOLS = {
  plage: { f: 'textureSet-beach.jpg', sol: [244, 234, 181] },
  prairie: { f: 'textureSet-green.jpg', sol: [110, 152, 59], herbe: true },
  foret: { f: 'textureSet-forest.jpg', sol: [160, 113, 58] },
  piste: { f: 'textureSet-forest.jpg', sol: [140, 100, 51] },     // la route de la même planche
  espace: { f: 'textureSet-space.jpg', sol: [196, 70, 50] },
  muret: { f: 'mur.png', net: true },
  poisson: { f: 'fish.png', net: true },
};

/*
 * LE GRÈS. Les cailloux de la planche commune sont gris dans la forêt, bruns
 * dans la prairie, blancs sur la glace : une même gravure, sa rampe de teintes
 * par univers. Voici celle du désert — de l'ombre à l'éclat.
 */
const GRES = { rampe: [[0, [74, 40, 26]], [0.34, [134, 78, 46]], [0.56, [190, 120, 72]], [0.76, [231, 172, 112]], [0.92, [255, 224, 172]], [1, [255, 246, 222]]] };

// Les coquillages sont du sable à peine plus sombre : on les prend à leur
// contour (le trait foncé) autant qu'à leur couleur.
const COQUE = { seuil: 15, sombre: 0.76, fermer: 7, miette: 60 };

/*
 * Les objets : planche, cadre [x, y, l, h] sur la planche d'origine.
 *   disque  : l'objet est une bulle — un cercle [cx, cy, r], tout ce qui est
 *             dedans est à elle (le vert qu'elle laisse voir compris) ;
 *   relief  : un creux du sol (pas d'objet) — l'assombri devient de l'ombre,
 *             l'éclairci de la lumière ;
 *   seuil   : l'écart au sol à partir duquel un pixel est de l'objet ;
 *   sombre  : en deçà de cette clarté, c'est l'objet (son trait), pas l'ombre ;
 *   plein   : des cercles qu'on sait être dans l'objet ;
 *   fermer  : de combien de pixels on recolle un contour troué ;
 *   sauf    : des cadres à ignorer (le voisin sur la planche) ;
 *   rampe   : les teintes à donner à l'objet, de l'ombre à l'éclat (le grès).
 */
const OBJETS = {
  // les rochers de Terre Grise, repeints en grès
  rocher: ['foret', 183, 12, 130, 108, GRES],
  bloc: ['foret', 343, 44, 88, 80, GRES],
  aiguille: ['foret', 434, 4, 46, 82, GRES],
  paire: ['foret', 508, 296, 124, 100, Object.assign({ sauf: [[500, 290, 34, 44]] }, GRES)],
  cube: ['foret', 436, 284, 54, 48, GRES],
  caillou: ['foret', 500, 298, 38, 34, GRES],
  galet: ['foret', 448, 338, 52, 40, GRES],
  falaise: ['foret', 216, 142, 124, 90, Object.assign({ miette: 40 }, GRES)],
  rond: ['foret', 172, 174, 46, 46, GRES],
  cailloutis: ['foret', 98, 138, 48, 60, GRES],
  // les cristaux de Jupiter IV
  cristalOr: ['espace', 447, 236, 48, 78],
  cristalRose: ['espace', 528, 246, 56, 80],
  cristaux: ['espace', 604, 246, 76, 82],
  cristalNain: ['espace', 458, 334, 34, 32],
  // le bois mort et les coquillages de Mistral kiwi
  nautile: ['plage', 604, 278, 136, 118, Object.assign({}, COQUE, { plein: [[684, 327, 41]] })],
  coquille: ['plage', 228, 20, 112, 84, Object.assign({}, COQUE, { fermer: 2 })],
  branche: ['plage', 750, 12, 42, 114],
  ride1: ['plage', 10, 110, 76, 50, { relief: 1 }],
  ride2: ['plage', 196, 190, 54, 66, { relief: 1 }],
  ride3: ['plage', 104, 200, 52, 54, { relief: 1 }],
  // les buissons, le tuyau et ses pierres de Terre Grise
  buisson: ['foret', 510, 164, 92, 96, { seuil: 12, fermer: 4, sauf: [[579, 140, 60, 41]] }],
  grosBuisson: ['foret', 346, 134, 124, 132, { seuil: 12, fermer: 4 }],
  buissonNain: ['foret', 580, 142, 58, 62, { seuil: 12, fermer: 3, sauf: [[560, 181, 32, 60]] }],
  touffe: ['foret', 716, 6, 82, 46, { seuil: 12, fermer: 3 }],
  tuyau: ['foret', 238, 262, 162, 52, Object.assign({ gris: 1 }, GRES)],
  // le mobilier de Frutiparc
  bulleFrutiparc: ['prairie', 630, 228, 168, 170, { disque: [713, 313, 79] }],
  bulleOrange: ['prairie', 702, 6, 80, 82, { disque: [741, 46, 34.5] }],
  bulleTurquoise: ['prairie', 562, 160, 32, 32, { disque: [578, 176, 12.5] }],
  muret: ['muret', 0, 0, 125, 25],
  poisson: ['poisson', 0, 0, 258, 116, { echelle: 0.5 }],
  // les accidents de la route
  ornieres: ['piste', 116, 240, 50, 46, { relief: 1 }],
  nid: ['piste', 4, 248, 38, 32, { relief: 1 }],
  fissure: ['piste', 54, 254, 46, 26, { relief: 1 }],
  gravier: ['piste', 124, 296, 106, 40, { relief: 1 }],
  depart: ['piste', 4, 306, 110, 32, { relief: 1 }],
};

// Dans la page : on a le canvas pour décoder et encoder.
async function composer(lot) {
  const ouvrir = (src) => new Promise((ok, non) => { const i = new Image(); i.onload = () => ok(i); i.onerror = non; i.src = src; });
  const images = {};
  for (const [nom, src] of Object.entries(lot.images)) images[nom] = await ouvrir(src);

  const detourer = (o) => {
    const [x, y, l, h] = o.cadre, S = o.sol, op = o.options;
    const c = document.createElement('canvas'); c.width = l; c.height = h;
    const cx = c.getContext('2d', { willReadFrequently: true });
    cx.drawImage(images[o.planche], x, y, l, h, 0, 0, l, h);
    if (S.net) return c;
    const im = cx.getImageData(0, 0, l, h), d = im.data, n = l * h;
    const B = S.sol, bb = B[0] * B[0] + B[1] * B[1] + B[2] * B[2];
    const k = new Float32Array(n), ecart = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      k[i] = (r * B[0] + g * B[1] + b * B[2]) / bb;
      ecart[i] = Math.hypot(r - k[i] * B[0], g - k[i] * B[1], b - k[i] * B[2]);
      // L'herbe peinte autour des cailloux de la prairie n'est pas le caillou.
      if (S.herbe && !op.disque && g > r * 1.02 && g > b * 1.2) ecart[i] = 0;
      // Le voisin qui déborde dans le cadre : du sol.
      if ((op.sauf || []).some((q) => (i % l) + x >= q[0] && (i % l) + x < q[0] + q[2] && Math.floor(i / l) + y >= q[1] && Math.floor(i / l) + y < q[1] + q[3])) { ecart[i] = 0; k[i] = 1; }
    }
    const poser = (i, r, g, b, a) => { d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255); };
    const ombre = (i) => {
      const kk = k[i];
      if (kk < 0.965) poser(i, 0, 0, 0, Math.min(0.55, 1 - kk));
      else if (op.relief && kk > 1.02) poser(i, 255, 246, 214, Math.min(0.6, (kk - 1) * 3.2));
      else poser(i, 0, 0, 0, 0);
    };
    if (op.relief) { for (let i = 0; i < n; i++) ombre(i); cx.putImageData(im, 0, 0); return c; }

    const alpha = new Float32Array(n);
    if (op.disque) {
      const [ox, oy, R] = op.disque;
      for (let i = 0; i < n; i++) {
        const dist = Math.hypot((i % l) + x + 0.5 - ox, Math.floor(i / l) + y + 0.5 - oy);
        alpha[i] = Math.max(0, Math.min(1, R + 0.5 - dist));
      }
    } else {
      const bas = op.seuil || 20, haut = bas + 18;
      for (let i = 0; i < n; i++) {
        alpha[i] = Math.max(0, Math.min(1, (ecart[i] - bas) / (haut - bas)));
        if (op.sombre && k[i] < op.sombre) alpha[i] = 1;
        for (const [ox, oy, r] of op.plein || []) if (Math.hypot((i % l) + x - ox, Math.floor(i / l) + y - oy) < r) alpha[i] = 1;
      }
      // Fermer le contour : on le gonfle de `fermer` pixels, on inonde, et on
      // le dégonfle — un trou d'un pixel dans le trait ne vide plus l'objet.
      const R = op.fermer || 1;
      const gonfle = (m, r) => {
        const s = new Uint8Array(n);
        for (let j = 0; j < h; j++) for (let i = 0; i < l; i++) {
          if (!m[j * l + i]) continue;
          for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) {
            if (u * u + v * v > r * r + 1) continue;
            const X = i + u, Y = j + v;
            if (X >= 0 && Y >= 0 && X < l && Y < h) s[Y * l + X] = 1;
          }
        }
        return s;
      };
      const noyau = new Uint8Array(n); for (let i = 0; i < n; i++) noyau[i] = alpha[i] >= 0.5 ? 1 : 0;
      // (les grains isolés d'abord : gonflés, ils feraient des taches)
      {
        const vus = new Uint8Array(n);
        for (let s = 0; s < n; s++) {
          if (!noyau[s] || vus[s]) continue;
          const membres = [s]; vus[s] = 1;
          for (let q = 0; q < membres.length; q++) {
            const i = membres[q], px = i % l;
            for (const v of [px > 0 ? i - 1 : -1, px < l - 1 ? i + 1 : -1, i - l, i + l]) if (v >= 0 && v < n && noyau[v] && !vus[v]) { vus[v] = 1; membres.push(v); }
          }
          if (membres.length < (op.miette || 14)) for (const i of membres) { noyau[i] = 0; alpha[i] = 0; }
        }
      }
      const gros = gonfle(noyau, R);
      const dehors = new Uint8Array(n), pile = [];
      const voir = (i) => { if (!dehors[i] && !gros[i]) { dehors[i] = 1; pile.push(i); } };
      for (let i = 0; i < l; i++) { voir(i); voir(n - 1 - i); }
      for (let j = 0; j < h; j++) { voir(j * l); voir(j * l + l - 1); }
      while (pile.length) {
        const i = pile.pop(), px = i % l, py = (i / l) | 0;
        if (px > 0) voir(i - 1); if (px < l - 1) voir(i + 1);
        if (py > 0) voir(i - l); if (py < h - 1) voir(i + l);
      }
      const large = gonfle(dehors, R);
      for (let i = 0; i < n; i++) if (!large[i]) alpha[i] = 1;
    }
    if (op.rampe) {
      for (let i = 0; i < n; i++) {
        if (op.gris && d[i * 4 + 2] < d[i * 4]) continue;                 // (le tuyau garde son métal, ses pierres prennent le grès)
        const v = (0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]) / 255;
        let q = 1; while (q < op.rampe.length - 1 && op.rampe[q][0] < v) q++;
        const [v0, c0] = op.rampe[q - 1], [v1, c1] = op.rampe[q], t = Math.max(0, Math.min(1, (v - v0) / (v1 - v0)));
        for (let u = 0; u < 3; u++) d[i * 4 + u] = c0[u] + (c1[u] - c0[u]) * t;
      }
    }
    const src = new Uint8ClampedArray(d);
    for (let i = 0; i < n; i++) {
      if (alpha[i] >= 0.999) continue;
      // Un bord : la couleur du voisin plein, l'alpha mesuré — par-dessus l'ombre.
      let r = 0, g = 0, b = 0, p = 0;
      if (alpha[i] > 0.02) {
        const px = i % l, py = (i / l) | 0;
        for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) {
          const X = px + u, Y = py + v;
          if (X < 0 || Y < 0 || X >= l || Y >= h) continue;
          const q = Y * l + X;
          if (alpha[q] < 0.999) continue;
          const w = 1 / (1 + u * u + v * v);
          r += src[q * 4] * w; g += src[q * 4 + 1] * w; b += src[q * 4 + 2] * w; p += w;
        }
      }
      if (op.disque) k[i] = S.herbe && k[i] > 0.8 ? 1 : k[i];           // l'herbe autour d'une bulle n'est pas une ombre
      const aO = k[i] < 0.965 ? Math.min(0.55, 1 - k[i]) : 0;
      if (p) {
        const a = alpha[i], tot = a + aO * (1 - a);
        poser(i, (r / p) * a / tot, (g / p) * a / tot, (b / p) * a / tot, tot);
      } else if (S.herbe && k[i] > 0.82) poser(i, 0, 0, 0, 0);
      else ombre(i);
    }
    // Rien ne doit toucher le cadre : une ombre coupée net se verrait.
    for (let i = 0; i < n; i++) {
      const px = i % l, py = (i / l) | 0, m = Math.min(px, py, l - 1 - px, h - 1 - py);
      if (m < 3) d[i * 4 + 3] = Math.round(d[i * 4 + 3] * m / 3);
    }
    cx.putImageData(im, 0, 0);
    return c;
  };

  // Le rangement : par hauteur décroissante, en lignes, deux pixels d'air.
  const pieces = lot.objets.map((o) => {
    let c = detourer(o); const e = o.options.echelle || 1;
    if (e !== 1) {
      const p = document.createElement('canvas'); p.width = Math.round(c.width * e); p.height = Math.round(c.height * e);
      const px = p.getContext('2d'); px.imageSmoothingQuality = 'high'; px.drawImage(c, 0, 0, p.width, p.height); c = p;
    }
    return { nom: o.nom, c };
  });
  for (const [nom, src] of Object.entries(lot.inedits)) {
    const im = await ouvrir(src), c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    c.getContext('2d').drawImage(im, 0, 0); pieces.push({ nom, c });
  }
  pieces.sort((a, b) => b.c.height - a.c.height);
  const L = 760; let X = 2, Y = 2, H = 0; const table = {};
  for (const p of pieces) {
    if (X + p.c.width + 2 > L) { X = 2; Y += H + 2; H = 0; }
    table[p.nom] = [X, Y, p.c.width, p.c.height];
    X += p.c.width + 2; H = Math.max(H, p.c.height);
  }
  const t = document.createElement('canvas'); t.width = L; t.height = Y + H + 2;
  const tx = t.getContext('2d');
  for (const p of pieces) tx.drawImage(p.c, table[p.nom][0], table[p.nom][1]);
  return { octets: t.toDataURL('image/webp', 0.93).split(',')[1], l: t.width, h: t.height, table };
}

(async () => {
  const images = {};
  for (const [nom, s] of Object.entries(SOLS)) {
    const type = s.f.endsWith('.png') ? 'image/png' : 'image/jpeg';
    images[nom] = `data:${type};base64,` + fs.readFileSync(path.join(SOURCES, s.f)).toString('base64');
  }
  const objets = Object.entries(OBJETS).map(([nom, o]) => ({ nom, planche: o[0], sol: SOLS[o[0]], cadre: o.slice(1, 5), options: o[5] || {} }));
  const inedits = Object.fromEntries(Object.entries(INEDITS).map(([nom, f]) => [nom, 'data:image/png;base64,' + png(peindre(f())).toString('base64')]));
  const nav = await chromium.launch();
  const page = await nav.newPage();
  const r = await page.evaluate(composer, { images, objets, inedits });
  await nav.close();
  fs.writeFileSync(SORTIE, Buffer.from(r.octets, 'base64'));
  fs.writeFileSync(path.join(__dirname, 'planche.json'), JSON.stringify({ l: r.l, h: r.h, objets: r.table }, null, 1).replace(/\[\s+(\d+),\s+(\d+),\s+(\d+),\s+(\d+)\s+\]/g, '[$1, $2, $3, $4]') + '\n');
  console.log(path.relative(process.cwd(), SORTIE), r.l + ' × ' + r.h, Math.round(fs.statSync(SORTIE).size / 1024) + ' Ko', Object.keys(r.table).length + ' objets');
})();
