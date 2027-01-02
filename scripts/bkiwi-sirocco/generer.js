#!/usr/bin/env node
'use strict';
/*
 * SIROCCO — le septième circuit de Burning Kiwi, assemblé.
 *
 *   node scripts/bkiwi-sirocco/planche.js     (la planche d'objets, d'abord)
 *   node scripts/bkiwi-sirocco/generer.js
 *     → public/bkiwi/data/track06.json        le circuit, au format des autres
 *     → public/bkiwi/jeu/sirocco-donnees.js   départs, points de passage, dunes
 *
 * track06.json a la forme exacte de ce que l'extracteur tire des circuits de
 * 2004 (scripts/extract-bkiwi.js) : un clip `sub` qui porte borderZone,
 * outZone, startZone, le décor et les feux de nuit. Le moteur le charge comme
 * un autre. Ce qu'il a de plus : un clip `dunes`, dont chaque enfant glisse
 * pendant la course, et un clip `mirage` (jeu/sirocco.js).
 */
const fs = require('fs');
const path = require('path');
const G = require('./geometrie');
const T = require('./trace');
const { dune, croissant, poly, TEINTES } = require('./dunes');
const D = require('./decor');
const PLANCHE = require('./planche.json');

const PUB = path.join(__dirname, '../../public/bkiwi');
// Ailleurs, pour comparer sans rien toucher (test/bkiwiSirocco.test.js) : node generer.js <dossier>
const SORTIE = process.argv[2] ? { json: path.join(process.argv[2], 'track06.json'), js: path.join(process.argv[2], 'sirocco-donnees.js') }
  : { json: path.join(PUB, 'data/track06.json'), js: path.join(PUB, 'jeu/sirocco-donnees.js') };
const { MONDE, MARGE, VENT } = T;
const r1 = G.r1;

