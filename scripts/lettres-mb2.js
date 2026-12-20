'use strict';
/*
 * Les lettres des boules d'options de MotionBall, une à une.
 *
 * Le SWF n'a pas la fonte de ces boules : « musique », « retour » et « effets
 * sonores » y sont trois dessins, lettres liées. On y découpe de quoi écrire
 * d'autres mots (la boule « menu rotatif ») : chaque lettre est ce que le
 * contour du mot laisse dans un polygone, dont les bords passent par les
 * liaisons. Il n'y a pas de « a » dans ces mots : c'est la panse du « q » et le
 * second jambage du « u ».
 *
 *   node scripts/lettres-mb2.js   → public/mb2/jeu/lettres.js
 */
const fs = require('fs');
const path = require('path');
const RACINE = path.join(__dirname, '..', 'public', 'mb2');
const { perso } = JSON.parse(fs.readFileSync(path.join(RACINE, 'data', 'mb2.json'), 'utf8'));

// mot : [le dessin, sa ligne de base]
const MUSIQUE = [169, 6.9], RETOUR = [172, 7.95], EFFETS = [171, -5.65], SONORES = [171, 16.45];
// g, d : où arrive la liaison de la lettre d'avant, où finit la sienne.
const LETTRES = {
  m: { g: -51.65, d: -26.9, de: [[MUSIQUE, [[-53, 9], [-53, -8], [-26, -8], [-26, -2], [-26.9, 1], [-26.9, 9]]]] },
  e: { g: 44.3, d: 57, de: [[MUSIQUE, [[44.2, 9], [44.2, 2.6], [47, -2.5], [48, -8], [59, -8], [59, 9]]]] },
  n: { g: -21.5, d: -6.6, de: [[SONORES, [[-23, 18], [-21.8, 13], [-20.9, 11], [-17.2, 5], [-17.2, 3.5], [-3.5, 3.5], [-3.5, 7], [-5.3, 9.2], [-6.6, 12], [-6.6, 18]]]] },
  u: { g: 26.4, d: 44.3, de: [[MUSIQUE, [[26.1, 9], [26.1, 5], [30, -4.75], [30, -8], [46, -8], [46, -3.5], [44.3, 2.6], [44.3, 9]]]] },
  r: { g: -40.4, d: -27.5, de: [[RETOUR, [[-42, 9], [-42, -6], [-24.5, -6], [-24.5, -1], [-26.4, 1], [-27.5, 3], [-27.5, 9]]]] },
  o: { g: -5.5, d: 8.6, de: [[RETOUR, [[-5.6, 9], [-5.6, 3.2], [-4.4, 0.6], [-1.9, -2], [0.5, -5], [10, -5], [10, 0], [9.2, 2.8], [8.6, 4], [8.6, 9]]]] },
  t: { g: -14.5, d: -5.5, de: [[RETOUR, [[-15, 9], [-14.6, 3.6], [-13.4, 0.6], [-13.8, -0.5], [-12, -4], [-8, -9], [-1.9, -9], [-1.9, -2], [-4.4, 0.6], [-5.5, 3.2], [-5.5, 9]]]] },
  a: { g: 9.3, d: 27.45, de: [
    [MUSIQUE, [[9, 8], [9, 3], [11, 0], [13, -2.5], [15, -6], [26, -6], [26, -5], [17.3, 5], [15, 8]]],
    [MUSIQUE, [[34.3, 8], [34.6, 4], [36, 1.4], [39.2, -4.5], [39.2, -6], [46, -6], [46, -3.5], [44.3, 2.6], [44.3, 8]], -16.85],
  ] },
  i: { g: 1.2, d: 9.2, de: [[MUSIQUE, [[0.9, 8], [0.9, 5.25], [2.95, -0.2], [4, -2.5], [4, -11], [13.7, -11], [13.7, -5], [12.6, -2.5], [11, 0], [9.2, 3], [9.2, 8]]]] },
  f: { g: -10.4, d: 3.3, de: [[EFFETS, [[-13.5, 1], [-10.8, -6], [-10.8, -25], [8, -25], [8, -19], [3.3, -10], [3.3, -5], [-6, 1]]]] },
};

// Le chemin en contours de points : les courbes coupées en quatre.
function contours(id) {
  const d = perso[id].ops.find((o) => o.f.c === '#49606b').d;
  return (d.match(/M[^M]*/g) || []).map((s) => {
    const pts = [];
    for (const [, c, args] of s.matchAll(/([MLQ])([^MLQZ]*)/g)) {
      const n = args.trim().split(/[\s,]+/).map(Number);
      if (c !== 'Q') { pts.push([n[0], n[1]]); continue; }
      const [x, y] = pts[pts.length - 1];
      for (let k = 1; k <= 4; k++) {
        const t = k / 4, u = 1 - t;
        pts.push([u * u * x + 2 * u * t * n[0] + t * t * n[2], u * u * y + 2 * u * t * n[1] + t * t * n[3]]);
      }
    }
    return pts;
  });
}
function dedans([x, y], poly) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i], [c, d] = poly[j];
    if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) r = !r;
  }
  return r;
}
function coupures(p, q, poly) {
  const ts = [];
  const rx = q[0] - p[0], ry = q[1] - p[1];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], sx = b[0] - a[0], sy = b[1] - a[1];
    const den = rx * sy - ry * sx;
    if (!den) return;
    const t = ((a[0] - p[0]) * sy - (a[1] - p[1]) * sx) / den, u = ((a[0] - p[0]) * ry - (a[1] - p[1]) * rx) / den;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
  });
  return ts.sort((a, b) => a - b).map((t) => [p[0] + t * rx, p[1] + t * ry]);
}
// Un bord ne traverse le mot que par une liaison : les morceaux gardés, mis bout
// à bout, font la lettre.
function decouper(pts, poly) {
  const r = [];
  pts.forEach((p, i) => {
    if (dedans(p, poly)) r.push(p);
    r.push(...coupures(p, pts[(i + 1) % pts.length], poly));
  });
  return r;
}

const nb = (v) => String(Math.round(v * 100) / 100);
const sortie = {};
for (const [nom, l] of Object.entries(LETTRES)) {
  sortie[nom] = {
    l: Math.round((l.d - l.g) * 100) / 100,
    d: l.de.map(([[id, base], poly, dx = 0]) => contours(id).map((c) => decouper(c, poly)).filter((c) => c.length > 2)
      .map((c) => 'M' + c.map(([x, y]) => nb(x + dx - l.g) + ' ' + nb(y - base)).join('L') + 'Z').join('')),
  };
}
fs.writeFileSync(path.join(RACINE, 'jeu', 'lettres.js'), `/* Fait par scripts/lettres-mb2.js : ne pas modifier à la main. */
'use strict';
(function (racine) {
  // l : l'avance ; d : les chemins, l'origine sur la ligne de base.
  (racine.Mb2Jeu = racine.Mb2Jeu || {}).LETTRES = ${JSON.stringify(sortie, null, 1)};
})(typeof window !== 'undefined' ? window : globalThis);
`);
