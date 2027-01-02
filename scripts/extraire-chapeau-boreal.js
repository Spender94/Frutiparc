'use strict';
/*
 * LES DESSINS DU « COW-BORÉAL » — sortis de public/fbouille/famille0.swf.
 *
 *   node scripts/extraire-chapeau-boreal.js
 *
 * Ce chapeau (chapeauBoreal.js) est un croisement de deux accessoires d'époque :
 *   · le chapeau de cowboy nu (accessoire 4, variante 0), devant et derrière ;
 *   · la casquette au dégradé qui bouge (accessoire 3, variante 25) : la lumière
 *     de ses halos, et les petits éclats semés sur sa toile, clairs et sombres.
 *
 * Ce script les relit avec notre lecteur et les range dans
 * chapeauBoreal.dessins.json, que le serveur charge sans avoir à rouvrir un SWF.
 */
const fs = require('node:fs');
const path = require('node:path');
const Swf = require('../public/js/bouille-swf.js');
const Variante = require('../public/js/bouille-variante.js');

const RACINE = path.join(__dirname, '..');
const SORTIE = path.join(RACINE, 'chapeauBoreal.dessins.json');
const COIFFURE = 8;                              // celle de référence des variantes
const rond = (v, k) => { const x = Math.round(v * k) / k; return Object.is(x, -0) ? 0 : x; };

/** Les éclats d'une couche : un contour chacun, ramené autour de son centre. */
function eclats(d) {
  return d.split(/(?=M)/).map((s) => {
    const T = s.match(/[MLQZ]|-?[\d.]+(?:e-?\d+)?/g), P = [];
    let op = 'M', i = 0, x = 0, y = 0;
    while (i < T.length) {
      if (/[MLQZ]/.test(T[i])) op = T[i++];
      if (op === 'Z') continue;
      if (op === 'Q') {                          // trois points par courbe suffisent à cette taille
        const [a, b, u, v] = T.slice(i, i + 4).map(Number); i += 4;
        for (const t of [1 / 3, 2 / 3, 1]) {
          P.push([(1 - t) ** 2 * x + 2 * t * (1 - t) * a + t * t * u, (1 - t) ** 2 * y + 2 * t * (1 - t) * b + t * t * v]);
        }
        x = u; y = v;
      } else { x = +T[i++]; y = +T[i++]; P.push([x, y]); if (op === 'M') op = 'L'; }
    }
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
    const l = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    const cx = Math.min(...xs) + l / 2, cy = Math.min(...ys) + h / 2;
    return { l, h, n: P.length, points: P.map((p) => [rond(p[0] - cx, 100), rond(p[1] - cy, 100)]) };
  // Les échardes de raccord entre deux aplats ne sont pas des éclats.
  }).filter((e) => e.n > 3 && e.l > 0.7 && e.h > 0.7 && e.l / e.h < 2 && e.h / e.l < 2).map((e) => e.points);
}

async function extraire() {
  const b = fs.readFileSync(path.join(RACINE, 'public/fbouille/famille0.swf'));
  const defs = Swf.lire(await Swf.decompresser(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
  const cowboy = Variante.exporter(defs, 4, 0, COIFFURE), casquette = Variante.exporter(defs, 3, 25, COIFFURE);
  const piece = (p) => ({ d: p.d, fill: p.fill, m: p.m.map((v) => rond(v, 1e5)) });
  const halo = casquette.find((p) => p.degrade);
  // La casquette peint ses éclats clairs d'un seul tenant (trois dixièmes de
  // blanc), les sombres d'un autre (huit centièmes de noir).
  const semis = (fill, alpha) => casquette.find((p) => p.fill === fill && Math.abs(p.alpha - alpha) < 0.01 && !p.slot).d;
  return {
    derriere: cowboy.filter((p) => !p.avant).map(piece),
    devant: cowboy.filter((p) => p.avant).map(piece),
    halo: { d: halo.d, degrade: halo.degrade },
    eclatsClairs: eclats(semis('rgb(255,255,255)', 0.302)),
    eclatsSombres: eclats(semis('rgb(0,0,0)', 0.082)),
  };
}

module.exports = { extraire, SORTIE };
if (require.main === module) {
  extraire().then((d) => {
    fs.writeFileSync(SORTIE, JSON.stringify(d) + '\n');
    console.log(path.relative(RACINE, SORTIE), fs.statSync(SORTIE).size, 'octets,', d.eclatsClairs.length, 'éclats clairs,', d.eclatsSombres.length, 'sombres');
  }).catch((e) => { console.error(e); process.exit(1); });
}