// ── la route ──────────────────────────────────────────────────────────────
const axe = G.habiller(G.courbe(T.AXE, true, 12), true);
const passe = G.habiller(G.courbe(T.PASSE, false, 12), false);
const champ = G.champ([{ pts: axe, fermee: true }, { pts: passe }]);
const contour = (f, pas, tol) => G.contours(f, MONDE.l, MONDE.h, pas).map((b) => G.alleger(b, tol)).filter((b) => b.length > 3);
const bord = contour(champ, 4, 0.22);
const mur = contour((x, y) => champ(x, y) - MARGE, 8, 0.6).filter((b) => {
  // les miettes entre deux marges qui se touchent presque : on passe
  let a = 0; for (let i = 0; i < b.length; i++) { const p = b[i], q = b[(i + 1) % b.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) > 3000;
});
const chaussee = contour((x, y) => Math.max(champ(x, y), champ(x - 3.2, y - 3.6)), 4, 0.22);   // la route moins l'ombre du talus
const cadre = `M0 0L${MONDE.l} 0L${MONDE.l} ${MONDE.h}L0 ${MONDE.h}L0 0Z`;

// ── la bibliothèque ───────────────────────────────────────────────────────
const perso = {}; let suivant = 0;
const ajouter = (d) => { perso[++suivant] = d; return suivant; };
const bornes = (ops) => {
  const b = [1e9, 1e9, -1e9, -1e9];
  for (const o of ops) { const n = (o.d.match(/-?\d+(\.\d+)?/g) || []).map(Number); for (let i = 0; i + 1 < n.length; i += 2) { b[0] = Math.min(b[0], n[i]); b[1] = Math.min(b[1], n[i + 1]); b[2] = Math.max(b[2], n[i]); b[3] = Math.max(b[3], n[i + 1]); } }
  return b.map(r1);
};
const forme = (ops) => ajouter({ t: 'forme', b: bornes(ops), ops });
const clip = (enfants) => ajouter({ t: 'clip', n: 1, frames: [{ ops: enfants.map((e, i) => Object.assign({ p: i * 2 + 1, c: e.c, m: e.m || [1, 0, 0, 1, 0, 0] }, e.n ? { n: e.n } : {})) }] });
const aplat = (d, c, a) => ({ f: { c, a: a === undefined ? 1 : a }, d });

const IMG = 90, EAU = 91;
const images = {
  [IMG]: { f: 'track06-1.webp', l: PLANCHE.l, h: PLANCHE.h },
  [EAU]: { f: 'track02-7.jpg', l: 128, h: 128 },        // l'eau de Terre Grise
};
// Un objet de la planche, posé par son centre : un rectangle rempli par l'image.
function pose([nom, x, y, ang, ech]) {
  const [u, v, l, h] = PLANCHE.objets[nom], a = (ang || 0) * Math.PI / 180, e = ech || 1;
  const c = Math.cos(a) * e, s = Math.sin(a) * e;
  const X = (px, py) => [x + (px - l / 2) * c - (py - h / 2) * s, y + (px - l / 2) * s + (py - h / 2) * c];
  const o = X(-u, -v), k = (w) => Math.round(w * 1e5) / 1e5;
  return { f: { bm: { id: IMG, m: [k(c), k(s), k(-s), k(c), r1(o[0]), r1(o[1])], sm: 1, rp: 0 } }, d: poly([X(0.5, 0.5), X(l - 0.5, 0.5), X(l - 0.5, h - 0.5), X(0.5, h - 0.5)]) };
}

// ── les dunes qui avancent ────────────────────────────────────────────────
function frontDe(d) {
  const pts = []; let x = d.x;
  const N = Math.round((d.y1 - d.y0) / 15);
  for (let i = 0; i <= N; i++) {
    const y = d.y0 + (d.y1 - d.y0) * i / N, u = i / N;
    // le bord ouest : de l'axe vers la gauche, jusqu'à sortir de la route
    let m = axe.reduce((q, p) => { const e = Math.hypot(p.x - x, (p.y - y) * 3); return e < q.e ? { e, p } : q; }, { e: 1e9 }).p.x;
    x = m; let e = m; while (champ(e, y) < 0 && e > 0) e -= 1;
    const corne = 1 - Math.pow(Math.sin(Math.PI * u), 0.55);
    const [f, prof, ph] = d.lobes;
    pts.push([e - d.recul + prof * Math.sin(u * Math.PI * 2 * f + ph) - corne * 70, y]);
  }
  return pts;
}
const dunes = T.DUNES.map((d) => {
  if (!d.enfle) {
    const { ops, corps, dessin } = dune(frontDe(d), d.fond, { vent: VENT });
    return { d, ops, corps, dessin, x: 0, y: 0, dx: r1(d.avance * VENT.x), dy: r1(d.avance * VENT.y), e0: 1, e1: 1 };
  }
  // celle qui enfle : dessinée autour de son centre, à l'échelle 1
  const front = []; const [f, prof, ph] = d.lobes;
  for (let i = 0; i <= 26; i++) {
    const t = -0.62 * Math.PI + 1.24 * Math.PI * i / 26, R = 1 + prof / 100 * Math.sin(t * f + ph);
    front.push([Math.cos(t) * d.rx * R, Math.sin(t) * d.ry * R]);
  }
  const { ops, corps, dessin } = dune(front, d.rx * 1.8, { vent: VENT, talus: 24, plein: { x: d.rx * 0.2, y: 0, le: d.rx * 1.3, tr: d.ry * 1.2, k: [0.62, 0.86] } });
  return { d, ops, corps, dessin, x: d.de[0], y: d.de[1], dx: d.vers[0] - d.de[0], dy: d.vers[1] - d.de[1], e0: d.enfle[0], e1: d.enfle[1] };
});

// ── le décor ──────────────────────────────────────────────────────────────
const OASIS = { x: 522, y: 1590, r: 122 };
const tailles = PLANCHE.objets;
const evite = D.REPERES.map(([o, x, y]) => [x, y, Math.max(tailles[o][2], tailles[o][3]) * 0.46]).concat([[OASIS.x, OASIS.y, OASIS.r]]);
for (const [o, x, y, , e] of D.REPERES) {
  const r = Math.min(tailles[o][2], tailles[o][3]) * 0.5 * e, c = champ(x, y);
  if (c < r + 4) console.warn('  trop près de la route :', o, x, y, '· il manque', Math.round(r + 4 - c), 'px');
}
const semis = D.semer({ axe, champ, tailles, evite, monde: MONDE });
const marques = D.marquer({ axe, champ, monde: MONDE });

// La ligne de départ : à cent pas après le premier point de l'axe.
const sDepart = 220, pDepart = axe.find((p) => p.s >= sDepart), angD = Math.atan2(pDepart.ty, pDepart.tx) * 180 / Math.PI;

/*
 * LES DALLES. Trois cents objets et trente dunes sur un circuit dont on ne voit
 * jamais que 350 pixels : tout dessiner à chaque image coûtait deux fois et
 * demie le plus lourd des six autres. Le décor est donc rangé par carrés, et
 * jeu/sirocco.js n'allume que ceux que la caméra touche.
 */
const PAS = 420, dalles = { sable: new Map(), objets: new Map() };
const ranger = (couche, x, y, ops) => {
  const k = Math.floor(y / PAS) * 100 + Math.floor(x / PAS), m = dalles[couche];
  if (!m.has(k)) m.set(k, []);
  m.get(k).push(...ops);
};
const bornesDalles = [];
const poserDalles = (couche) => clip([...dalles[couche]].sort((a, b) => a[0] - b[0]).map(([k, ops]) => {
  const n = couche + k; bornesDalles.push({ couche, nom: n, b: bornes(ops).map(Math.round) });
  return { c: clip([{ c: forme(ops) }]), n };
}));
for (const [x, y, r] of D.PAYSAGE) ranger('sable', x, y, croissant(x, y, r, VENT, { force: 0.62 }).ops);

const sol = forme([aplat(cadre, TEINTES.sol)]);
for (const m of marques.sable) ranger('sable', m[1], m[2], [pose(m)]);
const fdRoute = forme([
  aplat(G.chemin(bord.map((b) => b.map((p) => [p[0] + 2.4, p[1] + 2.8]))), TEINTES.bordClair),
  aplat(G.chemin(bord), TEINTES.bordSombre),
  aplat(G.chemin(chaussee), TEINTES.route),
]);
// L'ombre des tubes, sur la route et le sable, décalée vers le bas à droite.
const tubes = D.TUBES.map(([id, x, y]) => {
  const p = axe.reduce((m, q) => (Math.hypot(q.x - x, q.y - y) < Math.hypot(m.x - x, m.y - y) ? q : m));
  let ang = Math.atan2(p.ny, p.nx) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
  return { id, x: Math.round(p.x), y: Math.round(p.y), ang: Math.round(ang) };
});
const ombreTube = ({ x, y, ang }) => {
  const a = ang * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), X = (u, v) => [x + 15 + u * c - v * s, y + 18 + u * s + v * c];
  return aplat(poly([X(-104, -12), X(104, -12), X(104, 12), X(-104, 12)]), TEINTES.ombre, 0.26);
};
for (const m of marques.route.concat([['depart', pDepart.x, pDepart.y, angD + 90, Math.min(1, pDepart.l / 118)]])) ranger('objets', m[1], m[2], [pose(m)]);
for (const t of tubes) ranger('objets', t.x, t.y, [ombreTube(t)]);
const parProfondeur = (a, b) => a[2] - b[2];
for (const o of D.REPERES.concat(semis).sort(parProfondeur)) ranger('objets', o[1], o[2], [pose(o)]);
const couches = [{ c: sol }, { c: poserDalles('sable'), n: 'sable' }, { c: fdRoute }, { c: poserDalles('objets'), n: 'objets' }];

