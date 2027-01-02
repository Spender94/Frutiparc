'use strict';
/*
 * LA COURONNE DE FRAISES DES BOIS — le premier accessoire des fées (400).
 *
 * Un même bouquet, dit une fois (BOUQUET), posé de trois façons : sur les six
 * visages (composer), sur la fée en vol (enVol), dans une case du sac (icone).
 *
 * Sur un visage, c'est un ANNEAU posé sur le crâne, projeté selon la pose de la
 * tête (poses.js) : une fleur de côté se voit de côté.
 */
const { Calque, compo, tourner, appl, encrer, ruban, spirale, anneau, TRAIT } = require('./trait.js');
const { TON, fleur, foliole, trefle, fraise, bouton } = require('./matieres.js');

/*
 * LA COMPOSITION, dite une fois pour toutes. `th` est l'angle sur la couronne
 * (0 = le devant), `h` la hauteur au-dessus de la liane, `t` la taille. Un
 * bouquet un peu décalé, puis tout s'amenuise vers les tempes : c'est
 * l'asymétrie qui fait le bijou, et pas le bandeau.
 */
const BOUQUET = [
  ['trefle', -76, 0.6, 7, -50, 3],
  ['trefle', 74, 0.4, 7, 52, 9],
  ['vrille', -47, 3, 15, -118, 1],
  ['vrille', 47, 3, 11.5, -66, -1],
  ['bouton', -66, 2.4, 5, -34, 4],
  ['trefle', -42, 1.4, 9, -30, 12],
  ['trefle', 46, 1.6, 8.4, 36, 21],
  ['foliole', -32, -1.5, 8, -142, 8],
  ['foliole', 30, -1, 7.6, 146, 7],
  ['trefle', 6, 3.4, 9.8, 6, 31],
  ['foliole', -8, 3.2, 8, -34, 17],
  ['fleur', -59, -0.6, 5, 20, 41],
  ['fleur', 62, 0.2, 5, 5, 47],
  ['bouton', 80, 1, 4.2, 56, 4],
  ['blanche', -45, -2.2, 5.6, 26, 5],
  ['fraise', -35, -2.6, 7.2, 12, 3],
  ['fraise', 45, -2.4, 6.8, -16, 2],
  ['fleur', 26, 0.8, 7.2, 12, 51],
  ['blanche', 14.5, -4.6, 5.8, -24, 6],
  ['fraise', 4.5, -4.9, 8.8, 2, 1],
  ['fleur', -15, 0.6, 9.3, -8, 57],
];
function composer(pose) {
  const A = anneau(pose),
    c = new Calque(),
    ech = pose.echelle || 1,
    e = TRAIT;
  // La liane, tressée : deux brins en opposition, coupés en tronçons qui
  // passent tour à tour dessus et dessous.
  const [deb, fin] = pose.arc || [-104, 104],
    brin = (ph) => (k) => {
      const th = deb + 7 + (fin - deb - 14) * k;
      return A.point(th, Math.sin(k * Math.PI * 9 + ph) * 1.15 * ech, 0);
    };
  const tron = 9;
  for (let i = 0; i < tron; i++)
    for (const ph of i % 2 ? [0, Math.PI] : [Math.PI, 0]) {
      const pts = [];
      for (let j = 0; j <= 8; j++) pts.push(brin(ph)((i + j / 8) / tron));
      const w = (k) => {
        const q = Math.abs((i + k) / tron - 0.5) * 2;
        return 1.9 * ech * (1 - 0.8 * q * q * q);
      };
      ruban(c, pts, w, TON.liane, e * 0.75);
    }
  // Une feuille cache chaque bout de la liane, où que l'anneau s'arrête.
  const bouts = [
    ['foliole', deb + 1, 0.2, 6.6, -96, 5],
    ['foliole', fin - 1, 0.2, 6.6, 96, 6],
  ];
  for (const [genre, th, h, t, tour, g] of [...bouts, ...BOUQUET]) {
    if (th < deb - 4 || th > fin + 4) continue;
    const T = t * ech,
      H = h * ech;
    if (genre === 'vrille') {
      const p = A.point(th, H, 1);
      const dir = ((tour + (pose.roulis || 0)) * Math.PI) / 180;
      ruban(c, spirale(p[0], p[1], dir, T, g), (k) => (1.5 - 1 * k) * ech, TON.feuille, e * 0.7);
      continue;
    }
    if (genre === 'fraise' || genre === 'blanche') {
      const p = A.point(th, H, 1.6);
      const R = compo([1, 0, 0, 1, p[0], p[1]], tourner(tour + (pose.roulis || 0) * 0.6, T));
      fraise(c, R, g, e, TON[genre]);
      continue;
    }
    const plat = genre === 'fleur';
    const M = A.repere(th, H, plat ? 1.4 : 0.6, T, plat ? 0.3 : 0.1, tour, plat ? 0.55 : 0.6);
    ({ fleur, trefle, foliole, bouton })[genre](c, M, g, e);
  }
  return c;
}

