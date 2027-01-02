'use strict';
/*
 * SIROCCO — ce que la course a besoin de savoir : où partir, par où passer.
 *
 * LA LIGNE DES ADVERSAIRES. Les voitures du jeu suivent des points de passage
 * et ne sentent ni la terre ni les dunes : à elles de ne pas rouler dedans. On
 * mesure, tous les douze pixels, ce que la route laisse de libre une fois les
 * dunes AU BOUT de leur course, et l'on y détend un fil — la trajectoire la
 * plus droite qui tienne dans ce couloir. Les pilotes du désert connaissent le
 * terrain : dès le premier tour, ils passent sous le vent.
 */
const { r1 } = require('./geometrie');

function dansCorps(d, x, y) {
  const X = (x - d.x - d.dx) / d.e1, Y = (y - d.y - d.dy) / d.e1, c = d.corps;
  let dedans = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    if ((c[i][1] > Y) !== (c[j][1] > Y) && X < (c[j][0] - c[i][0]) * (Y - c[i][1]) / (c[j][1] - c[i][1]) + c[i][0]) dedans = !dedans;
  }
  return dedans;
}

module.exports = function ({ axe, passe, dunes, tubes, pDepart, angD, dalles }) {
  const n = axe.length;
  // Le couloir libre, en écarts à l'axe (à droite du sens de marche : +).
  const couloir = axe.map((p) => {
    const bornes = []; let debut = null;
    for (let o = -p.l / 2; o <= p.l / 2 + 0.01; o += 2) {
      const libre = !dunes.some((d) => dansCorps(d, p.x + p.nx * o, p.y + p.ny * o));
      if (libre && debut === null) debut = o;
      if ((!libre || o + 2 > p.l / 2) && debut !== null) { bornes.push([debut, o]); debut = null; }
    }
    return bornes.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0] || [0, 0];
  });
  const etroit = Math.min(...couloir.map((c) => c[1] - c[0]));
  // Le fil qu'on détend.
  const jeu = 24, lo = couloir.map((c) => Math.min((c[0] + c[1]) / 2, c[0] + jeu)), hi = couloir.map((c) => Math.max((c[0] + c[1]) / 2, c[1] - jeu));
  const o = couloir.map((c) => (c[0] + c[1]) / 2);
  const px = (i) => axe[i].x + axe[i].nx * o[i], py = (i) => axe[i].y + axe[i].ny * o[i];
  for (let t = 0; t < 2600; t++) for (let i = 0; i < n; i++) {
    const a = (i - 1 + n) % n, b = (i + 1) % n, a2 = (i - 2 + n) % n, b2 = (i + 2) % n;
    const mx = (4 * (px(a) + px(b)) - px(a2) - px(b2)) / 6, my = (4 * (py(a) + py(b)) - py(a2) - py(b2)) / 6;
    const v = (mx - axe[i].x) * axe[i].nx + (my - axe[i].y) * axe[i].ny;
    o[i] = Math.max(lo[i], Math.min(hi[i], o[i] + (v - o[i]) * 0.9));
  }
  const fil = axe.map((_, i) => ({ x: px(i), y: py(i), i }));
  let s = 0; fil.forEach((p, i) => { const a = fil[(i - 1 + n) % n], b = fil[(i + 1) % n]; if (i) s += Math.hypot(p.x - a.x, p.y - a.y); p.s = s; p.ang = Math.atan2(b.y - a.y, b.x - a.x); });
  const long = s + Math.hypot(fil[0].x - fil[n - 1].x, fil[0].y - fil[n - 1].y);
  // La courbure du fil, sur une centaine de pixels.
  const W = 5;
  fil.forEach((p, i) => { let d = fil[(i + W) % n].ang - fil[(i - W + n) % n].ang; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; p.c = Math.abs(d) / (2 * W * 12); });

  // Les points de passage : serrés dans les virages, lâches en ligne droite.
  const i0 = axe.indexOf(pDepart), cps = []; let depuis = -170;
  for (let k = 0, parcouru = 0; k < n; k++) {
    const i = (i0 + k) % n, q = fil[(i + 1) % n]; const pas = Math.hypot(q.x - fil[i].x, q.y - fil[i].y);
    const cible = fil[i].c > 0.0055 ? 128 : fil[i].c > 0.003 ? 170 : 236;
    if (parcouru - depuis >= cible && parcouru < long - 150) {
      const p = fil[i]; let cm = 0; for (let w = -6; w <= 14; w++) cm = Math.max(cm, fil[(i + w + n) % n].c);
      // ce que l'adhérence permet dans cette courbe (réglé sur les six autres)
      const v = Math.round(0.062 / Math.max(cm, 0.0038));
      const libre = couloir[i][1] - couloir[i][0];
      cps.push({ x: Math.round(p.x), y: Math.round(p.y), ang: Math.round(p.ang * 180 / Math.PI), dist: Math.round(Math.max(4, Math.min(44, libre / 2 - 20) * (v < 11 ? 0.5 : 1))), maxSpeed: v >= 15 ? 99 : Math.max(6, v), distanceCheckFactor: 1.2 });
      depuis = parcouru;
    }
    parcouru += pas;
  }
  // L'épingle : qui prend la Passe ne la voit pas. Ses points de passage, pour
  // le joueur seul, s'élargissent jusqu'au milieu du raccourci (distanceCP vaut
  // 235, en largeur de boîte ; quarante pixels de rab, le temps d'en valider un
  // par image).
  const proche = (q) => axe.reduce((m, p, i) => (Math.hypot(p.x - q.x, p.y - q.y) < m.d ? { d: Math.hypot(p.x - q.x, p.y - q.y), i } : m), { d: 1e9 }).i;
  const entree = proche(passe[4]), sortie = proche(passe[passe.length - 5]), milieu = passe[Math.floor(passe.length / 2)];
  for (const c of cps) {
    const i = proche(c);
    if (i < entree || i > sortie) continue;
    const demi = Math.max(Math.abs(c.x - milieu.x), Math.abs(c.y - milieu.y)) + 40;
    c.raccourci = Math.max(1, Math.ceil(demi * 2 / (235 * c.distanceCheckFactor) * 10) / 10);
  }

  // La grille : la voiture du joueur devant, comme ailleurs.
  const a = angD * Math.PI / 180, place = (rec, cote) => ({ x: Math.round(pDepart.x - Math.cos(a) * rec - Math.sin(a) * cote), y: Math.round(pDepart.y - Math.sin(a) * rec + Math.cos(a) * cote) });
  const grille = [[46, -18], [46, 20], [100, -18], [100, 20]].map(([r, c], id) => Object.assign({ id }, place(r, c), { ang: Math.round(angD) }));

  const cadre = (c) => [Math.min, Math.min, Math.max, Math.max].map((f, i) => Math.round(f(...c.map((p) => p[i % 2])) + (i < 2 ? -4 : 16)));
  const L = (t) => t.map((v) => '      { ' + Object.entries(v).map(([k, w]) => k + ': ' + JSON.stringify(w)).join(', ') + ' },').join('\n');
  const source = `/*
 * Burning Kiwi — SIROCCO, les données de course : ENGENDRÉ par
 * scripts/bkiwi-sirocco/generer.js, ne pas retoucher ici. Le tracé, le décor
 * et les dunes se dessinent dans scripts/bkiwi-sirocco/{trace,decor,dunes}.js.
 */
'use strict';

(function (racine) {

const J = racine.BkiwiJeu = racine.BkiwiJeu || {};

J.SIROCCO = {
  startPoints: [
${L(grille).replace(/^ {6}/gm, '    ')}
  ],
  CP: [
${L(cps).replace(/^ {6}/gm, '    ')}
  ],
  topItems: [
${L(tubes).replace(/^ {6}/gm, '    ')}
  ],
  // Le décor par carrés : [couche, nom, x0, y0, x1, y1].
  dalles: [
${dalles.map((d) => "    ['" + d.couche + "', '" + d.nom + "', " + d.b.join(', ') + '],').join('\n')}
  ],
  // Chaque dune, du départ (a) à la fin de sa course (b) : x, y, échelle ;
  // et c, son cadre dans son propre repère.
  dunes: [
${L(dunes.map((d) => ({ nom: d.d.nom, a: [d.x, d.y, d.e0], b: [r1(d.x + d.dx), r1(d.y + d.dy), d.e1], c: cadre(d.dessin), ...(d.d.portance ? { portance: d.d.portance } : {}) }))).replace(/^ {6}/gm, '    ')}
  ],
};

})(typeof window !== 'undefined' ? window : globalThis);
`;
  return { source, cp: cps.length, etroit, fil, couloir, cps };
};
