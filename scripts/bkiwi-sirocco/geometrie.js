'use strict';
/*
 * SIROCCO — la géométrie : une route décrite par son axe et sa largeur, et
 * tout ce qu'on en tire.
 *
 * Les circuits d'origine sont trois dessins superposés — la route qu'on voit,
 * la zone de terre (borderZone) où l'on s'embourbe, la zone pleine (outZone)
 * qu'on ne traverse pas — tracés chacun à la main, et qui ne tombent pas
 * toujours l'un sur l'autre. Ici les trois sortent du MÊME champ de distance :
 * en tout point du monde, de combien est-on dans la route ou hors d'elle ?
 *   · 0 : le bord de la route, dessiné et physique, au même pixel ;
 *   · +MARGE : le bord du monde où l'on peut aller.
 * Les contours se lisent sur une grille (marching squares) puis s'allègent
 * (Douglas-Peucker) : un carrefour entre deux routes se raccorde tout seul.
 */

// Une courbe qui PASSE par ses points (Catmull-Rom centripète), fermée ou non.
function courbe(points, fermee, pas) {
  const n = points.length, out = [];
  const P = (i) => (fermee ? points[((i % n) + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  const fin = fermee ? n : n - 1;
  for (let i = 0; i < fin; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
    const dist = (p, q) => Math.max(1e-3, Math.pow(Math.hypot(p.x - q.x, p.y - q.y), 0.5));
    const t0 = 0, t1 = t0 + dist(a, b), t2 = t1 + dist(b, c), t3 = t2 + dist(c, d);
    const N = Math.max(2, Math.ceil(Math.hypot(b.x - c.x, b.y - c.y) / pas));
    for (let k = 0; k < N; k++) {
      const t = t1 + (t2 - t1) * k / N;
      const q = {};
      for (const e of ['x', 'y', 'l']) {
        const A1 = (t1 - t) / (t1 - t0) * a[e] + (t - t0) / (t1 - t0) * b[e];
        const A2 = (t2 - t) / (t2 - t1) * b[e] + (t - t1) / (t2 - t1) * c[e];
        const A3 = (t3 - t) / (t3 - t2) * c[e] + (t - t2) / (t3 - t2) * d[e];
        const B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2;
        const B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3;
        q[e] = (t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2;
      }
      // La largeur s'interpole droit : une spline y ferait des ventres.
      q.l = b.l + (c.l - b.l) * (k / N) * (k / N) * (3 - 2 * k / N);
      out.push(q);
    }
  }
  if (!fermee) out.push(Object.assign({}, points[n - 1]));
  return out;
}

// Abscisse, tangente, normale (à droite du sens de marche), courbure.
function habiller(axe, fermee) {
  const n = axe.length; let s = 0;
  for (let i = 0; i < n; i++) {
    const a = axe[fermee ? (i - 1 + n) % n : Math.max(0, i - 1)], b = axe[fermee ? (i + 1) % n : Math.min(n - 1, i + 1)], p = axe[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    p.tx = (b.x - a.x) / d; p.ty = (b.y - a.y) / d; p.nx = -p.ty; p.ny = p.tx;
    if (i) s += Math.hypot(p.x - axe[i - 1].x, p.y - axe[i - 1].y);
    p.s = s;
  }
  const W = 4;
  for (let i = 0; i < n; i++) {
    const a = axe[fermee ? (i - W + n) % n : Math.max(0, i - W)], b = axe[fermee ? (i + W) % n : Math.min(n - 1, i + W)];
    let da = Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx);
    while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    let ds = 0; for (let k = -W; k < W; k++) { const u = axe[((i + k) % n + n) % n], v = axe[((i + k + 1) % n + n) % n]; ds += Math.hypot(u.x - v.x, u.y - v.y); }
    axe[i].c = da / (ds || 1);                       // > 0 : tourne à droite (y vers le bas)
  }
  return axe;
}

// Le champ : distance signée au bord de la route la plus proche (< 0 dedans).
// Les segments sont rangés par cases pour ne pas tous les mesurer.
function champ(axes) {
  const CASE = 160, cases = new Map();
  const seg = [];
  for (const { pts, fermee } of axes) for (let i = 0; i < pts.length - (fermee ? 0 : 1); i++) seg.push([pts[i], pts[(i + 1) % pts.length]]);
  seg.forEach((s, i) => {
    const x0 = Math.floor((Math.min(s[0].x, s[1].x) - 220) / CASE), x1 = Math.floor((Math.max(s[0].x, s[1].x) + 220) / CASE);
    const y0 = Math.floor((Math.min(s[0].y, s[1].y) - 220) / CASE), y1 = Math.floor((Math.max(s[0].y, s[1].y) + 220) / CASE);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x + ':' + y; if (!cases.has(k)) cases.set(k, []); cases.get(k).push(i); }
  });
  return (x, y) => {
    let m = 999;
    for (const i of cases.get(Math.floor(x / CASE) + ':' + Math.floor(y / CASE)) || []) {
      const [a, b] = seg[i], dx = b.x - a.x, dy = b.y - a.y, q = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / q));
      const d = Math.hypot(x - a.x - t * dx, y - a.y - t * dy) - (a.l + (b.l - a.l) * t) / 2;
      if (d < m) m = d;
    }
    return m;
  };
}

// Les contours {f = 0} sur [0, L] × [0, H] : des boucles de points.
function contours(f, L, H, pas) {
  const nx = Math.ceil(L / pas) + 1, ny = Math.ceil(H / pas) + 1;
  const v = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = f(i * pas, j * pas);
  // Les points se reconnaissent à l'ARÊTE de la grille qui les porte, pas à leurs
  // coordonnées : quand le bord passe pile par un nœud, deux arêtes donnent le
  // même point, et la boucle se refermait trop tôt.
  const suite = new Map();
  const cle = (p) => p[2];
  const arete = (i, j, i2, j2) => {
    const a = v[j * nx + i], b = v[j2 * nx + i2], t = a / (a - b);
    return [(i + (i2 - i) * t) * pas, (j + (j2 - j) * t) * pas, (i2 > i ? 0 : nx * ny) + j * nx + i];
  };
  const relier = (a, b) => { suite.set(cle(a), { p: a, q: b }); };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = [v[j * nx + i] < 0, v[j * nx + i + 1] < 0, v[(j + 1) * nx + i + 1] < 0, v[(j + 1) * nx + i] < 0];
    const code = (c[0] ? 1 : 0) | (c[1] ? 2 : 0) | (c[2] ? 4 : 0) | (c[3] ? 8 : 0);
    if (!code || code === 15) continue;
    const h = () => arete(i, j, i + 1, j), d = () => arete(i + 1, j, i + 1, j + 1), b = () => arete(i, j + 1, i + 1, j + 1), g = () => arete(i, j, i, j + 1);
    // L'intérieur reste à droite du sens de parcours.
    switch (code) {
      case 1: relier(h(), g()); break; case 14: relier(g(), h()); break;
      case 2: relier(d(), h()); break; case 13: relier(h(), d()); break;
      case 4: relier(b(), d()); break; case 11: relier(d(), b()); break;
      case 8: relier(g(), b()); break; case 7: relier(b(), g()); break;
      case 3: relier(d(), g()); break; case 12: relier(g(), d()); break;
      case 6: relier(b(), h()); break; case 9: relier(h(), b()); break;
      case 5: relier(h(), g()); relier(b(), d()); break;
      case 10: relier(d(), h()); relier(g(), b()); break;
      default:
    }
  }
  const boucles = [];
  while (suite.size) {
    const [k0, s0] = suite.entries().next().value;
    const pts = [s0.p]; suite.delete(k0);
    let q = s0.q;
    for (;;) { const k = cle(q), s = suite.get(k); if (!s) break; pts.push(s.p); suite.delete(k); q = s.q; }
    if (pts.length > 6) boucles.push(pts);
  }
  return boucles;
}