// ── le mirage ─────────────────────────────────────────────────────────────
const rive = []; { const al = G.hasard(5); for (let i = 0; i < 14; i++) { const t = i / 14 * 2 * Math.PI, R = 1 + 0.16 * (al() - 0.5) + 0.1 * Math.sin(2 * t + 1); rive.push([Math.cos(t) * 92 * R, Math.sin(t) * 58 * R]); } }
const eau = G.cheminLisse(rive);
const mirage = forme([
  aplat(G.cheminLisse(rive.map((p) => [p[0] * 1.24, p[1] * 1.34])), '#8fae4e', 0.85),
  aplat(G.cheminLisse(rive.map((p) => [p[0] * 1.06 - 1, p[1] * 1.1 - 2])), '#5d7c33', 0.9),
  { f: { bm: { id: EAU, m: [1, 0, 0, 1, 0, 0], sm: 1, rp: 1 } }, d: eau },
  pose(['poisson', 4, 6, -12, 0.62]),
].concat([['grosBuisson', 104, -44, 0, 0.8], ['touffe', -40, 72, 0, 1], ['buissonNain', 104, 40, 0, 1], ['touffe', 20, -78, 0, 0.9], ['buissonNain', -116, 28, 0, 1], ['dattier', -66, -88, 0, 0.95], ['dattier', 62, -112, 0, 0.8]].map(pose)));

