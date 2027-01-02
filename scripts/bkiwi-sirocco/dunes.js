'use strict';
/*
 * SIROCCO — le dessin d'une dune, en aplats et en filets, comme le reste des
 * sols du jeu (qui sont des formes, pas des images).
 *
 * Une dune a un dos, que le vent lèche : il monte doucement, clair, et se
 * confond avec le sable d'où il vient — un halo qui meurt avant son bord. Et elle a
 * un front, où le sable retombe : une bande plus sombre sous une crête vive.
 * C'est le front qui compte pour le pilote ; c'est donc lui qui est net.
 */
// Le dixième de pixel suffit au sable (la route, elle, est au twip).
const r1 = (v) => Math.round(v * 10) / 10;

const TEINTES = {
  sol: '#dfb068', route: '#b27f47', bordSombre: '#8a5c2f', bordClair: '#f1cf8f',
  dos: '#f4d596', front: '#c58f4f', crete: '#fff0c4', ride: '#a8763c', ombre: '#4a2c12',
};

const poly = (pts) => 'M' + pts.map((p) => r1(p[0]) + ' ' + r1(p[1])).join('L') + 'L' + r1(pts[0][0]) + ' ' + r1(pts[0][1]) + 'Z';
// Une ligne ouverte, lissée par les milieux.
const ligne = (pts) => {
  let s = 'M' + r1(pts[0][0]) + ' ' + r1(pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) s += 'Q' + r1(pts[i][0]) + ' ' + r1(pts[i][1]) + ' ' + r1((pts[i][0] + pts[i + 1][0]) / 2) + ' ' + r1((pts[i][1] + pts[i + 1][1]) / 2);
  const f = pts[pts.length - 1]; return s + 'L' + r1(f[0]) + ' ' + r1(f[1]);
};

// Un dégradé rond, aplati et tourné : centre, demi-axes le long du vent et en
// travers (le format mesure ses dégradés dans un carré de 819,2 px de rayon).
function halo(cx, cy, le, tr, V, st) {
  const k = (v) => Math.round(v / 819.2 * 1e5) / 1e5;
  return { g: { r: 1, m: [k(V.x * le), k(V.y * le), k(-V.y * tr), k(V.x * tr), r1(cx), r1(cy)], st } };
}

/*
 * `front` : les points du front, du nord au sud. `fond` : la longueur du dos.
 * Rend les tracés (ombre, dos, rides, front, crête), le contour de la zone et
 * celui du dessin, pour savoir quand la dune est à l'écran.
 */
function dune(front, fond, o) {
  o = o || {};
  const V = o.vent, n = front.length, force = o.force === undefined ? 1 : o.force;
  const u = (i) => i / (n - 1), cloche = (i, p) => Math.pow(Math.sin(Math.PI * u(i)), p);
  const reculer = (i, d) => [front[i][0] - V.x * d, front[i][1] - V.y * d];
  const crete = front.map((_, i) => reculer(i, (o.talus || 22) * cloche(i, 0.6)));
  const dos = front.map((_, i) => reculer(i, fond * cloche(i, 0.5)));
  const corps = front.concat(dos.slice().reverse());
  let dessin = corps;
  const ops = [];
  const mid = Math.floor(n / 2), b = crete[mid];
  const demi = Math.hypot(front[n - 1][0] - front[0][0], front[n - 1][1] - front[0][1]) / 2;
  ops.push({ f: { c: TEINTES.ombre, a: 0.2 * force }, d: poly(front.map((p, i) => [p[0] + 9 * cloche(i, 0.4), p[1] + 7 * cloche(i, 0.4)]).concat(crete.slice().reverse())) });
  // `plein` : une dune qui bouche un passage reste opaque jusqu'à ses cornes.
  const h = o.plein || { x: b[0], y: b[1], le: fond, tr: demi * 1.06, k: [0.4, 0.72] };
  // Son dos suit alors le halo jusqu'où il meurt : arrêté au contour de la zone,
  // plus court, il finissait en arc net au milieu du sable.
  if (o.plein) {
    const arc = [];
    for (let i = 0; i <= 16; i++) {
      const t = Math.PI * (0.62 + 0.76 * i / 16), x = Math.cos(t) * h.le, y = Math.sin(t) * h.tr;
      arc.push([h.x + x * V.x - y * V.y, h.y + x * V.y + y * V.x]);
    }
    dessin = front.concat(arc);
  }
  ops.push({ f: halo(h.x, h.y, h.le, h.tr, V, [[0, TEINTES.dos, 0.98 * force], [h.k[0], TEINTES.dos, 0.86 * force], [h.k[1], TEINTES.dos, 0.4 * force], [1, TEINTES.dos, 0]]), d: poly(dessin) });
  // Les rides du vent, en travers du dos, de plus en plus pâles vers l'arrière.
  for (let k = 1; k * 21 < fond * 0.72; k++) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const d = (o.talus || 22) + k * 21 + 4 * Math.sin(i * 0.9 + k * 1.7) + 3 * Math.sin(i * 0.37 + k);
      if (fond * cloche(i, 0.5) > d + 12 && u(i) > 0.06 + 0.035 * k && u(i) < 0.94 - 0.035 * k) pts.push(reculer(i, d));
    }
    if (pts.length > 4) {
      ops.push({ s: { c: TEINTES.ride, a: Math.max(0.04, 0.3 - 0.04 * k) * force, w: 1.5 }, d: ligne(pts) });
      ops.push({ s: { c: TEINTES.crete, a: Math.max(0.04, 0.46 - 0.06 * k) * force, w: 1 }, d: ligne(pts.map((p) => [p[0] - V.x * 2, p[1] - V.y * 2])) });
    }
  }
  ops.push({ f: { c: TEINTES.front, a: force }, d: poly(front.concat(crete.slice().reverse())) });
  ops.push({ s: { c: TEINTES.ombre, a: 0.28 * force, w: 1.5 }, d: ligne(front) });
  ops.push({ s: { c: TEINTES.crete, a: 0.95 * force, w: 2 }, d: ligne(crete) });
  return { ops, corps, dessin };
}

// Une dune isolée, en croissant : le front d'une barkhane, cornes sous le vent.
function croissant(cx, cy, r, vent, opt) {
  const front = [];
  for (let i = 0; i <= 20; i++) {
    const t = -1 + i / 10, y = t * r, x = r * (0.42 * t * t - 0.18) + 4 * Math.sin(i * 1.3 + cx);
    front.push([cx + x * vent.x - y * vent.y, cy + x * vent.y + y * vent.x]);
  }
  return dune(front, r * 1.25, Object.assign({ vent, talus: r * 0.17 }, opt));
}

module.exports = { dune, croissant, poly, ligne, TEINTES };