// Douglas-Peucker sur une boucle fermée.
function alleger(pts, tol) {
  const garde = new Uint8Array(pts.length), n = pts.length;
  let far = 0, m = -1;
  for (let i = 0; i < n; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > m) { m = d; far = i; } }
  garde[0] = garde[far] = 1;
  const pile = [[0, far], [far, n]];
  while (pile.length) {
    const [a, b] = pile.pop(); const A = pts[a], B = pts[b % n];
    const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1; let k = -1, e = tol;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - A[0]) * dy - (pts[i][1] - A[1]) * dx) / L; if (d > e) { e = d; k = i; } }
    if (k >= 0) { garde[k] = 1; pile.push([a, k], [k, b]); }
  }
  return pts.filter((_, i) => garde[i]);
}

const r1 = (v) => Math.round(v * 20) / 20;           // au twip, comme les dessins extraits
const chemin = (boucles) => boucles.map((b) => 'M' + b.map((p) => r1(p[0]) + ' ' + r1(p[1])).join('L') + 'L' + r1(b[0][0]) + ' ' + r1(b[0][1]) + 'Z').join('');

// Une boucle de points → des Q qui passent par les milieux : lisse et léger.
function cheminLisse(boucle) {
  const n = boucle.length, mi = (i) => [(boucle[i % n][0] + boucle[(i + 1) % n][0]) / 2, (boucle[i % n][1] + boucle[(i + 1) % n][1]) / 2];
  const d = mi(n - 1); let s = 'M' + r1(d[0]) + ' ' + r1(d[1]);
  for (let i = 0; i < n; i++) { const m = mi(i); s += 'Q' + r1(boucle[i][0]) + ' ' + r1(boucle[i][1]) + ' ' + r1(m[0]) + ' ' + r1(m[1]); }
  return s + 'Z';
}

// Le hasard, toujours le même : le décor ne bouge pas d'une génération à l'autre.
function hasard(graine) {
  let a = graine >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

module.exports = { courbe, habiller, champ, contours, alleger, chemin, cheminLisse, hasard, r1 };