// ── les feux de nuit : ceux de Banana Derby, aux virages ───────────────────
const derby = JSON.parse(fs.readFileSync(path.join(PUB, 'data/track01.json'), 'utf8'));
const feu = clip([{ c: ajouter(derby.perso[56]) }]);
const lights = clip(D.FEUX.map(([x, y]) => ({ c: feu, m: [1, 0, 0, 1, x, y] })));

// ── les zones ─────────────────────────────────────────────────────────────
const borderZone = clip([{ c: forme([aplat(cadre + G.chemin(bord), '#0000ff')]) }]);
const outZone = clip([{ c: forme([aplat(cadre + G.chemin(mur), '#ff0000')]) }]);
const startZone = clip([{ c: forme([aplat('M77.05 -122.9L77.05 122.95L-77.15 122.95L-77.15 -122.9L77.05 -122.9Z', '#99ff00')]) }]);
const aD = angD * Math.PI / 180;
const depart = [Math.cos(aD), Math.sin(aD), -Math.sin(aD), Math.cos(aD), r1(pDepart.x + Math.cos(aD) * 77), r1(pDepart.y + Math.sin(aD) * 77)];

const sable = clip(dunes.map((d) => {
  const corps = clip([{ c: forme([aplat(poly(d.corps), '#ffff00')]) }]);
  const c = clip([{ c: corps, n: 'zone' }, { c: forme(d.ops) }]);
  return { c, n: d.d.nom, m: [d.e0, 0, 0, d.e0, d.x, d.y] };
}));

const sub = clip([
  { c: borderZone, n: 'borderZone' }, { c: outZone, n: 'outZone' }, { c: startZone, n: 'startZone', m: depart.map((v) => Math.round(v * 1e5) / 1e5) },
  ...couches, { c: clip([{ c: mirage }]), n: 'mirage', m: [1, 0, 0, 1, OASIS.x, OASIS.y] },
  { c: sable, n: 'dunes' }, { c: lights, n: 'lights' },
]);
perso[0] = { t: 'clip', n: 1, frames: [{ ops: [{ p: 1, c: sub, m: [0.3, 0, 0, 0.3, 0, 0], n: 'sub' }] }] };
const json = JSON.stringify({ entete: { l: 350, h: 350, cadence: 12, images: 1, fond: '#ffffff' }, symboles: {}, perso, fontes: {}, images });
fs.writeFileSync(SORTIE.json, json);

// ── la course ─────────────────────────────────────────────────────────────
const course = require('./course')({ axe, passe, dunes, tubes, pDepart, angD, dalles: bornesDalles });
fs.writeFileSync(SORTIE.js, course.source);
console.log('passage le plus étroit, dunes arrivées :', Math.round(course.etroit), 'px');
console.log('track06.json', Math.round(json.length / 1024) + ' Ko', '· tour', Math.round(axe[axe.length - 1].s) + ' px', '·', semis.length + ' objets semés', '·', course.cp + ' points de passage');