/*
 * EN VOL, la fée fait vingt unités de haut et sa chevelure à peine six de large :
 * on ne réduit pas le dessin du portrait, on le REDIT en gros traits. Tout se
 * pose dans le repère de la TÊTE (celui de shape82/83/88) : la couronne reçoit
 * la même matrice et le même nom que la tête, donc le même pivot — elle penche
 * avec elle, sans glisser. Elle suit l'arc du crâne (ARC_VOL) et s'arrête aux
 * bords de la chevelure : deux fleurs, deux fraises, des feuilles, et des
 * cheveux qu'on voit entre elles.
 */
const ARC_VOL = (k) => {
  const a = Math.PI * (1.03 - 1.06 * k);
  return [0.14 + 2.5 * Math.cos(a), -0.55 - 1.4 * Math.sin(a) - 0.12 * (1 - k)];
};
function enVol() {
  const c = new Calque(3),
    I = [1, 0, 0, 1, 0, 0],
    e = 0.2,
    tg = (k) => {
      const a = ARC_VOL(k - 0.01),
        b = ARC_VOL(k + 0.01);
      return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    };
  const pose = (k, dy, t, tour, sx = 1) =>
    compo(
      [1, 0, 0, 1, ARC_VOL(k)[0], ARC_VOL(k)[1]],
      compo(tourner(tg(k), 1), compo([1, 0, 0, 1, 0, dy], compo([sx, 0, 0, 1, 0, 0], tourner(tour, t)))),
    );
  const pts = [];
  for (let i = 0; i <= 16; i++) pts.push(ARC_VOL(0.02 + (0.96 * i) / 16));
  ruban(c, pts, (k) => 0.46 - 0.34 * Math.pow(Math.abs(k * 2 - 1), 3), TON.feuille, e);
  const feu = (k, dy, t, tour) => {
    const T = pose(k, dy, t, tour),
      g = [['M', 0, 0.12], ['Q', -0.62, -0.4, 0, -1.1], ['Z']],
      d = [['M', 0, 0.12], ['Q', 0.62, -0.4, 0, -1.1], ['Z']];
    encrer(c, [g, d], T, TON.feuille.trait, e);
    c.chemin(g, T, { fond: TON.feuille.clair });
    c.chemin(d, T, { fond: TON.feuille.base });
  };
  const fl = (k, dy, t, tour, sx) => {
    const T = pose(k, dy, t, 0, sx),
      P = [];
    for (let i = 0; i < 5; i++)
      P.push(
        [
          ['M', -0.14, -0.1],
          ['C', -0.72, -0.42, -0.52, -1.06, 0, -1],
          ['C', 0.52, -1.06, 0.72, -0.42, 0.14, -0.1],
          ['Z'],
        ].map((p) => appl(p, tourner(i * 72 + tour))),
      );
    encrer(c, P, T, TON.fleur.trait, e * 0.95);
    P.forEach((d) => c.chemin(d, T, { fond: '#ffffff' }));
    // L'ombre : les deux pétales du bas à droite ; puis les fentes entre pétales.
    for (const i of [1, 2])
      c.chemin(
        [['M', 0.02, -0.1], ['L', 0.1, -0.98], ['C', 0.52, -1.02, 0.66, -0.42, 0.14, -0.1], ['Z']].map((p) =>
          appl(p, tourner(i * 72 + tour)),
        ),
        T,
        { fond: '#d2d2d6' },
      );
    c.chemin(
      [
        ['M', -0.36, 0],
        ['L', -0.05, -0.37],
        ['L', 0.36, -0.06],
        ['L', 0.12, 0.36],
        ['L', -0.26, 0.28],
        ['Z'],
      ],
      T,
      { fond: TON.fleur.coeur, trait: '#e88a00', largeur: 0.1 },
    );
  };
  const fr = (k, dy, t, tour) => {
    const T = pose(k, dy, t, tour),
      d = [
        ['M', -0.72, -0.25],
        ['C', -0.72, -0.85, 0.72, -0.85, 0.72, -0.25],
        ['C', 0.74, 0.35, 0.22, 0.95, 0, 1.02],
        ['C', -0.22, 0.95, -0.74, 0.35, -0.72, -0.25],
        ['Z'],
      ];
    encrer(c, [d], T, TON.fraise.trait, e);
    c.chemin(d, T, { fond: TON.fraise.base });
    c.chemin(
      [
        ['M', 0.2, -0.68],
        ['C', 0.76, -0.6, 0.78, 0.35, 0.02, 0.98],
        ['C', 0.36, 0.4, 0.42, -0.2, 0.2, -0.68],
        ['Z'],
      ],
      T,
      { fond: TON.fraise.fond },
    );
    c.chemin([['M', -0.48, -0.18], ['L', -0.2, -0.42], ['L', -0.3, 0.1], ['Z']], T, { fond: '#ffb09a' });
    const q = [
      ['M', -0.5, -0.5],
      ['L', -0.1, -0.98],
      ['L', 0.1, -0.98],
      ['L', 0.5, -0.5],
      ['L', 0.14, -0.58],
      ['L', 0, -0.26],
      ['L', -0.14, -0.58],
      ['Z'],
    ];
    c.chemin(q, T, { fond: TON.feuille.clair, trait: TON.feuille.trait, largeur: (e / t) * 0.5 });
  };
  feu(0.015, 0, 0.74, -82);
  feu(0.985, 0, 0.74, 82);
  feu(0.2, 0, 0.7, -30);
  feu(0.56, -0.08, 0.84, 6);
  feu(0.85, 0, 0.66, 24);
  fl(0.1, 0.02, 0.47, 10, 0.85);
  fr(0.235, 0.2, 0.47, 8);
  fr(0.845, 0.18, 0.45, -10);
  fl(0.7, 0.03, 0.62, 20, 0.95);
  fr(0.555, 0.26, 0.54, 0);
  fl(0.39, 0.02, 0.8, -6, 1);
  return c;
}

// L'ICÔNE du sac : la couronne entière, vue d'au-dessus, au format des objets.
function icone() {
  const c = new Calque(),
    A = anneau({ x: 0, y: 4, r: 36, bascule: -40, roulis: -8, prof: 1 }),
    e = 1.5;
  const tres = (deb, fin, n) => {
    for (let i = 0; i < n; i++)
      for (const ph of i % 2 ? [0, Math.PI] : [Math.PI, 0]) {
        const pts = [];
        for (let j = 0; j <= 8; j++) {
          const k = (i + j / 8) / n;
          pts.push(A.point(deb + (fin - deb) * k, Math.sin(k * Math.PI * n + ph) * 1.9, 0));
        }
        ruban(c, pts, () => 3.4, TON.liane, e * 0.8);
      }
  };
  const poser = (l) => {
    for (const [g, th, h, t, tour, gr] of l) {
      if (g === 'vrille') {
        const p = A.point(th, h, 0);
        ruban(
          c,
          spirale(p[0], p[1], (tour * Math.PI) / 180, t, gr),
          (k) => 2.7 - 1.7 * k,
          TON.feuille,
          e * 0.8,
        );
        continue;
      }
      if (g === 'fraise' || g === 'blanche') {
        const p = A.point(th, h, 2);
        fraise(c, compo([1, 0, 0, 1, p[0], p[1]], tourner(tour, t)), gr, e, TON[g]);
        continue;
      }
      ({ fleur, trefle, foliole, bouton })[g](
        c,
        A.repere(th, h, 1, t, g === 'fleur' ? 1.1 : 0.7, tour, 0.62),
        gr,
        e,
      );
    }
  };
  tres(90, 270, 7);
  poser([
    ['foliole', 205, 1, 13, 40, 3],
    ['foliole', 158, 1, 13, -36, 5],
    ['trefle', 180, 1, 13, 0, 7],
    ['foliole', 232, 1, 12, 60, 9],
    ['foliole', 130, 1, 12, -60, 11],
    ['fleur', 212, 2, 8, 0, 13],
    ['fleur', 150, 2, 8.5, 20, 17],
    ['bouton', 182, 3, 8, 8, 2],
  ]);
  tres(-92, 92, 7);
  poser([
    ['vrille', -66, 4, 25, -112, 1],
    ['vrille', 64, 4, 21, -70, -1],
    ['trefle', -84, 2, 13, -40, 3],
    ['trefle', 84, 2, 13, 42, 9],
    ['trefle', -48, 2, 14, -28, 12],
    ['trefle', 46, 2, 13.5, 34, 21],
    ['foliole', -28, -2, 13, -150, 8],
    ['foliole', 32, -2, 12, 150, 7],
    ['trefle', 4, 5, 15, 4, 31],
    ['fleur', -66, 1, 9.5, 20, 41],
    ['fleur', 68, 1, 9.5, 5, 47],
    ['fraise', -43, -5, 12.5, 12, 3],
    ['fraise', 48, -5, 12, -14, 2],
    ['fleur', -22, 2, 14, -8, 57],
    ['fleur', 30, 2, 12.5, 12, 51],
    ['blanche', 15, -7, 10.5, -24, 6],
    ['fraise', 3, -9, 15.5, 8, 1],
  ]);
  return c;
}

module.exports = { type: 400, composer, enVol, icone };
